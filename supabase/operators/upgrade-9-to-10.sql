-- Upgrade an existing HeartBeat database from schema version 9 to 10
-- (migration 010: patient access levels and access requests).
-- Paste the whole file into the Supabase SQL editor and run it once.
-- It runs as one transaction: if anything fails, nothing is changed.
-- It refuses to run unless the database reports schema version 9.
-- Existing clinicians keep access to every patient in their organization; narrow it
-- per clinician afterwards on their page in the organization app.

begin;

do $$
begin
  if (select public.application_health()->>'schema_version') <> '9' then
    raise exception 'This upgrade is for schema version 9. This database reports %.',
      (select public.application_health()->>'schema_version');
  end if;
end $$;

-- ===== 202612170010_patient_access.sql =====
-- Patient access levels and access requests.
--
-- Each clinician has a level of clinical access, chosen on the invitation and changeable
-- by an administrator:
--   organization  every patient in the organization (the previous behaviour; existing
--                 members keep it)
--   department    patients registered to the clinician's department
--   own           patients the clinician registered or examined
-- On top of the level, a clinician sees a patient when they registered the record,
-- examined the patient, or hold an approved, unexpired access grant. A referral still
-- shows its recipient only the referred examination and the patient's identity. Anyone else can request access, giving a reason; an
-- administrator or the head of the patient's department decides, for a limited time.
-- In an emergency a clinician can open a record at once; that access lasts 12 hours and
-- is flagged for review. Every request, decision and emergency access is logged.
-- The organization account and administrators still have no clinical access.

alter table public.workspace_members add column clinical_access text not null default 'organization'
  check (clinical_access in ('organization', 'department', 'own'));
alter table public.invitations add column clinical_access text not null default 'organization'
  check (clinical_access in ('organization', 'department', 'own'));

-- Who registered a patient, and the department the record belongs to.
alter table public.patients add column created_by uuid references auth.users(id);
alter table public.patients add column department text not null default '';
-- Existing patients: the clinician of their first examination, and that clinician's department.
update public.patients p set created_by = (select e.created_by from public.examinations e
  where e.patient_id = p.id order by e.created_at limit 1);
update public.patients p set department = coalesce((select m.department from public.workspace_members m
  where m.workspace_id = p.workspace_id and m.user_id = p.created_by), '')
where p.created_by is not null;

create function public.stamp_patient_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_by := (select auth.uid());
  new.department := coalesce((select m.department from public.workspace_members m
    where m.workspace_id = new.workspace_id and m.user_id = (select auth.uid())), '');
  return new;
end;
$$;
create trigger stamp_patient_owner before insert on public.patients for each row execute function public.stamp_patient_owner();

create function public.protect_patient_ownership() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.created_by is distinct from old.created_by then raise exception 'A patient record keeps the clinician who registered it.'; end if;
  return new;
end;
$$;
create trigger protect_patient_ownership before update on public.patients for each row execute function public.protect_patient_ownership();

-- Renaming a department carries its patients with it, as it already does for staff,
-- devices and invitations.
create or replace function public.rename_department_members() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.name <> old.name then
    update public.workspace_members set department = new.name where workspace_id = new.workspace_id and department = old.name;
    update public.devices set department = new.name where workspace_id = new.workspace_id and department = old.name;
    update public.invitations set department = new.name where workspace_id = new.workspace_id and department = old.name;
    update public.patients set department = new.name where workspace_id = new.workspace_id and department = old.name;
  end if;
  return new;
end;
$$;

create table public.patient_access_grants (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  patient_id uuid not null,
  user_id uuid not null references auth.users(id),
  requester_name text not null,
  reason text not null check (char_length(trim(reason)) between 10 and 1000),
  emergency boolean not null default false,
  status text not null default 'requested' check (status in ('requested', 'approved', 'denied', 'revoked')),
  decided_by uuid references auth.users(id),
  decided_by_name text,
  decision_note text not null default '' check (length(decision_note) <= 1000),
  decided_at timestamptz,
  expires_at timestamptz,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, patient_id) references public.patients(workspace_id, id),
  check ((status = 'approved') = (expires_at is not null))
);
create index patient_access_grants_lookup on public.patient_access_grants(patient_id, user_id, status, expires_at);
create index patient_access_grants_workspace on public.patient_access_grants(workspace_id, status, created_at desc);
create unique index patient_access_one_open_request on public.patient_access_grants(patient_id, user_id) where status = 'requested';
alter table public.patient_access_grants enable row level security;
revoke all on public.patient_access_grants from public, anon, authenticated;

-- The single clinical access check. Clinical role first (organization accounts and
-- administrators fail it), then the clinician's level or a specific reason to see this
-- patient.
create function public.can_view_patient(target_patient uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.patients p
    join public.workspace_members m on m.workspace_id = p.workspace_id and m.user_id = (select auth.uid()) and m.status = 'active'
    join public.workspaces w on w.id = p.workspace_id
    where p.id = target_patient
      and public.has_workspace_role(p.workspace_id, array['owner', 'clinician'])
      and (
        m.role = 'owner'
        or m.clinical_access = 'organization'
        or (m.clinical_access = 'department' and m.department <> '' and p.department = m.department)
        or p.created_by = m.user_id
        or exists(select 1 from public.examinations e where e.patient_id = p.id and e.created_by = m.user_id)
        or exists(select 1 from public.patient_access_grants g
          where g.patient_id = p.id and g.user_id = m.user_id and g.status = 'approved' and g.expires_at > now())
      )
  );
$$;

create function public.is_referred_exam(target_exam uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.referrals r where r.exam_id = target_exam and r.recipient_id = (select auth.uid())
    and r.status <> 'Revoked' and public.has_workspace_role(r.workspace_id, array['owner', 'clinician']));
$$;

create function public.is_referred_patient(target_patient uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.examinations e where e.patient_id = target_patient and public.is_referred_exam(e.id));
$$;

create function public.can_view_exam(target_exam uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select public.can_view_patient(e.patient_id) from public.examinations e where e.id = target_exam), false)
    or public.is_referred_exam(target_exam);
$$;

-- Patients, examinations, recordings, audio files and referrals all use the check.
drop policy clinician_patient_read on public.patients;
create policy clinician_patient_read on public.patients for select to authenticated using (public.can_view_patient(id) or public.is_referred_patient(id));

drop policy clinician_exam_read on public.examinations;
create policy clinician_exam_read on public.examinations for select to authenticated using (public.can_view_exam(id));
drop policy clinician_exam_create on public.examinations;
create policy clinician_exam_create on public.examinations for insert to authenticated with check (
  public.has_workspace_role(workspace_id, array['owner', 'clinician']) and public.can_view_patient(patient_id)
  and created_by = (select auth.uid()) and status = 'Draft' and signed_at is null
);
drop policy clinician_exam_update on public.examinations;
create policy clinician_exam_update on public.examinations for update to authenticated
using (public.has_workspace_role(workspace_id, array['owner', 'clinician']) and public.can_view_patient(patient_id)
  and (created_by = (select auth.uid()) or public.has_workspace_role(workspace_id, array['owner'])))
with check (public.has_workspace_role(workspace_id, array['owner', 'clinician']) and public.can_view_patient(patient_id)
  and (created_by = (select auth.uid()) or public.has_workspace_role(workspace_id, array['owner'])));

drop policy clinician_audio_read on public.recordings;
create policy clinician_audio_read on public.recordings for select to authenticated using (public.can_view_exam(exam_id));

drop policy clinical_audio_download on storage.objects;
create policy clinical_audio_download on storage.objects for select to authenticated using(
  bucket_id = 'recordings' and exists(select 1 from public.recordings r where r.storage_path = name
    and public.can_view_exam(r.exam_id)
    and (r.upload_status = 'ready' or r.created_by = (select auth.uid())))
);

drop policy referral_insert on public.referrals;
create policy referral_insert on public.referrals for insert to authenticated with check(
  public.has_workspace_role(workspace_id, array['owner', 'clinician']) and created_by = (select auth.uid())
  and status = 'Awaiting review' and response = '' and disclosure_authorized
  and public.can_view_exam(exam_id)
  and exists(select 1 from public.examinations e where e.id = exam_id and e.workspace_id = referrals.workspace_id and e.status = 'Signed')
  and exists(select 1 from public.workspace_members m where m.workspace_id = referrals.workspace_id and m.user_id = recipient_id and m.role in ('owner', 'clinician') and m.status = 'active')
  and exists(select 1 from public.workspace_policies p where p.workspace_id = referrals.workspace_id and p.allow_internal_referrals)
);

-- Invitations carry the access level; accepting gives it to the new member.
drop function public.create_invitation(uuid, uuid, text, text, text);
create function public.create_invitation(invitation_id uuid, target_workspace uuid, recipient_email text, assigned_role text,
  assigned_department text, assigned_access text default 'organization')
returns uuid language plpgsql security definer set search_path = '' as $$
declare normalized_email text := lower(trim(recipient_email));
begin
  if not public.has_workspace_role(target_workspace, array['owner', 'admin']) then raise exception 'Organization administrator access is required.'; end if;
  if assigned_role = 'admin' and not public.has_workspace_role(target_workspace, array['owner']) then raise exception 'Only an owner can invite another administrator.'; end if;
  if assigned_access not in ('organization', 'department', 'own') then raise exception 'Choose a level of patient access.'; end if;
  if assigned_access = 'department' and trim(coalesce(assigned_department, '')) = '' then raise exception 'Choose a department for department-level access.'; end if;
  if normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Enter a valid email address.'; end if;
  perform pg_advisory_xact_lock(hashtext(target_workspace::text || normalized_email));
  if exists (select 1 from public.workspace_members where workspace_id = target_workspace and lower(email) = normalized_email) then raise exception 'This person is already a member.'; end if;
  update public.invitations set status = 'revoked' where workspace_id = target_workspace and lower(email) = normalized_email and status = 'pending' and expires_at <= now();
  insert into public.invitations(id, workspace_id, email, role, department, clinical_access)
    values (invitation_id, target_workspace, normalized_email, assigned_role, trim(assigned_department),
      case when assigned_role = 'clinician' then assigned_access else 'organization' end);
  return invitation_id;
end;
$$;

create or replace function public.accept_invitation(invitation_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare selected_invite public.invitations; current_user_record auth.users;
begin
  select * into current_user_record from auth.users where id = (select auth.uid());
  if current_user_record.id is null or current_user_record.email_confirmed_at is null then raise exception 'Sign in with a verified email to accept this invitation.'; end if;
  select * into selected_invite from public.invitations where id = invitation_id for update;
  if selected_invite.id is null or lower(selected_invite.email) <> lower(current_user_record.email)
    or selected_invite.status <> 'pending' or selected_invite.expires_at <= now()
  then raise exception 'Invitation is unavailable, expired or belongs to a different email address.'; end if;
  if not exists(select 1 from public.workspaces where id = selected_invite.workspace_id and status = 'active') then raise exception 'This workspace is awaiting activation.'; end if;
  insert into public.workspace_members(workspace_id, user_id, display_name, email, role, department, clinical_access)
    values (selected_invite.workspace_id, current_user_record.id, coalesce(nullif(current_user_record.raw_user_meta_data->>'display_name', ''), current_user_record.email),
      current_user_record.email, selected_invite.role, selected_invite.department, selected_invite.clinical_access)
    on conflict (workspace_id, user_id) do nothing;
  update public.invitations set status = 'accepted' where id = invitation_id;
  return selected_invite.workspace_id;
end;
$$;

create function public.set_member_access(member_id uuid, access text) returns void
language plpgsql security definer set search_path = '' as $$
declare target public.workspace_members; actor text;
begin
  select * into target from public.workspace_members where id = member_id for update;
  if target.id is null or not public.has_workspace_role(target.workspace_id, array['owner', 'admin']) then raise exception 'Administrator access is required.'; end if;
  if target.role <> 'clinician' then raise exception 'Patient access levels apply to clinicians.'; end if;
  if access not in ('organization', 'department', 'own') then raise exception 'Choose a level of patient access.'; end if;
  if access = 'department' and target.department = '' then raise exception 'Assign a department before giving department-level access.'; end if;
  if target.clinical_access = access then return; end if;
  update public.workspace_members set clinical_access = access where id = member_id;
  select display_name into actor from public.workspace_members where workspace_id = target.workspace_id and user_id = (select auth.uid());
  insert into public.workspace_activity(workspace_id, actor, action, category)
    values (target.workspace_id, coalesce(actor, 'Administrator'),
      'Patient access for ' || target.display_name || ' set to ' || case access when 'organization' then 'all patients' when 'department' then 'their department' else 'their own patients' end, 'Team');
end;
$$;

-- Moving a clinician out of their department while they have department-level access
-- would leave them without a department to see; keep the two consistent.
create or replace function public.update_workspace_member(member_id uuid, assigned_role text, assigned_department text, member_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare target public.workspace_members;
begin
  select * into target from public.workspace_members where id = member_id for update;
  if target.id is null or not public.has_workspace_role(target.workspace_id, array['owner', 'admin']) then raise exception 'Administrator access is required.'; end if;
  if target.role = 'owner' or assigned_role = 'owner' or target.user_id = (select auth.uid()) then raise exception 'Ownership and self-access changes require separate review.'; end if;
  if (target.role = 'admin' or assigned_role = 'admin') and not public.has_workspace_role(target.workspace_id, array['owner']) then raise exception 'Only an owner can change administrator access.'; end if;
  if target.clinical_access = 'department' and trim(assigned_department) = '' and assigned_role = 'clinician' then
    raise exception 'This clinician has department-level patient access. Change their access before removing their department.';
  end if;
  update public.workspace_members set role = assigned_role, department = trim(assigned_department), status = member_status,
    department_head = department_head and trim(assigned_department) = target.department and member_status = 'active'
  where id = member_id;
end;
$$;

-- Finding a patient to request access to: an exact patient number only, so the
-- directory cannot be browsed. Returns initials and birth year, never the full record.
create function public.find_patient_for_access(target_workspace uuid, patient_reference text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.patients; pending boolean;
begin
  if not public.has_workspace_role(target_workspace, array['owner', 'clinician']) then raise exception 'Clinical access is required.'; end if;
  select * into p from public.patients where workspace_id = target_workspace and lower(reference) = lower(trim(patient_reference));
  if p.id is null then return null; end if;
  select exists(select 1 from public.patient_access_grants g where g.patient_id = p.id and g.user_id = (select auth.uid()) and g.status = 'requested') into pending;
  return jsonb_build_object(
    'id', p.id, 'reference', p.reference,
    'initials', (select string_agg(left(part, 1), '') from unnest((string_to_array(trim(p.full_name), ' '))[1:2]) part),
    'birth_year', extract(year from p.date_of_birth)::int,
    'department', p.department,
    'has_access', public.can_view_patient(p.id),
    'pending_request', pending);
end;
$$;

create function public.request_patient_access(target_patient uuid, request_reason text, is_emergency boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p public.patients; requester public.workspace_members; grant_id uuid;
begin
  select * into p from public.patients where id = target_patient;
  if p.id is null or not public.has_workspace_role(p.workspace_id, array['owner', 'clinician']) then raise exception 'Clinical access is required.'; end if;
  select * into requester from public.workspace_members where workspace_id = p.workspace_id and user_id = (select auth.uid());
  if public.can_view_patient(p.id) then raise exception 'You already have access to this patient.'; end if;
  if char_length(trim(coalesce(request_reason, ''))) < 10 then raise exception 'Explain why you need access (at least 10 characters).'; end if;
  if exists(select 1 from public.patient_access_grants where patient_id = p.id and user_id = requester.user_id and status = 'requested') then
    raise exception 'You already have a request waiting for this patient.';
  end if;
  insert into public.patient_access_grants(workspace_id, patient_id, user_id, requester_name, reason, emergency, status, decided_at, expires_at)
    values (p.workspace_id, p.id, requester.user_id, requester.display_name, trim(request_reason), coalesce(is_emergency, false),
      case when is_emergency then 'approved' else 'requested' end,
      case when is_emergency then now() end,
      case when is_emergency then now() + interval '12 hours' end)
    returning id into grant_id;
  insert into public.workspace_activity(workspace_id, actor, action, category)
    values (p.workspace_id, requester.display_name,
      case when is_emergency then 'Emergency access to patient ' || p.reference || ' (12 hours, for review)'
        else 'Requested access to patient ' || p.reference end, 'Patient');
  return grant_id;
end;
$$;

-- Administrators decide any request; a head of department decides requests for patients
-- of their department. Nobody decides their own request.
create function public.can_decide_access(target_grant public.patient_access_grants) returns boolean
language sql stable security definer set search_path = '' as $$
  select target_grant.user_id <> (select auth.uid()) and (
    public.has_workspace_role(target_grant.workspace_id, array['owner', 'admin'])
    or exists(select 1 from public.workspace_members m join public.patients p on p.id = target_grant.patient_id
      where m.workspace_id = target_grant.workspace_id and m.user_id = (select auth.uid()) and m.status = 'active'
        and m.department_head and m.department <> '' and m.department = p.department
        and public.has_workspace_role(target_grant.workspace_id, array['owner', 'clinician'])));
$$;

create function public.decide_patient_access(grant_id uuid, approve boolean, hours integer, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.patient_access_grants; actor text; ref text;
begin
  select * into g from public.patient_access_grants where id = grant_id for update;
  if g.id is null or not public.can_decide_access(g) then raise exception 'You cannot decide this request.'; end if;
  if g.status <> 'requested' then raise exception 'This request has already been decided.'; end if;
  if approve and (hours is null or hours < 1 or hours > 720) then raise exception 'Choose how long access lasts, up to 30 days.'; end if;
  select display_name into actor from public.workspace_members where workspace_id = g.workspace_id and user_id = (select auth.uid());
  select reference into ref from public.patients where id = g.patient_id;
  update public.patient_access_grants set
    status = case when approve then 'approved' else 'denied' end,
    decided_by = (select auth.uid()), decided_by_name = actor, decided_at = now(),
    decision_note = left(trim(coalesce(note, '')), 1000),
    expires_at = case when approve then now() + make_interval(hours => hours) end
  where id = grant_id;
  insert into public.workspace_activity(workspace_id, actor, action, category)
    values (g.workspace_id, coalesce(actor, 'Administrator'),
      case when approve then 'Approved access to patient ' || ref || ' for ' || g.requester_name || ' (' || hours || ' hours)'
        else 'Declined access to patient ' || ref || ' for ' || g.requester_name end, 'Patient');
end;
$$;

-- Ending access early, or marking an emergency access as reviewed.
create function public.end_patient_access(grant_id uuid, mark_reviewed boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.patient_access_grants; actor text; ref text;
begin
  select * into g from public.patient_access_grants where id = grant_id for update;
  if g.id is null then raise exception 'Access record not found.'; end if;
  select display_name into actor from public.workspace_members where workspace_id = g.workspace_id and user_id = (select auth.uid());
  select reference into ref from public.patients where id = g.patient_id;
  if mark_reviewed then
    if not public.can_decide_access(g) or not g.emergency then raise exception 'You cannot review this access.'; end if;
    update public.patient_access_grants set reviewed_at = now() where id = grant_id;
    insert into public.workspace_activity(workspace_id, actor, action, category)
      values (g.workspace_id, coalesce(actor, 'Administrator'), 'Reviewed emergency access to patient ' || ref || ' by ' || g.requester_name, 'Patient');
    return;
  end if;
  if g.user_id <> (select auth.uid()) and not public.can_decide_access(g) then raise exception 'You cannot end this access.'; end if;
  if g.status not in ('requested', 'approved') then raise exception 'This access has already ended.'; end if;
  update public.patient_access_grants set status = 'revoked', expires_at = null,
    decided_by = coalesce(decided_by, (select auth.uid())), decided_by_name = coalesce(decided_by_name, actor), decided_at = coalesce(decided_at, now())
  where id = grant_id;
  insert into public.workspace_activity(workspace_id, actor, action, category)
    values (g.workspace_id, coalesce(actor, 'Clinician'),
      case when g.status = 'requested' then 'Withdrew request for patient ' || ref else 'Ended access to patient ' || ref || ' for ' || g.requester_name end, 'Patient');
end;
$$;

-- Requests the caller can see: their own; for heads, their department's; for
-- administrators, all. Patients appear by number and initials only.
create function public.patient_access_requests(target_workspace uuid)
returns table(id uuid, patient_id uuid, patient_reference text, patient_initials text, patient_department text,
  user_id uuid, requester_name text, reason text, emergency boolean, status text, expires_at timestamptz,
  decided_by_name text, decision_note text, decided_at timestamptz, reviewed_at timestamptz, created_at timestamptz,
  is_mine boolean, can_decide boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member(target_workspace) then raise exception 'Organization access is required.'; end if;
  return query
  select g.id, g.patient_id, p.reference,
    (select string_agg(left(part, 1), '') from unnest((string_to_array(trim(p.full_name), ' '))[1:2]) part),
    p.department, g.user_id, g.requester_name, g.reason, g.emergency,
    case when g.status = 'approved' and g.expires_at <= now() then 'expired' else g.status end,
    g.expires_at, g.decided_by_name, g.decision_note, g.decided_at, g.reviewed_at, g.created_at,
    g.user_id = (select auth.uid()), public.can_decide_access(g)
  from public.patient_access_grants g join public.patients p on p.id = g.patient_id
  where g.workspace_id = target_workspace
    and (g.user_id = (select auth.uid()) or public.can_decide_access(g))
  order by (g.status = 'requested') desc, (g.emergency and g.reviewed_at is null) desc, g.created_at desc
  limit 500;
end;
$$;

revoke all on function public.can_view_patient(uuid), public.can_view_exam(uuid), public.is_referred_exam(uuid), public.is_referred_patient(uuid), public.stamp_patient_owner(), public.protect_patient_ownership(),
  public.create_invitation(uuid, uuid, text, text, text, text), public.set_member_access(uuid, text),
  public.find_patient_for_access(uuid, text), public.request_patient_access(uuid, text, boolean),
  public.can_decide_access(public.patient_access_grants), public.decide_patient_access(uuid, boolean, integer, text),
  public.end_patient_access(uuid, boolean), public.patient_access_requests(uuid)
from public, anon;
grant execute on function public.can_view_patient(uuid), public.can_view_exam(uuid), public.is_referred_exam(uuid), public.is_referred_patient(uuid),
  public.create_invitation(uuid, uuid, text, text, text, text), public.set_member_access(uuid, text),
  public.find_patient_for_access(uuid, text), public.request_patient_access(uuid, text, boolean),
  public.decide_patient_access(uuid, boolean, integer, text),
  public.end_patient_access(uuid, boolean), public.patient_access_requests(uuid)
to authenticated;

-- Screens refresh when access changes.
create trigger refresh_workspace after insert or update on public.patient_access_grants for each row execute function public.notify_workspace_refresh();

create or replace function public.application_health() returns jsonb language sql stable security definer set search_path = '' as $$ select jsonb_build_object('schema_version', 10); $$;

commit;
