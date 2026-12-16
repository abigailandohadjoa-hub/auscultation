-- HeartBeat Listener: fresh-project installation. Contains no patient or demonstration data.
-- Run this file once in an EMPTY Supabase project's SQL editor. Do not also run the individual migrations.
begin;
do $$ begin if to_regclass('public.workspaces') is not null then raise exception 'Workspace tables already exist. Use unapplied migrations instead of the fresh installation bundle.'; end if; end; $$;

-- 202611280001_initial_workspaces.sql

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  kind text not null check (kind in ('hospital', 'independent')),
  status text not null default 'pending' check (status in ('pending', 'active')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  user_id uuid not null references auth.users(id),
  display_name text not null,
  email text not null,
  role text not null check (role in ('owner', 'admin', 'clinician')),
  department text not null default '',
  unique (workspace_id, user_id)
);

create index workspace_members_user_id on public.workspace_members(user_id);

create table public.patients (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  full_name text not null check (char_length(trim(full_name)) between 2 and 150),
  date_of_birth date not null check (date_of_birth <= current_date),
  reference text not null,
  sex text not null check (sex in ('Female', 'Male', 'Other', 'Unspecified')),
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, reference)
);

create table public.examinations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  patient_id uuid not null,
  mode text not null check (mode in ('Heart', 'Lungs', 'Heart & lungs')),
  indication text not null check (char_length(trim(indication)) between 1 and 500),
  notes text not null default '',
  recording_authorized boolean not null default false,
  status text not null default 'Draft' check (status in ('Draft', 'Ready for review', 'Signed')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  signed_at timestamptz,
  signed_by uuid references auth.users(id),
  unique (workspace_id, id),
  foreign key (workspace_id, patient_id) references public.patients(workspace_id, id),
  check ((status = 'Signed') = (signed_at is not null)),
  check ((status = 'Signed') = (signed_by is not null))
);

create table public.recordings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  exam_id uuid not null,
  site text not null check (char_length(trim(site)) between 1 and 120),
  mode text not null check (mode in ('Heart', 'Lungs')),
  duration integer not null check (duration between 1 and 125),
  mime_type text not null,
  source text not null check (source = 'Browser microphone'),
  quality text not null default 'Unassessed' check (quality = 'Unassessed'),
  storage_path text not null unique,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, exam_id) references public.examinations(workspace_id, id),
  check (storage_path like workspace_id::text || '/' || exam_id::text || '/' || id::text || '.%')
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  email text not null,
  role text not null check (role in ('admin', 'clinician')),
  department text not null default '',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);

create unique index invitations_one_pending_email on public.invitations(workspace_id, lower(email)) where status = 'pending';
create index patients_workspace on public.patients(workspace_id);
create index examinations_workspace on public.examinations(workspace_id, created_at desc);
create index recordings_workspace on public.recordings(workspace_id, exam_id);
create index invitations_workspace on public.invitations(workspace_id);

create function public.is_member(target_workspace uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members
    where workspace_id = target_workspace and user_id = (select auth.uid())
  );
$$;

create function public.has_workspace_role(target_workspace uuid, allowed_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    join public.workspaces w on w.id = m.workspace_id
    where m.workspace_id = target_workspace and m.user_id = (select auth.uid())
      and m.role = any(allowed_roles) and w.status = 'active'
  );
$$;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.patients enable row level security;
alter table public.examinations enable row level security;
alter table public.recordings enable row level security;
alter table public.invitations enable row level security;

revoke all on public.workspaces, public.workspace_members, public.patients, public.examinations, public.recordings, public.invitations from anon, authenticated;
grant select on public.workspaces, public.workspace_members, public.invitations to authenticated;
grant select, insert on public.patients, public.recordings to authenticated;
grant select, insert, update on public.examinations to authenticated;

create policy member_workspace on public.workspaces for select to authenticated using (public.is_member(id));
create policy member_directory on public.workspace_members for select to authenticated using (public.is_member(workspace_id));
create policy clinician_patient_read on public.patients for select to authenticated using (public.has_workspace_role(workspace_id, array['owner', 'clinician']));
create policy clinician_patient_create on public.patients for insert to authenticated with check (public.has_workspace_role(workspace_id, array['owner', 'clinician']));
create policy clinician_exam_read on public.examinations for select to authenticated using (public.has_workspace_role(workspace_id, array['owner', 'clinician']));
create policy clinician_exam_create on public.examinations for insert to authenticated with check (
  public.has_workspace_role(workspace_id, array['owner', 'clinician'])
  and created_by = (select auth.uid()) and status = 'Draft' and signed_at is null
);
create policy clinician_exam_update on public.examinations for update to authenticated
using (public.has_workspace_role(workspace_id, array['owner', 'clinician']) and (created_by = (select auth.uid()) or public.has_workspace_role(workspace_id, array['owner'])))
with check (public.has_workspace_role(workspace_id, array['owner', 'clinician']) and (created_by = (select auth.uid()) or public.has_workspace_role(workspace_id, array['owner'])));
create policy clinician_audio_read on public.recordings for select to authenticated using (public.has_workspace_role(workspace_id, array['owner', 'clinician']));
create policy clinician_audio_create on public.recordings for insert to authenticated with check (
  public.has_workspace_role(workspace_id, array['owner', 'clinician']) and exists (
    select 1 from public.examinations e where e.id = exam_id and e.workspace_id = recordings.workspace_id
    and e.status <> 'Signed' and e.recording_authorized
    and (e.created_by = (select auth.uid()) or public.has_workspace_role(e.workspace_id, array['owner']))
    and (e.mode = 'Heart & lungs' or e.mode = recordings.mode)
  )
);
create policy admin_invitations_read on public.invitations for select to authenticated using (public.has_workspace_role(workspace_id, array['owner', 'admin']));

create function public.protect_exam() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status = 'Signed' then raise exception 'A signed examination cannot be edited.'; end if;
  if row(new.id, new.workspace_id, new.patient_id, new.created_by, new.created_at)
     is distinct from row(old.id, old.workspace_id, old.patient_id, old.created_by, old.created_at)
  then raise exception 'Examination identity and provenance cannot be changed.'; end if;
  if new.status = 'Signed' then
    if length(trim(new.notes)) = 0 then raise exception 'Add a clinical assessment before signing.'; end if;
    new.signed_at := now();
    new.signed_by := (select auth.uid());
  else new.signed_at := null; new.signed_by := null;
  end if;
  return new;
end;
$$;
create trigger protect_signed_exam before update on public.examinations for each row execute function public.protect_exam();

create function public.check_recording_exam() returns trigger language plpgsql set search_path = '' as $$
declare target_exam public.examinations;
begin
  select * into target_exam from public.examinations
    where id = new.exam_id and workspace_id = new.workspace_id for update;
  if target_exam.id is null or target_exam.status = 'Signed' or not target_exam.recording_authorized then
    raise exception 'Recordings require an authorized, unsigned examination.';
  end if;
  if target_exam.mode <> 'Heart & lungs' and target_exam.mode <> new.mode then
    raise exception 'The recording mode must match its examination.';
  end if;
  return new;
end;
$$;
create trigger check_recording_exam before insert on public.recordings for each row execute function public.check_recording_exam();

create function public.create_workspace(workspace_name text, workspace_kind text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid; current_user_record auth.users;
begin
  select * into current_user_record from auth.users where id = (select auth.uid());
  if current_user_record.id is null or current_user_record.email_confirmed_at is null then raise exception 'Sign in with a verified email before creating a workspace.'; end if;
  insert into public.workspaces(name, kind, created_by)
    values (trim(workspace_name), workspace_kind, current_user_record.id) returning id into new_id;
  insert into public.workspace_members(workspace_id, user_id, display_name, email, role)
    values (new_id, current_user_record.id, coalesce(nullif(current_user_record.raw_user_meta_data->>'display_name', ''), current_user_record.email), current_user_record.email, 'owner');
  return new_id;
end;
$$;

create function public.create_invitation(invitation_id uuid, target_workspace uuid, recipient_email text, assigned_role text, assigned_department text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare normalized_email text := lower(trim(recipient_email));
begin
  if not public.has_workspace_role(target_workspace, array['owner', 'admin']) then raise exception 'Organization administrator access is required.'; end if;
  if normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Enter a valid email address.'; end if;
  perform pg_advisory_xact_lock(hashtext(target_workspace::text || normalized_email));
  if exists (select 1 from public.workspace_members where workspace_id = target_workspace and lower(email) = normalized_email) then raise exception 'This person is already a member.'; end if;
  update public.invitations set status = 'revoked' where workspace_id = target_workspace and lower(email) = normalized_email and status = 'pending' and expires_at <= now();
  insert into public.invitations(id, workspace_id, email, role, department)
    values (invitation_id, target_workspace, normalized_email, assigned_role, trim(assigned_department));
  return invitation_id;
end;
$$;

create function public.revoke_invitation(invitation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare selected_invite public.invitations;
begin
  select * into selected_invite from public.invitations where id = invitation_id for update;
  if selected_invite.id is null or not public.has_workspace_role(selected_invite.workspace_id, array['owner', 'admin']) then raise exception 'Invitation unavailable or permission denied.'; end if;
  if selected_invite.status <> 'pending' then raise exception 'This invitation has already been used or revoked.'; end if;
  update public.invitations set status = 'revoked' where id = invitation_id;
end;
$$;

create function public.accept_invitation(invitation_id uuid)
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
  insert into public.workspace_members(workspace_id, user_id, display_name, email, role, department)
    values (selected_invite.workspace_id, current_user_record.id, coalesce(nullif(current_user_record.raw_user_meta_data->>'display_name', ''), current_user_record.email), current_user_record.email, selected_invite.role, selected_invite.department)
    on conflict (workspace_id, user_id) do nothing;
  update public.invitations set status = 'accepted' where id = invitation_id;
  return selected_invite.workspace_id;
end;
$$;

revoke all on function public.is_member(uuid), public.has_workspace_role(uuid, text[]), public.create_workspace(text, text), public.create_invitation(uuid, uuid, text, text, text), public.revoke_invitation(uuid), public.accept_invitation(uuid) from public, anon;
grant execute on function public.is_member(uuid), public.has_workspace_role(uuid, text[]), public.create_workspace(text, text), public.create_invitation(uuid, uuid, text, text, text), public.revoke_invitation(uuid), public.accept_invitation(uuid) to authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('recordings', 'recordings', false, 20971520, array['audio/webm', 'audio/webm;codecs=opus', 'audio/mp4']);

create policy clinical_audio_download on storage.objects for select to authenticated using (
  bucket_id = 'recordings' and exists (
    select 1 from public.recordings r where r.storage_path = name
    and public.has_workspace_role(r.workspace_id, array['owner', 'clinician'])
  )
);
create policy clinical_audio_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'recordings' and exists (
    select 1 from public.examinations e
    where e.workspace_id::text = split_part(name, '/', 1) and e.id::text = split_part(name, '/', 2)
      and public.has_workspace_role(e.workspace_id, array['owner', 'clinician'])
      and e.status <> 'Signed' and e.recording_authorized
      and (e.created_by = (select auth.uid()) or public.has_workspace_role(e.workspace_id, array['owner']))
  )
);
create policy clinical_audio_failed_upload_cleanup on storage.objects for delete to authenticated using (
  bucket_id = 'recordings' and owner_id = (select auth.uid())::text
  and not exists (select 1 from public.recordings r where r.storage_path = name)
);



-- 202611280002_workspace_operations.sql

alter table public.workspace_members add column status text not null default 'active' check (status in ('active', 'inactive'));

create or replace function public.is_member(target_workspace uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.workspace_members where workspace_id = target_workspace and user_id = (select auth.uid()) and status = 'active');
$$;

create or replace function public.has_workspace_role(target_workspace uuid, allowed_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.workspace_members m join public.workspaces w on w.id = m.workspace_id
    where m.workspace_id = target_workspace and m.user_id = (select auth.uid()) and m.role = any(allowed_roles)
    and m.status = 'active' and w.status = 'active');
$$;

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  name text not null check (length(trim(name)) between 2 and 80),
  description text not null default '' check (length(description) <= 500),
  created_at timestamptz not null default now(),
  unique(workspace_id, name)
);
create unique index departments_unique_name on public.departments(workspace_id, lower(name));

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  name text not null check (length(trim(name)) between 2 and 100),
  serial_number text not null check (length(trim(serial_number)) between 1 and 100),
  model text not null check (length(trim(model)) between 1 and 100),
  department text not null default '',
  status text not null default 'Available' check (status in ('Available', 'In service', 'Maintenance', 'Retired')),
  notes text not null default '' check (length(notes) <= 1000),
  created_at timestamptz not null default now()
);
create unique index device_unique_serial on public.devices(workspace_id, lower(serial_number));

create table public.workspace_policies (
  id uuid primary key,
  workspace_id uuid not null unique references public.workspaces(id),
  require_recording_authorization boolean not null default true check (require_recording_authorization),
  allow_audio_download boolean not null default true,
  allow_internal_referrals boolean not null default true,
  offline_access text not null default 'Disabled' check (offline_access in ('Disabled', 'Authorized device only')),
  retention_days integer not null default 365 check (retention_days between 30 and 3650),
  retention_hold boolean not null default false,
  policy_notes text not null default '' check (length(policy_notes) <= 3000),
  updated_at timestamptz not null default now(),
  check (id = workspace_id)
);

insert into public.workspace_policies(id,workspace_id) select id,id from public.workspaces;
create function public.initialize_workspace_policy() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.workspace_policies(id, workspace_id) values(new.id,new.id);
  return new;
end;
$$;
create trigger new_workspace_policy after insert on public.workspaces for each row execute function public.initialize_workspace_policy();

create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  exam_id uuid not null,
  created_by uuid not null references auth.users(id),
  recipient_id uuid not null references auth.users(id),
  reason text not null check (length(trim(reason)) between 1 and 3000),
  priority text not null default 'Routine' check (priority in ('Routine', 'Urgent')),
  status text not null default 'Awaiting review' check (status in ('Awaiting review', 'In review', 'Needs information', 'Completed', 'Revoked')),
  response text not null default '' check (length(response) <= 5000),
  disclosure_authorized boolean not null check (disclosure_authorized),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, exam_id) references public.examinations(workspace_id,id),
  check (created_by <> recipient_id)
);
create index referrals_workspace on public.referrals(workspace_id, created_at desc);

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  created_by uuid not null references auth.users(id),
  subject text not null check (length(trim(subject)) between 3 and 150),
  category text not null check (category in ('Device','Recording','Synchronization','Account access','Privacy','Other')),
  priority text not null default 'Normal' check (priority in ('Normal','High')),
  description text not null check (length(trim(description)) between 5 and 5000),
  status text not null default 'Open' check (status in ('Open','In progress','Resolved')),
  resolution text not null default '' check (length(resolution) <= 3000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_tickets_workspace on public.support_tickets(workspace_id,created_at desc);

create table public.workspace_activity (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  actor text not null,
  action text not null,
  category text not null check (category in ('Examination','Patient','Team','Device','Settings','Support','Referral')),
  created_at timestamptz not null default now()
);
create index activity_workspace on public.workspace_activity(workspace_id,created_at desc);

alter table public.departments enable row level security;
alter table public.devices enable row level security;
alter table public.workspace_policies enable row level security;
alter table public.referrals enable row level security;
alter table public.support_tickets enable row level security;
alter table public.workspace_activity enable row level security;
revoke all on public.departments, public.devices, public.workspace_policies, public.referrals, public.support_tickets, public.workspace_activity from anon, authenticated;
grant select,insert,update on public.departments, public.devices, public.workspace_policies, public.referrals, public.support_tickets to authenticated;
grant select on public.workspace_activity to authenticated;

create policy department_read on public.departments for select to authenticated using(public.is_member(workspace_id));
create policy department_insert on public.departments for insert to authenticated with check(public.has_workspace_role(workspace_id,array['owner','admin']));
create policy department_update on public.departments for update to authenticated using(public.has_workspace_role(workspace_id,array['owner','admin'])) with check(public.has_workspace_role(workspace_id,array['owner','admin']));
create policy device_read on public.devices for select to authenticated using(public.is_member(workspace_id));
create policy device_insert on public.devices for insert to authenticated with check(public.has_workspace_role(workspace_id,array['owner','admin']));
create policy device_update on public.devices for update to authenticated using(public.has_workspace_role(workspace_id,array['owner','admin'])) with check(public.has_workspace_role(workspace_id,array['owner','admin']));
create policy workspace_policy_read on public.workspace_policies for select to authenticated using(public.is_member(workspace_id));
create policy workspace_policy_insert on public.workspace_policies for insert to authenticated with check(public.has_workspace_role(workspace_id,array['owner','admin']));
create policy workspace_policy_update on public.workspace_policies for update to authenticated using(public.has_workspace_role(workspace_id,array['owner','admin'])) with check(public.has_workspace_role(workspace_id,array['owner','admin']));
create policy referral_read on public.referrals for select to authenticated using(public.has_workspace_role(workspace_id,array['owner','clinician']) and ((select auth.uid()) in (created_by,recipient_id)));
create policy referral_insert on public.referrals for insert to authenticated with check(
  public.has_workspace_role(workspace_id,array['owner','clinician']) and created_by = (select auth.uid())
  and status='Awaiting review' and response='' and disclosure_authorized
  and exists(select 1 from public.examinations e where e.id=exam_id and e.workspace_id=referrals.workspace_id and e.status='Signed')
  and exists(select 1 from public.workspace_members m where m.workspace_id=referrals.workspace_id and m.user_id=recipient_id and m.role in ('owner','clinician') and m.status='active')
  and exists(select 1 from public.workspace_policies p where p.workspace_id=referrals.workspace_id and p.allow_internal_referrals)
);
create policy referral_update on public.referrals for update to authenticated using(public.has_workspace_role(workspace_id,array['owner','clinician']) and ((select auth.uid()) in (created_by,recipient_id))) with check(public.has_workspace_role(workspace_id,array['owner','clinician']) and ((select auth.uid()) in (created_by,recipient_id)));
create policy support_read on public.support_tickets for select to authenticated using(public.is_member(workspace_id) and (created_by=(select auth.uid()) or public.has_workspace_role(workspace_id,array['owner','admin'])));
create policy support_insert on public.support_tickets for insert to authenticated with check(public.has_workspace_role(workspace_id,array['owner','admin','clinician']) and created_by=(select auth.uid()) and status='Open' and resolution='');
create policy support_update on public.support_tickets for update to authenticated using(public.is_member(workspace_id) and (created_by=(select auth.uid()) or public.has_workspace_role(workspace_id,array['owner','admin']))) with check(public.is_member(workspace_id) and (created_by=(select auth.uid()) or public.has_workspace_role(workspace_id,array['owner','admin'])));
create policy activity_read on public.workspace_activity for select to authenticated using(public.has_workspace_role(workspace_id,array['owner','admin']));

create function public.keep_workspace_identity() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.id <> old.id or new.workspace_id <> old.workspace_id then raise exception 'Resource identity and workspace cannot be changed.'; end if;
  return new;
end;
$$;
create trigger department_identity before update on public.departments for each row execute function public.keep_workspace_identity();
create trigger device_identity before update on public.devices for each row execute function public.keep_workspace_identity();
create trigger policy_identity before update on public.workspace_policies for each row execute function public.keep_workspace_identity();

create function public.protect_referral() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status in ('Completed','Revoked') then raise exception 'This referral is closed.'; end if;
  if row(new.id,new.workspace_id,new.exam_id,new.created_by,new.recipient_id,new.reason,new.priority,new.disclosure_authorized,new.created_at)
    is distinct from row(old.id,old.workspace_id,old.exam_id,old.created_by,old.recipient_id,old.reason,old.priority,old.disclosure_authorized,old.created_at)
    then raise exception 'Referral scope and provenance cannot be changed.'; end if;
  if new.status='Revoked' then
    if (select auth.uid()) <> old.created_by or new.response <> old.response then raise exception 'Only the sender can revoke the original referral.'; end if;
  else
    if (select auth.uid()) <> old.recipient_id then raise exception 'Only the recipient can respond.'; end if;
    if new.status='Awaiting review' then raise exception 'Choose a review status.'; end if;
    if new.status in ('Completed','Needs information') and trim(new.response)='' then raise exception 'Add a response for the referring clinician.'; end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger protect_referral_update before update on public.referrals for each row execute function public.protect_referral();

create function public.protect_support_ticket() returns trigger language plpgsql set search_path = '' as $$
begin
  if row(new.id,new.workspace_id,new.created_by,new.subject,new.category,new.priority,new.description,new.created_at)
    is distinct from row(old.id,old.workspace_id,old.created_by,old.subject,old.category,old.priority,old.description,old.created_at)
    then raise exception 'Ticket scope and original report cannot be changed.'; end if;
  if new.status='Resolved' and trim(new.resolution)='' then raise exception 'Add a resolution before closing the ticket.'; end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger protect_ticket_update before update on public.support_tickets for each row execute function public.protect_support_ticket();

create function public.log_workspace_change() returns trigger language plpgsql security definer set search_path = '' as $$
declare actor_name text; event_category text;
begin
  select display_name into actor_name from public.workspace_members where user_id=(select auth.uid()) and workspace_id=new.workspace_id limit 1;
  event_category := case tg_table_name when 'patients' then 'Patient' when 'examinations' then 'Examination' when 'devices' then 'Device' when 'workspace_policies' then 'Settings' when 'referrals' then 'Referral' when 'support_tickets' then 'Support' else 'Team' end;
  insert into public.workspace_activity(workspace_id,actor,action,category)
    values(new.workspace_id,coalesce(actor_name,'System'),replace(tg_table_name,'_',' ') || case when tg_op='INSERT' then ' created' else ' updated' end,event_category);
  return new;
end;
$$;
create trigger log_patient after insert on public.patients for each row execute function public.log_workspace_change();
create trigger log_exam after insert or update on public.examinations for each row execute function public.log_workspace_change();
create trigger log_department after insert or update on public.departments for each row execute function public.log_workspace_change();
create trigger log_device after insert or update on public.devices for each row execute function public.log_workspace_change();
create trigger log_policy after update on public.workspace_policies for each row execute function public.log_workspace_change();
create trigger log_referral after insert or update on public.referrals for each row execute function public.log_workspace_change();
create trigger log_ticket after insert or update on public.support_tickets for each row execute function public.log_workspace_change();
create trigger log_invitation after insert or update on public.invitations for each row execute function public.log_workspace_change();
create trigger log_membership after insert or update on public.workspace_members for each row execute function public.log_workspace_change();

create function public.rename_department_members() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.name <> old.name then
    update public.workspace_members set department=new.name where workspace_id=new.workspace_id and department=old.name;
    update public.devices set department=new.name where workspace_id=new.workspace_id and department=old.name;
    update public.invitations set department=new.name where workspace_id=new.workspace_id and department=old.name;
  end if;
  return new;
end;
$$;
create trigger department_rename_members after update on public.departments for each row execute function public.rename_department_members();

create function public.update_workspace_member(member_id uuid, assigned_role text, assigned_department text, member_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare target public.workspace_members;
begin
  select * into target from public.workspace_members where id=member_id for update;
  if target.id is null or not public.has_workspace_role(target.workspace_id,array['owner','admin']) then raise exception 'Administrator access is required.'; end if;
  if target.role='owner' or assigned_role='owner' or target.user_id=(select auth.uid()) then raise exception 'Ownership and self-access changes require separate review.'; end if;
  if (target.role='admin' or assigned_role='admin') and not public.has_workspace_role(target.workspace_id,array['owner']) then raise exception 'Only an owner can change administrator access.'; end if;
  update public.workspace_members set role=assigned_role,department=trim(assigned_department),status=member_status where id=member_id;
end;
$$;

create function public.rename_workspace(target_workspace uuid, workspace_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_workspace_role(target_workspace,array['owner','admin']) then raise exception 'Administrator access is required.'; end if;
  update public.workspaces set name=trim(workspace_name) where id=target_workspace;
  insert into public.workspace_activity(workspace_id,actor,action,category)
    select target_workspace,display_name,'Workspace name updated','Settings' from public.workspace_members where workspace_id=target_workspace and user_id=(select auth.uid());
end;
$$;
revoke all on function public.update_workspace_member(uuid,text,text,text), public.rename_workspace(uuid,text) from public,anon;
grant execute on function public.update_workspace_member(uuid,text,text,text), public.rename_workspace(uuid,text) to authenticated;


-- Aggregate operational counts without returning patient records to administrators.
create function public.organization_activity_summary(target_workspace uuid, period_start timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_workspace_role(target_workspace,array['owner','admin']) then raise exception 'Administrator access is required.'; end if;
  if period_start < now() - interval '366 days' or period_start > now() then raise exception 'Choose a reporting period within the previous year.'; end if;
  return jsonb_build_object(
    'exams_total',(select count(*) from public.examinations where workspace_id=target_workspace and created_at >= period_start),
    'signed_total',(select count(*) from public.examinations where workspace_id=target_workspace and created_at >= period_start and status='Signed'),
    'draft_total',(select count(*) from public.examinations where workspace_id=target_workspace and created_at >= period_start and status<>'Signed'),
    'heart_total',(select count(*) from public.examinations where workspace_id=target_workspace and created_at >= period_start and mode='Heart'),
    'lungs_total',(select count(*) from public.examinations where workspace_id=target_workspace and created_at >= period_start and mode='Lungs'),
    'combined_total',(select count(*) from public.examinations where workspace_id=target_workspace and created_at >= period_start and mode='Heart & lungs'),
    'recordings_total',(select count(*) from public.recordings where workspace_id=target_workspace and created_at >= period_start),
    'daily',(select coalesce(jsonb_agg(day_row order by day_row.day),'[]'::jsonb) from (select date_trunc('day',created_at)::date as day,count(*) as count from public.examinations where workspace_id=target_workspace and created_at >= period_start group by 1) day_row)
  );
end;
$$;
revoke all on function public.organization_activity_summary(uuid,timestamptz) from public,anon;
grant execute on function public.organization_activity_summary(uuid,timestamptz) to authenticated;

create function public.sync_my_profile() returns void language plpgsql security definer set search_path = '' as $$
declare profile_name text;
begin
  if (select auth.uid()) is null then raise exception 'Sign in to update your profile.'; end if;
  select raw_user_meta_data->>'display_name' into profile_name from auth.users where id=(select auth.uid());
  if length(trim(profile_name)) not between 2 and 150 then raise exception 'Enter a valid display name.'; end if;
  update public.workspace_members set display_name=trim(profile_name) where user_id=(select auth.uid());
end;
$$;
revoke all on function public.sync_my_profile() from public,anon;
grant execute on function public.sync_my_profile() to authenticated;



-- 202611290003_live_workspace.sql

alter table public.examinations add column revision integer not null default 0;
alter table public.recordings add column upload_status text not null default 'ready' check(upload_status in ('pending','ready'));
alter table public.recordings add column created_by uuid references auth.users(id);
alter table public.recordings add column sha256 text check(sha256 ~ '^[a-f0-9]{64}$');
alter table public.recordings add column byte_size bigint check(byte_size > 0 and byte_size <= 20971520);
update public.recordings r set created_by=e.created_by from public.examinations e where e.id=r.exam_id;
alter table public.recordings alter column created_by set not null;

alter table public.workspace_activity add column actor_id uuid default auth.uid() references auth.users(id);

alter table public.workspaces drop constraint workspaces_status_check;
alter table public.workspaces add constraint workspaces_status_check check(status in ('pending','active','suspended','rejected'));

create table public.workspace_refresh (
  workspace_id uuid primary key references public.workspaces(id),
  version bigint not null default 1,
  changed_at timestamptz not null default now()
);
alter table public.workspace_refresh enable row level security;
revoke all on public.workspace_refresh from public, anon, authenticated;
grant select on public.workspace_refresh to authenticated;
create policy refresh_read on public.workspace_refresh for select to authenticated using(public.is_member(workspace_id));
insert into public.workspace_refresh(workspace_id) select id from public.workspaces;

create function public.notify_workspace_refresh() returns trigger language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
  if tg_table_name='workspaces' then target:=new.id; else target:=new.workspace_id; end if;
  insert into public.workspace_refresh(workspace_id) values(target)
    on conflict(workspace_id) do update set version=public.workspace_refresh.version+1,changed_at=now();
  return new;
end;
$$;
do $$
declare table_name text;
begin
  foreach table_name in array array['workspaces','workspace_members','patients','examinations','recordings','invitations','departments','devices','workspace_policies','referrals','support_tickets','workspace_activity'] loop
    execute format('create trigger refresh_workspace after insert or update on public.%I for each row execute function public.notify_workspace_refresh()',table_name);
  end loop;
  if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='workspace_refresh') then
    alter publication supabase_realtime add table public.workspace_refresh;
  end if;
end;
$$;

-- Content remains in private object storage. Browser clients reserve and finalize through checked RPCs.
revoke insert on public.recordings from authenticated;
drop policy clinical_audio_upload on storage.objects;
drop policy clinical_audio_download on storage.objects;
create policy clinical_audio_upload on storage.objects for insert to authenticated with check(
  bucket_id='recordings' and exists(select 1 from public.recordings r join public.examinations e on e.id=r.exam_id
    where r.storage_path=name and r.created_by=(select auth.uid()) and r.upload_status='pending'
    and e.status<>'Signed' and e.recording_authorized and public.has_workspace_role(r.workspace_id,array['owner','clinician']))
);
create policy clinical_audio_download on storage.objects for select to authenticated using(
  bucket_id='recordings' and exists(select 1 from public.recordings r where r.storage_path=name
    and public.has_workspace_role(r.workspace_id,array['owner','clinician'])
    and (r.upload_status='ready' or r.created_by=(select auth.uid())))
);

create function public.reserve_recording_upload(recording_id uuid,target_exam uuid,recording_site text,recording_mode text,duration_seconds integer,audio_mime_type text,audio_sha256 text,audio_bytes bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare exam public.examinations; reserved public.recordings; path text;
begin
  select * into exam from public.examinations where id=target_exam for update;
  if exam.id is null or not public.has_workspace_role(exam.workspace_id,array['owner','clinician'])
    or (exam.created_by<>(select auth.uid()) and not public.has_workspace_role(exam.workspace_id,array['owner'])) then raise exception 'Examination unavailable or access denied.'; end if;
  select * into reserved from public.recordings where id=recording_id;
  if reserved.id is not null then
    if reserved.exam_id<>target_exam or reserved.workspace_id<>exam.workspace_id or reserved.created_by<>(select auth.uid())
      or reserved.sha256 is distinct from audio_sha256 or reserved.byte_size is distinct from audio_bytes
      or reserved.site<>recording_site or reserved.mode<>recording_mode or reserved.duration<>duration_seconds or reserved.mime_type<>audio_mime_type then raise exception 'This upload identifier belongs to different content.'; end if;
    return to_jsonb(reserved);
  end if;
  if exam.status='Signed' or not exam.recording_authorized then raise exception 'Recording requires an authorized, unsigned examination.'; end if;
  if audio_sha256 is null or audio_sha256 !~ '^[a-f0-9]{64}$' or audio_bytes is null or audio_bytes not between 1 and 20971520 then raise exception 'Audio content hash and valid file size are required.'; end if;
  if audio_mime_type is null or audio_mime_type not in ('audio/webm','audio/mp4') then raise exception 'Unsupported audio format.'; end if;
  if recording_mode='Heart' and not(recording_site=any(array['Aortic','Pulmonic','Erb’s point','Tricuspid','Mitral'])) then raise exception 'Choose a valid heart examination site.'; end if;
  if recording_mode='Lungs' and not(recording_site=any(array['Right upper anterior','Left upper anterior','Right lower anterior','Left lower anterior','Right upper posterior','Left upper posterior','Right lower posterior','Left lower posterior'])) then raise exception 'Choose a valid lung examination site.'; end if;
  path:=exam.workspace_id::text || '/' || exam.id::text || '/' || recording_id::text || case when audio_mime_type='audio/mp4' then '.m4a' else '.webm' end;
  insert into public.recordings(id,workspace_id,exam_id,site,mode,duration,mime_type,source,storage_path,upload_status,created_by,sha256,byte_size)
    values(recording_id,exam.workspace_id,exam.id,recording_site,recording_mode,duration_seconds,audio_mime_type,'Browser microphone',path,'pending',(select auth.uid()),audio_sha256,audio_bytes) returning * into reserved;
  return to_jsonb(reserved);
end;
$$;

create function public.complete_recording_upload(recording_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare reserved public.recordings; exam public.examinations; object_metadata jsonb;
begin
  select * into reserved from public.recordings where id=recording_id;
  if reserved.id is null then raise exception 'Upload reservation not found.'; end if;
  select * into exam from public.examinations where id=reserved.exam_id for update;
  select * into reserved from public.recordings where id=recording_id for update;
  if reserved.created_by<>(select auth.uid()) or not public.has_workspace_role(reserved.workspace_id,array['owner','clinician']) then raise exception 'Upload access denied.'; end if;
  if reserved.upload_status='ready' then return to_jsonb(reserved); end if;
  if exam.status='Signed' or not exam.recording_authorized then raise exception 'This examination no longer accepts recordings.'; end if;
  select metadata into object_metadata from storage.objects where bucket_id='recordings' and name=reserved.storage_path and owner_id=(select auth.uid())::text;
  if object_metadata is null or (object_metadata->>'size')::bigint is distinct from reserved.byte_size then raise exception 'The complete audio file is not present in private storage. Retry the upload.'; end if;
  if split_part(object_metadata->>'mimetype',';',1) is distinct from reserved.mime_type then raise exception 'Stored audio format does not match the recording.'; end if;
  update public.recordings set upload_status='ready' where id=recording_id returning * into reserved;
  return to_jsonb(reserved);
end;
$$;

create function public.cancel_recording_upload(recording_id uuid) returns text language plpgsql security definer set search_path='' as $$
declare reserved public.recordings;
begin
  select * into reserved from public.recordings where id=recording_id;
  if reserved.id is null then return null; end if;
  perform 1 from public.examinations where id=reserved.exam_id for update;
  select * into reserved from public.recordings where id=recording_id for update;
  if not public.has_workspace_role(reserved.workspace_id,array['owner','clinician']) or not(reserved.created_by=(select auth.uid()) or public.has_workspace_role(reserved.workspace_id,array['owner'])) then raise exception 'Upload access denied.'; end if;
  if reserved.upload_status<>'pending' then raise exception 'Completed recordings are preserved and cannot be discarded.'; end if;
  delete from public.recordings where id=recording_id;
  update public.workspace_refresh set version=version+1,changed_at=now() where workspace_id=reserved.workspace_id;
  insert into public.workspace_activity(workspace_id,actor,action,category) select reserved.workspace_id,display_name,'Incomplete recording discarded','Examination' from public.workspace_members where workspace_id=reserved.workspace_id and user_id=(select auth.uid());
  return reserved.storage_path;
end;
$$;
revoke all on function public.reserve_recording_upload(uuid,uuid,text,text,integer,text,text,bigint), public.complete_recording_upload(uuid), public.cancel_recording_upload(uuid) from public,anon;
grant execute on function public.reserve_recording_upload(uuid,uuid,text,text,integer,text,text,bigint), public.complete_recording_upload(uuid), public.cancel_recording_upload(uuid) to authenticated;

create or replace function public.protect_exam() returns trigger language plpgsql set search_path='' as $$
begin
  if old.status='Signed' then raise exception 'A signed examination cannot be edited.'; end if;
  if row(new.id,new.workspace_id,new.patient_id,new.created_by,new.created_at) is distinct from row(old.id,old.workspace_id,old.patient_id,old.created_by,old.created_at) then raise exception 'Examination identity and provenance cannot be changed.'; end if;
  if not new.recording_authorized and exists(select 1 from public.recordings where exam_id=old.id) then raise exception 'Recording authorization cannot be removed from an examination containing audio. Document a later consent change in a follow-up record.'; end if;
  if new.status='Signed' then
    if trim(new.notes)='' then raise exception 'Add a clinical assessment before signing.'; end if;
    if exists(select 1 from public.recordings where exam_id=old.id and upload_status='pending') then raise exception 'Finish or discard incomplete audio uploads before signing.'; end if;
    new.signed_at:=now(); new.signed_by:=(select auth.uid());
  else new.signed_at:=null; new.signed_by:=null; end if;
  new.revision:=old.revision+1;
  return new;
end;
$$;

-- Workspace approval is an operator action. No client role can call this function.
create function public.review_workspace(target_workspace uuid,decision text,review_note text) returns void language plpgsql security definer set search_path='' as $$
begin
  if decision not in ('active','suspended','rejected') or length(trim(review_note))<5 then raise exception 'Provide a review decision and a meaningful note.'; end if;
  if not exists(select 1 from public.workspaces where id=target_workspace) then raise exception 'Workspace not found.'; end if;
  if decision='active' and not exists(select 1 from public.workspace_members m join auth.users u on u.id=m.user_id where m.workspace_id=target_workspace and m.role='owner' and m.status='active' and u.email_confirmed_at is not null) then raise exception 'An active owner with a verified email is required.'; end if;
  update public.workspaces set status=decision where id=target_workspace;
  insert into public.workspace_activity(workspace_id,actor,action,category) values(target_workspace,'Platform operator','Workspace ' || decision || ': ' || trim(review_note),'Settings');
end;
$$;
revoke all on function public.review_workspace(uuid,text,text) from public,anon,authenticated;

create function public.application_health() returns jsonb language sql stable security definer set search_path='' as $$ select jsonb_build_object('schema_version',3); $$;
revoke all on function public.application_health() from public;
grant execute on function public.application_health() to anon,authenticated;

create function public.set_insert_timestamp() returns trigger language plpgsql set search_path='' as $$ begin new.created_at:=now(); return new; end; $$;
do $$ declare table_name text; begin
  foreach table_name in array array['patients','examinations','recordings','departments','devices','referrals','support_tickets'] loop
    execute format('create trigger server_created_at before insert on public.%I for each row execute function public.set_insert_timestamp()',table_name);
  end loop;
end; $$;
create or replace function public.keep_workspace_identity() returns trigger language plpgsql set search_path='' as $$ begin
  if new.id<>old.id or new.workspace_id<>old.workspace_id or (to_jsonb(new)->'created_at') is distinct from (to_jsonb(old)->'created_at') then raise exception 'Resource identity, workspace and creation time cannot be changed.'; end if;
  return new;
end; $$;

create function public.stamp_policy() returns trigger language plpgsql set search_path='' as $$ begin new.updated_at:=now(); return new; end; $$;
create trigger policy_timestamp before update on public.workspace_policies for each row execute function public.stamp_policy();

-- Clinical access also requires an active organization; expose only aggregate counts to administrators.
create index recordings_workspace_status on public.recordings(workspace_id,upload_status);
create index membership_user_status on public.workspace_members(user_id,status,workspace_id);
create index device_workspace on public.devices(workspace_id);
create index department_workspace on public.departments(workspace_id);

create or replace function public.organization_activity_summary(target_workspace uuid, period_start timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_workspace_role(target_workspace,array['owner','admin']) then raise exception 'Administrator access is required.'; end if;
  if period_start < now() - interval '366 days' or period_start > now() then raise exception 'Choose a reporting period within the previous year.'; end if;
  return jsonb_build_object(
    'exams_total',(select count(*) from public.examinations where workspace_id=target_workspace and created_at >= period_start),
    'signed_total',(select count(*) from public.examinations where workspace_id=target_workspace and created_at >= period_start and status='Signed'),
    'draft_total',(select count(*) from public.examinations where workspace_id=target_workspace and created_at >= period_start and status<>'Signed'),
    'heart_total',(select count(*) from public.examinations where workspace_id=target_workspace and created_at >= period_start and mode='Heart'),
    'lungs_total',(select count(*) from public.examinations where workspace_id=target_workspace and created_at >= period_start and mode='Lungs'),
    'combined_total',(select count(*) from public.examinations where workspace_id=target_workspace and created_at >= period_start and mode='Heart & lungs'),
    'recordings_total',(select count(*) from public.recordings where workspace_id=target_workspace and created_at >= period_start and upload_status='ready'),
    'daily',(select coalesce(jsonb_agg(day_row order by day_row.day),'[]'::jsonb) from (select date_trunc('day',created_at)::date as day,count(*) as count from public.examinations where workspace_id=target_workspace and created_at >= period_start group by 1) day_row)
  );
end;
$$;
revoke all on function public.organization_activity_summary(uuid,timestamptz) from public,anon;
grant execute on function public.organization_activity_summary(uuid,timestamptz) to authenticated;




-- 202611290004_invitation_email.sql

create table public.invitation_email_attempts (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.invitations(id),
  workspace_id uuid not null references public.workspaces(id),
  requested_by uuid not null references auth.users(id),
  status text not null default 'queued' check(status in ('queued','accepted','failed')),
  provider_reference text not null default '',
  created_at timestamptz not null default now()
);
alter table public.invitation_email_attempts enable row level security;
revoke all on public.invitation_email_attempts from public,anon,authenticated;
grant select on public.invitation_email_attempts to authenticated;
create policy email_attempt_read on public.invitation_email_attempts for select to authenticated using(public.has_workspace_role(workspace_id,array['owner','admin']));
create index email_attempt_workspace on public.invitation_email_attempts(workspace_id,created_at);

create function public.claim_invitation_email(invitation_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare invitation public.invitations; attempt uuid; latest public.invitation_email_attempts;
begin
  select * into invitation from public.invitations where id=invitation_id for update;
  if invitation.id is null or not public.has_workspace_role(invitation.workspace_id,array['owner','admin']) then raise exception 'Invitation access denied.'; end if;
  if invitation.status<>'pending' or invitation.expires_at<=now() then raise exception 'This invitation is no longer active.'; end if;
  perform pg_advisory_xact_lock(hashtext(invitation.workspace_id::text || ':mail'));
  select * into latest from public.invitation_email_attempts where invitation_email_attempts.invitation_id=invitation.id order by created_at desc limit 1;
  if latest.created_at>now()-interval '60 seconds' then
    if latest.status='queued' then return latest.id; end if;
    raise exception 'Wait before resending this invitation.';
  end if;
  if (select count(*) from public.invitation_email_attempts where workspace_id=invitation.workspace_id and created_at>now()-interval '1 hour')>=30 then raise exception 'Workspace email rate limit reached.'; end if;
  insert into public.invitation_email_attempts(invitation_id,workspace_id,requested_by) values(invitation.id,invitation.workspace_id,(select auth.uid())) returning id into attempt;
  return attempt;
end;
$$;
create function public.finish_invitation_email(attempt_id uuid,accepted boolean,provider_reference text) returns void language plpgsql security definer set search_path='' as $$
declare attempt public.invitation_email_attempts;
begin
  select * into attempt from public.invitation_email_attempts where id=attempt_id for update;
  if attempt.id is null then raise exception 'Email attempt not found.'; end if;
  if attempt.status<>'queued' then return; end if;
  update public.invitation_email_attempts set status=case when accepted then 'accepted' else 'failed' end,provider_reference=left(finish_invitation_email.provider_reference,200) where id=attempt_id;
  insert into public.workspace_activity(workspace_id,actor,action,category) values(attempt.workspace_id,'Invitation mailer',case when accepted then 'Invitation email accepted for sending' else 'Invitation email submission unconfirmed' end,'Team');
end;
$$;
revoke all on function public.claim_invitation_email(uuid),public.finish_invitation_email(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.claim_invitation_email(uuid) to authenticated;
grant execute on function public.finish_invitation_email(uuid,boolean,text) to service_role;

-- Only owners may grant another administrator access.
create or replace function public.create_invitation(invitation_id uuid, target_workspace uuid, recipient_email text, assigned_role text, assigned_department text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare normalized_email text := lower(trim(recipient_email));
begin
  if not public.has_workspace_role(target_workspace, array['owner', 'admin']) then raise exception 'Organization administrator access is required.'; end if;
  if assigned_role='admin' and not public.has_workspace_role(target_workspace,array['owner']) then raise exception 'Only an owner can invite another administrator.'; end if;
  if normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Enter a valid email address.'; end if;
  perform pg_advisory_xact_lock(hashtext(target_workspace::text || normalized_email));
  if exists (select 1 from public.workspace_members where workspace_id = target_workspace and lower(email) = normalized_email) then raise exception 'This person is already a member.'; end if;
  update public.invitations set status = 'revoked' where workspace_id = target_workspace and lower(email) = normalized_email and status = 'pending' and expires_at <= now();
  insert into public.invitations(id, workspace_id, email, role, department)
    values (invitation_id, target_workspace, normalized_email, assigned_role, trim(assigned_department));
  return invitation_id;
end;
$$;


create or replace function public.application_health() returns jsonb language sql stable security definer set search_path='' as $$ select jsonb_build_object('schema_version',4); $$;



-- 202612010005_organization_signup.sql

-- At most one workspace can be provisioned from an account's sign-up details.
-- Additional workspaces still use the explicit create_workspace workflow.
alter table public.workspaces add column signup_owner_id uuid unique references auth.users(id);

create function public.complete_organization_signup()
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  account auth.users;
  workspace_id uuid;
  workspace_name text;
  workspace_kind text;
begin
  select * into account from auth.users where id = (select auth.uid());
  if account.id is null or account.email_confirmed_at is null then
    raise exception 'Sign in with a verified email before registering an organization.';
  end if;
  if account.raw_user_meta_data->>'signup_flow' is distinct from 'organization' then
    return null;
  end if;

  perform pg_advisory_xact_lock(hashtext('organization-signup:' || account.id::text));
  select id into workspace_id from public.workspaces where signup_owner_id = account.id;
  if workspace_id is not null then return workspace_id; end if;

  workspace_name := trim(account.raw_user_meta_data->>'signup_workspace_name');
  workspace_kind := account.raw_user_meta_data->>'signup_workspace_kind';
  if workspace_name is null or char_length(workspace_name) not between 2 and 120 then
    raise exception 'Enter an organization name between 2 and 120 characters.';
  end if;
  if workspace_kind is null or workspace_kind not in ('hospital', 'independent') then
    raise exception 'Choose a hospital/clinic or independent practice.';
  end if;

  -- Metadata is untrusted: owner identity always comes from auth.uid(), and
  -- access always starts pending. Metadata cannot select another tenant/role.
  insert into public.workspaces(name, kind, created_by, signup_owner_id, status)
    values (workspace_name, workspace_kind, account.id, account.id, 'pending')
    returning id into workspace_id;
  insert into public.workspace_members(workspace_id, user_id, display_name, email, role)
    values (workspace_id, account.id,
      coalesce(nullif(trim(account.raw_user_meta_data->>'display_name'), ''), account.email),
      account.email, 'owner');
  return workspace_id;
end;
$$;

revoke all on function public.complete_organization_signup() from public, anon;
grant execute on function public.complete_organization_signup() to authenticated;

create or replace function public.application_health() returns jsonb language sql stable security definer set search_path='' as $$ select jsonb_build_object('schema_version',5); $$;



-- 202612080006_organization_owner_clinical_access.sql

-- Organization accounts manage people; they do not practise.
-- The owner of a hospital/clinic workspace is the organization's own account. It keeps
-- every administrative permission, but it no longer satisfies clinical checks: patients,
-- examinations, recordings, audio files and referrals. Clinicians the organization
-- invites keep clinical access. The owner of an independent practice is the clinician,
-- so that owner keeps clinical access.
--
-- Clinical checks are the role lists that include 'clinician' but not 'admin'
-- (for example array['owner','clinician']). Lists that include 'admin', such as
-- support tickets (array['owner','admin','clinician']), stay open to the owner.
-- Owner-only overrides inside clinical rules are always combined with a clinical
-- check, so they are denied with it.
create or replace function public.has_workspace_role(target_workspace uuid, allowed_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.workspace_members m join public.workspaces w on w.id = m.workspace_id
    where m.workspace_id = target_workspace and m.user_id = (select auth.uid()) and m.role = any(allowed_roles)
    and m.status = 'active' and w.status = 'active'
    and not (
      m.role = 'owner' and w.kind = 'hospital'
      and 'clinician' = any(allowed_roles) and not ('admin' = any(allowed_roles))
    ));
$$;

create or replace function public.application_health() returns jsonb language sql stable security definer set search_path='' as $$ select jsonb_build_object('schema_version',6); $$;



-- 202612080007_my_pending_invitations.sql

-- Invited people see their own pending invitations as soon as they sign in, without
-- needing the invitation link. Only invitations addressed to the caller's verified
-- email are returned, and only the details needed to accept: never other recipients,
-- and the invitee still cannot read the invitations table itself.
create function public.my_pending_invitations()
returns table(id uuid, workspace_name text, role text, department text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, w.name, i.role, i.department, i.expires_at
  from public.invitations i
  join public.workspaces w on w.id = i.workspace_id
  join auth.users u on u.id = (select auth.uid())
  where u.email_confirmed_at is not null
    and lower(i.email) = lower(u.email)
    and i.status = 'pending' and i.expires_at > now()
    and w.status = 'active'
    and not exists (
      select 1 from public.workspace_members m
      where m.workspace_id = i.workspace_id and m.user_id = u.id
    )
  order by i.created_at desc;
$$;
revoke all on function public.my_pending_invitations() from public, anon;
grant execute on function public.my_pending_invitations() to authenticated;

create or replace function public.application_health() returns jsonb language sql stable security definer set search_path='' as $$ select jsonb_build_object('schema_version',7); $$;



-- 202612160008_clinical_record_integrity.sql

-- 1. Follow-up and amendment records.
-- A signed examination is never edited. A later encounter is a follow-up; a correction
-- is an amendment. Both are new examinations that point back to the original, so the
-- history stays traceable. Only one amendment of a record can be open at a time.
alter table public.examinations add column related_exam_id uuid;
alter table public.examinations add column relation text check (relation in ('Follow-up', 'Amendment'));
alter table public.examinations add column relation_reason text not null default '' check (length(relation_reason) <= 1000);
alter table public.examinations add constraint examinations_relation_pair check ((related_exam_id is null) = (relation is null));
alter table public.examinations add constraint examinations_amendment_reason check (relation is distinct from 'Amendment' or length(trim(relation_reason)) >= 5);
alter table public.examinations add constraint examinations_not_self_related check (related_exam_id is distinct from id);
alter table public.examinations add constraint examinations_related_fk foreign key (workspace_id, related_exam_id) references public.examinations(workspace_id, id);
create unique index examinations_one_open_amendment on public.examinations(related_exam_id) where relation = 'Amendment' and status <> 'Signed';
create index examinations_related on public.examinations(related_exam_id);

create function public.check_exam_relation() returns trigger language plpgsql set search_path = '' as $$
declare original public.examinations;
begin
  if new.related_exam_id is null then return new; end if;
  select * into original from public.examinations where id = new.related_exam_id and workspace_id = new.workspace_id;
  if original.id is null then raise exception 'The original examination is unavailable.'; end if;
  if original.patient_id <> new.patient_id then raise exception 'A follow-up or amendment must be for the same patient.'; end if;
  if new.relation = 'Amendment' and original.status <> 'Signed' then raise exception 'Only a signed examination can be amended. Edit the draft instead.'; end if;
  return new;
end;
$$;
create trigger check_exam_relation before insert on public.examinations for each row execute function public.check_exam_relation();

create or replace function public.protect_exam() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status = 'Signed' then raise exception 'A signed examination cannot be edited. Start an amendment instead.'; end if;
  if row(new.id, new.workspace_id, new.patient_id, new.created_by, new.created_at, new.related_exam_id, new.relation, new.relation_reason)
     is distinct from row(old.id, old.workspace_id, old.patient_id, old.created_by, old.created_at, old.related_exam_id, old.relation, old.relation_reason)
  then raise exception 'Examination identity and provenance cannot be changed.'; end if;
  if not new.recording_authorized and exists(select 1 from public.recordings where exam_id = old.id) then raise exception 'Recording authorization cannot be removed from an examination containing audio. Document a later consent change in a follow-up record.'; end if;
  if new.status = 'Signed' then
    if trim(new.notes) = '' then raise exception 'Add a clinical assessment before signing.'; end if;
    if exists(select 1 from public.recordings where exam_id = old.id and upload_status = 'pending') then raise exception 'Finish or discard incomplete audio uploads before signing.'; end if;
    new.signed_at := now(); new.signed_by := (select auth.uid());
  else new.signed_at := null; new.signed_by := null; end if;
  new.revision := old.revision + 1;
  return new;
end;
$$;

-- 2. Recording quality, replacement and source device.
-- Quality is a usability check of the audio, separate from clinical findings. Today it
-- is recorded by the clinician; automated checks need validated criteria first, so the
-- only method allowed is clinician review. Unassessed stays explicit.
alter table public.recordings drop constraint recordings_quality_check;
alter table public.recordings add constraint recordings_quality_check check (quality in ('Unassessed', 'Usable', 'Not usable'));
alter table public.recordings add column quality_issues text[] not null default '{}'
  check (quality_issues <@ array['Background noise', 'Interruption', 'Clipping', 'Too little usable audio', 'Other']::text[]);
alter table public.recordings add column quality_note text not null default '' check (length(quality_note) <= 500);
alter table public.recordings add column quality_method text check (quality_method in ('Clinician review'));
alter table public.recordings add column quality_assessed_by uuid references auth.users(id);
alter table public.recordings add column quality_assessed_at timestamptz;
alter table public.recordings add constraint recordings_quality_provenance check (
  (quality = 'Unassessed') = (quality_method is null)
  and (quality = 'Unassessed') = (quality_assessed_by is null)
  and (quality = 'Unassessed') = (quality_assessed_at is null)
  and (quality <> 'Not usable' or cardinality(quality_issues) > 0)
  and (quality <> 'Usable' or cardinality(quality_issues) = 0)
);

-- A replacement is a new recording of the same site. The original is preserved and
-- marked as superseded once the replacement is safely stored.
alter table public.recordings add column replaces_recording_id uuid references public.recordings(id);
alter table public.recordings add column superseded_by uuid references public.recordings(id);
create unique index recordings_one_replacement on public.recordings(replaces_recording_id) where replaces_recording_id is not null;

-- The registered stethoscope used for the capture, when the clinician records it.
-- Audio still arrives through the browser input; this does not mean the device is paired.
alter table public.devices add constraint devices_workspace_id_key unique (workspace_id, id);
alter table public.recordings add column device_id uuid;
alter table public.recordings add constraint recordings_device_fk foreign key (workspace_id, device_id) references public.devices(workspace_id, id);

drop function public.reserve_recording_upload(uuid, uuid, text, text, integer, text, text, bigint);
create function public.reserve_recording_upload(
  recording_id uuid, target_exam uuid, recording_site text, recording_mode text, duration_seconds integer,
  audio_mime_type text, audio_sha256 text, audio_bytes bigint,
  replaces_recording uuid default null, source_device uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare exam public.examinations; reserved public.recordings; original public.recordings; path text;
begin
  select * into exam from public.examinations where id = target_exam for update;
  if exam.id is null or not public.has_workspace_role(exam.workspace_id, array['owner', 'clinician'])
    or (exam.created_by <> (select auth.uid()) and not public.has_workspace_role(exam.workspace_id, array['owner'])) then raise exception 'Examination unavailable or access denied.'; end if;
  select * into reserved from public.recordings where id = recording_id;
  if reserved.id is not null then
    if reserved.exam_id <> target_exam or reserved.workspace_id <> exam.workspace_id or reserved.created_by <> (select auth.uid())
      or reserved.sha256 is distinct from audio_sha256 or reserved.byte_size is distinct from audio_bytes
      or reserved.site <> recording_site or reserved.mode <> recording_mode or reserved.duration <> duration_seconds or reserved.mime_type <> audio_mime_type
      or reserved.replaces_recording_id is distinct from replaces_recording or reserved.device_id is distinct from source_device
    then raise exception 'This upload identifier belongs to different content.'; end if;
    return to_jsonb(reserved);
  end if;
  if exam.status = 'Signed' or not exam.recording_authorized then raise exception 'Recording requires an authorized, unsigned examination.'; end if;
  if audio_sha256 is null or audio_sha256 !~ '^[a-f0-9]{64}$' or audio_bytes is null or audio_bytes not between 1 and 20971520 then raise exception 'Audio content hash and valid file size are required.'; end if;
  if audio_mime_type is null or audio_mime_type not in ('audio/webm', 'audio/mp4') then raise exception 'Unsupported audio format.'; end if;
  if recording_mode = 'Heart' and not(recording_site = any(array['Aortic', 'Pulmonic', 'Erb’s point', 'Tricuspid', 'Mitral'])) then raise exception 'Choose a valid heart examination site.'; end if;
  if recording_mode = 'Lungs' and not(recording_site = any(array['Right upper anterior', 'Left upper anterior', 'Right lower anterior', 'Left lower anterior', 'Right upper posterior', 'Left upper posterior', 'Right lower posterior', 'Left lower posterior'])) then raise exception 'Choose a valid lung examination site.'; end if;
  if replaces_recording is not null then
    select * into original from public.recordings where id = replaces_recording for update;
    if original.id is null or original.exam_id <> exam.id or original.upload_status <> 'ready' then raise exception 'The recording to replace is unavailable.'; end if;
    if original.superseded_by is not null then raise exception 'This recording has already been replaced.'; end if;
    if original.mode <> recording_mode or original.site <> recording_site then raise exception 'A replacement must be recorded at the same examination site.'; end if;
    if exists(select 1 from public.recordings where replaces_recording_id = replaces_recording) then raise exception 'A replacement for this recording is already being saved.'; end if;
  end if;
  if source_device is not null and not exists(select 1 from public.devices where id = source_device and workspace_id = exam.workspace_id and status <> 'Retired') then
    raise exception 'Choose an active device registered to this organization.';
  end if;
  path := exam.workspace_id::text || '/' || exam.id::text || '/' || recording_id::text || case when audio_mime_type = 'audio/mp4' then '.m4a' else '.webm' end;
  insert into public.recordings(id, workspace_id, exam_id, site, mode, duration, mime_type, source, storage_path, upload_status, created_by, sha256, byte_size, replaces_recording_id, device_id)
    values(recording_id, exam.workspace_id, exam.id, recording_site, recording_mode, duration_seconds, audio_mime_type, 'Browser microphone', path, 'pending', (select auth.uid()), audio_sha256, audio_bytes, replaces_recording, source_device)
    returning * into reserved;
  return to_jsonb(reserved);
end;
$$;

create or replace function public.complete_recording_upload(recording_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare reserved public.recordings; exam public.examinations; object_metadata jsonb;
begin
  select * into reserved from public.recordings where id = recording_id;
  if reserved.id is null then raise exception 'Upload reservation not found.'; end if;
  select * into exam from public.examinations where id = reserved.exam_id for update;
  select * into reserved from public.recordings where id = recording_id for update;
  if reserved.created_by <> (select auth.uid()) or not public.has_workspace_role(reserved.workspace_id, array['owner', 'clinician']) then raise exception 'Upload access denied.'; end if;
  if reserved.upload_status = 'ready' then return to_jsonb(reserved); end if;
  if exam.status = 'Signed' or not exam.recording_authorized then raise exception 'This examination no longer accepts recordings.'; end if;
  select metadata into object_metadata from storage.objects where bucket_id = 'recordings' and name = reserved.storage_path and owner_id = (select auth.uid())::text;
  if object_metadata is null or (object_metadata->>'size')::bigint is distinct from reserved.byte_size then raise exception 'The complete audio file is not present in private storage. Retry the upload.'; end if;
  if split_part(object_metadata->>'mimetype', ';', 1) is distinct from reserved.mime_type then raise exception 'Stored audio format does not match the recording.'; end if;
  update public.recordings set upload_status = 'ready' where id = recording_id returning * into reserved;
  if reserved.replaces_recording_id is not null then
    update public.recordings set superseded_by = reserved.id where id = reserved.replaces_recording_id and superseded_by is null;
    insert into public.workspace_activity(workspace_id, actor, action, category)
      select reserved.workspace_id, display_name, 'Recording replaced at ' || reserved.site, 'Examination'
      from public.workspace_members where workspace_id = reserved.workspace_id and user_id = (select auth.uid());
  end if;
  return to_jsonb(reserved);
end;
$$;

create function public.assess_recording_quality(recording_id uuid, assessment text, issues text[], note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare clip public.recordings; exam public.examinations;
begin
  select * into clip from public.recordings where id = recording_id;
  if clip.id is null then raise exception 'Recording unavailable.'; end if;
  select * into exam from public.examinations where id = clip.exam_id for update;
  if not public.has_workspace_role(clip.workspace_id, array['owner', 'clinician'])
    or (exam.created_by <> (select auth.uid()) and not public.has_workspace_role(exam.workspace_id, array['owner'])) then raise exception 'Recording unavailable or access denied.'; end if;
  if exam.status = 'Signed' then raise exception 'Quality cannot be changed after the examination is signed.'; end if;
  if clip.upload_status <> 'ready' then raise exception 'Finish saving the recording before assessing it.'; end if;
  if assessment not in ('Unassessed', 'Usable', 'Not usable') then raise exception 'Choose a quality assessment.'; end if;
  if assessment = 'Not usable' and coalesce(cardinality(issues), 0) = 0 then raise exception 'Choose at least one problem with the recording.'; end if;
  update public.recordings set
    quality = assessment,
    quality_issues = case when assessment = 'Not usable' then coalesce(issues, '{}') else '{}' end,
    quality_note = case when assessment = 'Unassessed' then '' else left(trim(coalesce(note, '')), 500) end,
    quality_method = case when assessment = 'Unassessed' then null else 'Clinician review' end,
    quality_assessed_by = case when assessment = 'Unassessed' then null else (select auth.uid()) end,
    quality_assessed_at = case when assessment = 'Unassessed' then null else now() end
  where id = recording_id returning * into clip;
  update public.workspace_refresh set version = version + 1, changed_at = now() where workspace_id = clip.workspace_id;
  return to_jsonb(clip);
end;
$$;

revoke all on function public.reserve_recording_upload(uuid, uuid, text, text, integer, text, text, bigint, uuid, uuid), public.assess_recording_quality(uuid, text, text[], text) from public, anon;
grant execute on function public.reserve_recording_upload(uuid, uuid, text, text, integer, text, text, bigint, uuid, uuid), public.assess_recording_quality(uuid, text, text[], text) to authenticated;

-- 3. Heads of department.
-- A head of department sees their department's people, devices and activity counts.
-- The role grants no access to patient records, notes or audio.
alter table public.workspace_members add column department_head boolean not null default false;
alter table public.workspace_members add constraint department_head_needs_department check (not department_head or department <> '');

create or replace function public.update_workspace_member(member_id uuid, assigned_role text, assigned_department text, member_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare target public.workspace_members;
begin
  select * into target from public.workspace_members where id = member_id for update;
  if target.id is null or not public.has_workspace_role(target.workspace_id, array['owner', 'admin']) then raise exception 'Administrator access is required.'; end if;
  if target.role = 'owner' or assigned_role = 'owner' or target.user_id = (select auth.uid()) then raise exception 'Ownership and self-access changes require separate review.'; end if;
  if (target.role = 'admin' or assigned_role = 'admin') and not public.has_workspace_role(target.workspace_id, array['owner']) then raise exception 'Only an owner can change administrator access.'; end if;
  -- Leading a department follows the department: moving someone ends that responsibility.
  update public.workspace_members set role = assigned_role, department = trim(assigned_department), status = member_status,
    department_head = department_head and trim(assigned_department) = target.department and member_status = 'active'
  where id = member_id;
end;
$$;

create function public.set_department_head(member_id uuid, is_head boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare target public.workspace_members;
begin
  select * into target from public.workspace_members where id = member_id for update;
  if target.id is null or not public.has_workspace_role(target.workspace_id, array['owner', 'admin']) then raise exception 'Administrator access is required.'; end if;
  if target.role = 'owner' then raise exception 'The organization account cannot lead a department.'; end if;
  if is_head and (target.department = '' or target.status <> 'active') then raise exception 'Assign an active member to a department first.'; end if;
  update public.workspace_members set department_head = is_head where id = member_id;
  insert into public.workspace_activity(workspace_id, actor, action, category)
    select target.workspace_id, display_name,
      case when is_head then target.display_name || ' made head of ' || target.department else target.display_name || ' no longer heads ' || target.department end, 'Team'
    from public.workspace_members where workspace_id = target.workspace_id and user_id = (select auth.uid());
end;
$$;

create function public.department_overview(target_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare head public.workspace_members; since timestamptz := now() - interval '30 days';
begin
  select m.* into head from public.workspace_members m join public.workspaces w on w.id = m.workspace_id
    where m.workspace_id = target_workspace and m.user_id = (select auth.uid()) and m.status = 'active'
      and m.department_head and w.status = 'active';
  if head.id is null then raise exception 'Department oversight is available to heads of department only.'; end if;
  return jsonb_build_object(
    'department', head.department,
    'members', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'display_name', m.display_name, 'email', m.email, 'role', m.role, 'status', m.status, 'department_head', m.department_head) order by m.display_name), '[]'::jsonb)
      from public.workspace_members m where m.workspace_id = target_workspace and m.department = head.department),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'serial_number', d.serial_number, 'model', d.model, 'status', d.status) order by d.name), '[]'::jsonb)
      from public.devices d where d.workspace_id = target_workspace and d.department = head.department),
    'exams_30d', (select count(*) from public.examinations e join public.workspace_members m on m.workspace_id = e.workspace_id and m.user_id = e.created_by
      where e.workspace_id = target_workspace and m.department = head.department and e.created_at >= since),
    'signed_30d', (select count(*) from public.examinations e join public.workspace_members m on m.workspace_id = e.workspace_id and m.user_id = e.created_by
      where e.workspace_id = target_workspace and m.department = head.department and e.created_at >= since and e.status = 'Signed'),
    'awaiting_signature', (select count(*) from public.examinations e join public.workspace_members m on m.workspace_id = e.workspace_id and m.user_id = e.created_by
      where e.workspace_id = target_workspace and m.department = head.department and e.status <> 'Signed'),
    'recordings_30d', (select count(*) from public.recordings r join public.workspace_members m on m.workspace_id = r.workspace_id and m.user_id = r.created_by
      where r.workspace_id = target_workspace and m.department = head.department and r.created_at >= since and r.upload_status = 'ready'),
    'by_clinician', (select coalesce(jsonb_agg(row_to_json(c) order by c.display_name), '[]'::jsonb) from (
      select m.id as member_id, m.display_name, count(e.id) filter (where e.created_at >= since) as exams_30d, count(e.id) filter (where e.status <> 'Signed') as awaiting_signature
      from public.workspace_members m left join public.examinations e on e.workspace_id = m.workspace_id and e.created_by = m.user_id
      where m.workspace_id = target_workspace and m.department = head.department and m.role in ('clinician', 'owner')
      group by m.id, m.display_name) c)
  );
end;
$$;
revoke all on function public.set_department_head(uuid, boolean), public.department_overview(uuid) from public, anon;
grant execute on function public.set_department_head(uuid, boolean), public.department_overview(uuid) to authenticated;

create or replace function public.application_health() returns jsonb language sql stable security definer set search_path = '' as $$ select jsonb_build_object('schema_version', 8); $$;



-- 202612160009_platform_management.sql

-- Platform management: the team that operates the service.
-- Platform staff are separate from organization members. They review organizations,
-- handle escalated support, watch reliability and record incidents and releases.
-- No platform role grants access to patients, examinations, notes or audio.
-- Every platform action is written to the platform audit log.

create table public.platform_staff (
  user_id uuid primary key references auth.users(id),
  display_name text not null check (char_length(trim(display_name)) between 2 and 150),
  email text not null,
  roles text[] not null check (cardinality(roles) > 0 and roles <@ array['platform_admin', 'reviewer', 'support', 'infrastructure', 'analysis_governance']::text[]),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now()
);

create table public.platform_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id),
  actor_name text not null,
  action text not null,
  target_type text not null,
  target_id uuid,
  detail text not null default '',
  created_at timestamptz not null default now()
);
create index platform_audit_created on public.platform_audit(created_at desc);

alter table public.workspaces drop constraint workspaces_status_check;
alter table public.workspaces add constraint workspaces_status_check check (status in ('pending', 'information_requested', 'active', 'suspended', 'rejected'));
-- The latest message from the platform team to the organization. Members can read it.
alter table public.workspaces add column review_message text not null default '' check (length(review_message) <= 2000);

create table public.workspace_reviews (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  decision text not null check (decision in ('active', 'information_requested', 'suspended', 'rejected', 'response')),
  message text not null default '' check (length(message) <= 2000),
  internal_note text not null default '' check (length(internal_note) <= 2000),
  actor_id uuid references auth.users(id),
  actor_name text not null,
  actor_side text not null check (actor_side in ('Platform', 'Organization')),
  created_at timestamptz not null default now()
);
create index workspace_reviews_workspace on public.workspace_reviews(workspace_id, created_at desc);

alter table public.support_tickets add column escalation_status text not null default 'Not escalated'
  check (escalation_status in ('Not escalated', 'Escalated', 'Investigating', 'Resolved'));
alter table public.support_tickets add column responsible_team text not null default 'Organization'
  check (responsible_team in ('Organization', 'Platform support', 'Infrastructure', 'Clinical analysis'));
alter table public.support_tickets add column escalated_at timestamptz;
create index support_tickets_escalation on public.support_tickets(escalation_status, escalated_at desc);

-- Organizations may only change a ticket's own status and resolution. Escalation
-- fields change through the escalation functions.
revoke insert, update on public.support_tickets from authenticated;
grant insert (id, workspace_id, created_by, subject, category, priority, description, status, resolution, created_at, updated_at) on public.support_tickets to authenticated;
grant update (status, resolution, updated_at) on public.support_tickets to authenticated;

create table public.support_ticket_events (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id),
  workspace_id uuid not null references public.workspaces(id),
  kind text not null check (kind in ('Escalated', 'Update', 'Resolved')),
  escalation_status text not null,
  responsible_team text not null,
  note text not null check (length(trim(note)) between 1 and 3000),
  actor_name text not null,
  actor_side text not null check (actor_side in ('Platform', 'Organization')),
  created_at timestamptz not null default now()
);
create index support_ticket_events_ticket on public.support_ticket_events(ticket_id, created_at);

create table public.platform_incidents (
  id uuid primary key,
  title text not null check (char_length(trim(title)) between 3 and 150),
  severity text not null check (severity in ('Minor', 'Major', 'Critical')),
  status text not null check (status in ('Investigating', 'Identified', 'Monitoring', 'Resolved')),
  affected text not null default '' check (length(affected) <= 500),
  public_message text not null check (char_length(trim(public_message)) between 5 and 1000),
  started_at timestamptz not null default now(),
  resolved_at timestamptz,
  created_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  check ((status = 'Resolved') = (resolved_at is not null))
);
create table public.platform_incident_updates (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.platform_incidents(id),
  status text not null,
  note text not null,
  actor_name text not null,
  created_at timestamptz not null default now()
);

create table public.platform_releases (
  id uuid primary key,
  version text not null check (char_length(trim(version)) between 1 and 40),
  summary text not null check (char_length(trim(summary)) between 5 and 2000),
  rollback_plan text not null check (char_length(trim(rollback_plan)) between 5 and 2000),
  status text not null check (status in ('Planned', 'Approved', 'Released', 'Rolled back')),
  created_by uuid references auth.users(id),
  created_by_name text not null,
  approved_by uuid references auth.users(id),
  approved_by_name text,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (version)
);
create table public.platform_release_events (
  id uuid primary key default gen_random_uuid(),
  release_id uuid not null references public.platform_releases(id),
  status text not null,
  note text not null default '',
  actor_name text not null,
  created_at timestamptz not null default now()
);

alter table public.platform_staff enable row level security;
alter table public.platform_audit enable row level security;
alter table public.workspace_reviews enable row level security;
alter table public.support_ticket_events enable row level security;
alter table public.platform_incidents enable row level security;
alter table public.platform_incident_updates enable row level security;
alter table public.platform_releases enable row level security;
alter table public.platform_release_events enable row level security;
revoke all on public.platform_staff, public.platform_audit, public.workspace_reviews, public.support_ticket_events,
  public.platform_incidents, public.platform_incident_updates, public.platform_releases, public.platform_release_events from public, anon, authenticated;

-- Organizations read the history of tickets they can already see. Platform staff use
-- the functions below; no client writes these tables directly.
grant select on public.support_ticket_events to authenticated;
create policy ticket_event_read on public.support_ticket_events for select to authenticated
  using (exists (select 1 from public.support_tickets t where t.id = ticket_id));

create function public.has_platform_role(allowed_roles text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.platform_staff s where s.user_id = (select auth.uid()) and s.status = 'active'
    and (s.roles && allowed_roles or 'platform_admin' = any(s.roles)));
$$;

create function public.platform_actor() returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select display_name from public.platform_staff where user_id = (select auth.uid())), 'Platform team');
$$;

create function public.platform_log(action text, target_type text, target_id uuid, detail text) returns void
language sql security definer set search_path = '' as $$
  insert into public.platform_audit(actor_id, actor_name, action, target_type, target_id, detail)
  values ((select auth.uid()), public.platform_actor(), action, target_type, target_id, left(coalesce(detail, ''), 2000));
$$;

create function public.require_platform_role(allowed_roles text[]) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_platform_role(allowed_roles) then raise exception 'Platform team access is required.'; end if;
end;
$$;

create function public.my_platform_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when s.user_id is null then null else jsonb_build_object('display_name', s.display_name, 'email', s.email, 'roles', to_jsonb(s.roles)) end
  from (select 1) one left join public.platform_staff s on s.user_id = (select auth.uid()) and s.status = 'active';
$$;

-- Organization directory -------------------------------------------------------

create function public.platform_workspaces()
returns table(id uuid, name text, kind text, status text, created_at timestamptz, owner_name text, owner_email text,
  owner_verified boolean, active_members bigint, clinicians bigint, administrators bigint, review_message text,
  last_review_at timestamptz, open_escalations bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_platform_role(array['reviewer', 'support', 'infrastructure', 'analysis_governance']);
  return query
  select w.id, w.name, w.kind, w.status, w.created_at, o.display_name, o.email, (u.email_confirmed_at is not null),
    (select count(*) from public.workspace_members m where m.workspace_id = w.id and m.status = 'active'),
    (select count(*) from public.workspace_members m where m.workspace_id = w.id and m.status = 'active' and m.role = 'clinician'),
    (select count(*) from public.workspace_members m where m.workspace_id = w.id and m.status = 'active' and m.role = 'admin'),
    w.review_message,
    (select max(r.created_at) from public.workspace_reviews r where r.workspace_id = w.id),
    (select count(*) from public.support_tickets t where t.workspace_id = w.id and t.escalation_status in ('Escalated', 'Investigating'))
  from public.workspaces w
  left join lateral (select m.display_name, m.email, m.user_id from public.workspace_members m where m.workspace_id = w.id and m.role = 'owner' order by m.id limit 1) o on true
  left join auth.users u on u.id = o.user_id
  order by w.created_at desc;
end;
$$;

create function public.platform_workspace_detail(target_workspace uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  perform public.require_platform_role(array['reviewer', 'support', 'infrastructure', 'analysis_governance']);
  select jsonb_build_object(
    'reviews', (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]'::jsonb) from public.workspace_reviews r where r.workspace_id = target_workspace),
    'departments', (select count(*) from public.departments d where d.workspace_id = target_workspace),
    'devices', (select count(*) from public.devices d where d.workspace_id = target_workspace and d.status <> 'Retired'),
    'pending_invitations', (select count(*) from public.invitations i where i.workspace_id = target_workspace and i.status = 'pending' and i.expires_at > now()),
    'exams_30d', (select count(*) from public.examinations e where e.workspace_id = target_workspace and e.created_at >= now() - interval '30 days'),
    'recordings_30d', (select count(*) from public.recordings r where r.workspace_id = target_workspace and r.created_at >= now() - interval '30 days' and r.upload_status = 'ready'),
    'tickets', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'subject', t.subject, 'category', t.category, 'status', t.status, 'escalation_status', t.escalation_status, 'created_at', t.created_at) order by t.created_at desc), '[]'::jsonb)
      from public.support_tickets t where t.workspace_id = target_workspace and t.escalation_status <> 'Not escalated')
  ) into result;
  -- Record who looked at an organization, once per person per half hour.
  if not exists(select 1 from public.platform_audit a where a.actor_id = (select auth.uid()) and a.target_id = target_workspace
    and a.action = 'Viewed organization' and a.created_at > now() - interval '30 minutes') then
    perform public.platform_log('Viewed organization', 'workspace', target_workspace, '');
  end if;
  return result;
end;
$$;

create function public.platform_review_workspace(target_workspace uuid, decision text, message text, internal_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare target public.workspaces;
begin
  perform public.require_platform_role(array['reviewer']);
  select * into target from public.workspaces where id = target_workspace for update;
  if target.id is null then raise exception 'Organization not found.'; end if;
  if decision not in ('active', 'information_requested', 'suspended', 'rejected') then raise exception 'Choose a review decision.'; end if;
  if decision = target.status then raise exception 'The organization already has this status.'; end if;
  if decision in ('information_requested', 'suspended', 'rejected') and length(trim(coalesce(message, ''))) < 5 then raise exception 'Explain the decision to the organization.'; end if;
  if decision = 'active' and not exists(select 1 from public.workspace_members m join auth.users u on u.id = m.user_id
    where m.workspace_id = target_workspace and m.role = 'owner' and m.status = 'active' and u.email_confirmed_at is not null)
  then raise exception 'An active owner with a verified email is required.'; end if;
  update public.workspaces set status = decision, review_message = left(trim(coalesce(message, '')), 2000) where id = target_workspace;
  insert into public.workspace_reviews(workspace_id, decision, message, internal_note, actor_id, actor_name, actor_side)
    values (target_workspace, decision, left(trim(coalesce(message, '')), 2000), left(trim(coalesce(internal_note, '')), 2000), (select auth.uid()), public.platform_actor(), 'Platform');
  insert into public.workspace_activity(workspace_id, actor, action, category)
    values (target_workspace, 'Platform team', case decision when 'active' then 'Organization activated' when 'information_requested' then 'More information requested' when 'suspended' then 'Organization access suspended' else 'Registration declined' end, 'Settings');
  perform public.platform_log('Review: ' || decision, 'workspace', target_workspace, target.name);
end;
$$;

-- The organization answers a request for information; the registration returns to review.
create function public.respond_to_information_request(target_workspace uuid, response text) returns void
language plpgsql security definer set search_path = '' as $$
declare target public.workspaces; responder public.workspace_members;
begin
  select * into target from public.workspaces where id = target_workspace for update;
  select * into responder from public.workspace_members where workspace_id = target_workspace and user_id = (select auth.uid()) and status = 'active' and role in ('owner', 'admin');
  if target.id is null or responder.id is null then raise exception 'Organization administrator access is required.'; end if;
  if target.status <> 'information_requested' then raise exception 'No information has been requested.'; end if;
  if length(trim(coalesce(response, ''))) < 5 then raise exception 'Add the information the platform team asked for.'; end if;
  update public.workspaces set status = 'pending' where id = target_workspace;
  insert into public.workspace_reviews(workspace_id, decision, message, actor_id, actor_name, actor_side)
    values (target_workspace, 'response', left(trim(response), 2000), (select auth.uid()), responder.display_name, 'Organization');
  insert into public.workspace_activity(workspace_id, actor, action, category) values (target_workspace, responder.display_name, 'Information sent to the platform team', 'Settings');
end;
$$;

-- Support escalation --------------------------------------------------------------

create function public.escalate_support_ticket(ticket uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare target public.support_tickets; actor text;
begin
  select * into target from public.support_tickets where id = ticket for update;
  if target.id is null or not public.has_workspace_role(target.workspace_id, array['owner', 'admin']) then raise exception 'Organization administrator access is required.'; end if;
  if target.status = 'Resolved' then raise exception 'Reopen the ticket before escalating it.'; end if;
  if target.escalation_status in ('Escalated', 'Investigating') then raise exception 'This ticket is already with the platform team.'; end if;
  if length(trim(coalesce(reason, ''))) < 5 then raise exception 'Explain why the platform team is needed.'; end if;
  select display_name into actor from public.workspace_members where workspace_id = target.workspace_id and user_id = (select auth.uid());
  update public.support_tickets set escalation_status = 'Escalated', responsible_team = 'Platform support', escalated_at = now(), updated_at = now() where id = ticket;
  insert into public.support_ticket_events(ticket_id, workspace_id, kind, escalation_status, responsible_team, note, actor_name, actor_side)
    values (ticket, target.workspace_id, 'Escalated', 'Escalated', 'Platform support', trim(reason), actor, 'Organization');
end;
$$;

create function public.platform_support_queue()
returns table(id uuid, workspace_id uuid, workspace_name text, subject text, category text, priority text, description text,
  status text, escalation_status text, responsible_team text, escalated_at timestamptz, created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_platform_role(array['support', 'infrastructure', 'analysis_governance']);
  return query
  select t.id, t.workspace_id, w.name, t.subject, t.category, t.priority, t.description, t.status, t.escalation_status,
    t.responsible_team, t.escalated_at, t.created_at, t.updated_at
  from public.support_tickets t join public.workspaces w on w.id = t.workspace_id
  where t.escalation_status <> 'Not escalated'
  order by (t.escalation_status = 'Resolved'), t.priority = 'Normal', t.escalated_at desc;
end;
$$;

create function public.platform_ticket_events(ticket uuid) returns setof public.support_ticket_events
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_platform_role(array['support', 'infrastructure', 'analysis_governance']);
  return query select * from public.support_ticket_events e where e.ticket_id = ticket order by e.created_at;
end;
$$;

create function public.platform_update_ticket(ticket uuid, new_status text, team text, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare target public.support_tickets;
begin
  perform public.require_platform_role(array['support', 'infrastructure', 'analysis_governance']);
  select * into target from public.support_tickets where id = ticket for update;
  if target.id is null or target.escalation_status = 'Not escalated' then raise exception 'Escalated ticket not found.'; end if;
  if new_status not in ('Escalated', 'Investigating', 'Resolved') then raise exception 'Choose an escalation status.'; end if;
  if team not in ('Platform support', 'Infrastructure', 'Clinical analysis', 'Organization') then raise exception 'Choose the responsible team.'; end if;
  if length(trim(coalesce(note, ''))) < 3 then raise exception 'Add a note for the organization.'; end if;
  update public.support_tickets set escalation_status = new_status, responsible_team = case when new_status = 'Resolved' then 'Organization' else team end, updated_at = now() where id = ticket;
  insert into public.support_ticket_events(ticket_id, workspace_id, kind, escalation_status, responsible_team, note, actor_name, actor_side)
    values (ticket, target.workspace_id, case when new_status = 'Resolved' then 'Resolved' else 'Update' end, new_status,
      case when new_status = 'Resolved' then 'Organization' else team end, trim(note), public.platform_actor(), 'Platform');
  perform public.platform_log('Ticket ' || lower(new_status), 'support_ticket', ticket, target.subject);
end;
$$;

-- Reliability ---------------------------------------------------------------------

create function public.platform_reliability() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_platform_role(array['support', 'infrastructure', 'reviewer', 'analysis_governance']);
  return jsonb_build_object(
    'organizations_active', (select count(*) from public.workspaces where status = 'active'),
    'organizations_awaiting_review', (select count(*) from public.workspaces where status = 'pending'),
    'organizations_information_requested', (select count(*) from public.workspaces where status = 'information_requested'),
    'clinicians_active', (select count(*) from public.workspace_members m join public.workspaces w on w.id = m.workspace_id where m.status = 'active' and w.status = 'active' and m.role = 'clinician'),
    'exams_7d', (select count(*) from public.examinations where created_at >= now() - interval '7 days'),
    'recordings_7d', (select count(*) from public.recordings where created_at >= now() - interval '7 days' and upload_status = 'ready'),
    'open_escalations', (select count(*) from public.support_tickets where escalation_status in ('Escalated', 'Investigating')),
    'active_incidents', (select count(*) from public.platform_incidents where status <> 'Resolved'),
    'stalled_uploads', (select coalesce(jsonb_agg(row_to_json(s) order by s.oldest), '[]'::jsonb) from (
      select w.id as workspace_id, w.name as workspace_name, count(*) as count, min(r.created_at) as oldest
      from public.recordings r join public.workspaces w on w.id = r.workspace_id
      where r.upload_status = 'pending' and r.created_at < now() - interval '30 minutes'
      group by w.id, w.name) s),
    'email_failures', (select coalesce(jsonb_agg(row_to_json(f) order by f.latest desc), '[]'::jsonb) from (
      select w.id as workspace_id, w.name as workspace_name, count(*) as count, max(a.created_at) as latest
      from public.invitation_email_attempts a join public.workspaces w on w.id = a.workspace_id
      where a.status = 'failed' and a.created_at >= now() - interval '7 days'
      group by w.id, w.name) f),
    'escalations_by_team', (select coalesce(jsonb_object_agg(responsible_team, total), '{}'::jsonb) from (
      select responsible_team, count(*) as total from public.support_tickets where escalation_status in ('Escalated', 'Investigating') group by responsible_team) e)
  );
end;
$$;

-- Incidents -------------------------------------------------------------------------

create function public.platform_save_incident(incident_id uuid, incident_title text, incident_severity text, incident_status text,
  affected_scope text, message text, update_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare existing public.platform_incidents;
begin
  perform public.require_platform_role(array['infrastructure', 'support']);
  if length(trim(coalesce(update_note, ''))) < 3 then raise exception 'Add an update note.'; end if;
  select * into existing from public.platform_incidents where id = incident_id for update;
  if existing.id is null then
    insert into public.platform_incidents(id, title, severity, status, affected, public_message, created_by, resolved_at)
      values (incident_id, trim(incident_title), incident_severity, incident_status, trim(coalesce(affected_scope, '')), trim(message), (select auth.uid()),
        case when incident_status = 'Resolved' then now() end);
  else
    if existing.status = 'Resolved' then raise exception 'This incident is closed.'; end if;
    update public.platform_incidents set title = trim(incident_title), severity = incident_severity, status = incident_status,
      affected = trim(coalesce(affected_scope, '')), public_message = trim(message), updated_at = now(),
      resolved_at = case when incident_status = 'Resolved' then now() end
    where id = incident_id;
  end if;
  insert into public.platform_incident_updates(incident_id, status, note, actor_name) values (incident_id, incident_status, trim(update_note), public.platform_actor());
  perform public.platform_log('Incident ' || lower(incident_status), 'incident', incident_id, trim(incident_title));
end;
$$;

create function public.platform_incidents() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_platform_role(array['reviewer', 'support', 'infrastructure', 'analysis_governance']);
  return (select coalesce(jsonb_agg(to_jsonb(i) || jsonb_build_object('updates',
    (select coalesce(jsonb_agg(to_jsonb(u) order by u.created_at desc), '[]'::jsonb) from public.platform_incident_updates u where u.incident_id = i.id))
    order by (i.status = 'Resolved'), i.started_at desc), '[]'::jsonb) from public.platform_incidents i);
end;
$$;

-- Clinicians and administrators see open incidents in plain language.
create function public.service_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'severity', severity, 'status', status, 'message', public_message, 'started_at', started_at) order by started_at desc), '[]'::jsonb)
  from public.platform_incidents where status <> 'Resolved';
$$;

-- Releases: planned, approved by a second person, released, or rolled back -------------

create function public.platform_save_release(release_id uuid, release_version text, release_summary text, release_rollback_plan text,
  release_status text, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare existing public.platform_releases;
begin
  perform public.require_platform_role(array['infrastructure']);
  if release_status not in ('Planned', 'Approved', 'Released', 'Rolled back') then raise exception 'Choose a release status.'; end if;
  select * into existing from public.platform_releases where id = release_id for update;
  if existing.id is null then
    if release_status <> 'Planned' then raise exception 'A new release starts as planned.'; end if;
    insert into public.platform_releases(id, version, summary, rollback_plan, status, created_by, created_by_name)
      values (release_id, trim(release_version), trim(release_summary), trim(release_rollback_plan), 'Planned', (select auth.uid()), public.platform_actor());
  else
    if existing.status = 'Rolled back' then raise exception 'This release was rolled back. Plan a new release.'; end if;
    if release_status = 'Approved' then
      if existing.status <> 'Planned' then raise exception 'Only a planned release can be approved.'; end if;
      if existing.created_by = (select auth.uid()) then raise exception 'A release must be approved by someone other than its author.'; end if;
    end if;
    if release_status = 'Released' and existing.status <> 'Approved' then raise exception 'Approve the release before releasing it.'; end if;
    if release_status = 'Rolled back' and existing.status <> 'Released' then raise exception 'Only a released version can be rolled back.'; end if;
    if release_status = 'Rolled back' and length(trim(coalesce(note, ''))) < 5 then raise exception 'Explain why the release was rolled back.'; end if;
    if release_status = 'Planned' and existing.status <> 'Planned' then raise exception 'An approved release cannot return to planning.'; end if;
    update public.platform_releases set
      summary = case when existing.status = 'Planned' then trim(release_summary) else summary end,
      rollback_plan = case when existing.status = 'Planned' then trim(release_rollback_plan) else rollback_plan end,
      status = release_status,
      approved_by = case when release_status = 'Approved' then (select auth.uid()) else approved_by end,
      approved_by_name = case when release_status = 'Approved' then public.platform_actor() else approved_by_name end,
      released_at = case when release_status = 'Released' then now() else released_at end,
      updated_at = now()
    where id = release_id;
  end if;
  insert into public.platform_release_events(release_id, status, note, actor_name) values (release_id, release_status, trim(coalesce(note, '')), public.platform_actor());
  perform public.platform_log('Release ' || lower(release_status), 'release', release_id, trim(release_version));
end;
$$;

create function public.platform_releases() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_platform_role(array['infrastructure', 'reviewer', 'support', 'analysis_governance']);
  return (select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('events',
    (select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at desc), '[]'::jsonb) from public.platform_release_events e where e.release_id = r.id))
    order by r.created_at desc), '[]'::jsonb) from public.platform_releases r);
end;
$$;

-- Platform team and audit -------------------------------------------------------------

create function public.platform_staff_list() returns setof public.platform_staff
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_platform_role(array['platform_admin']);
  return query select * from public.platform_staff order by status, display_name;
end;
$$;

create function public.platform_set_staff(staff_email text, staff_name text, staff_roles text[], staff_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare account auth.users;
begin
  perform public.require_platform_role(array['platform_admin']);
  select * into account from auth.users where lower(email) = lower(trim(staff_email));
  if account.id is null or account.email_confirmed_at is null then raise exception 'This person needs a verified account before joining the platform team.'; end if;
  if staff_status not in ('active', 'inactive') then raise exception 'Choose a status.'; end if;
  if account.id = (select auth.uid()) and (staff_status <> 'active' or not ('platform_admin' = any(staff_roles))) then
    raise exception 'You cannot remove your own platform administrator access.';
  end if;
  insert into public.platform_staff(user_id, display_name, email, roles, status)
    values (account.id, trim(staff_name), account.email, staff_roles, staff_status)
    on conflict (user_id) do update set display_name = excluded.display_name, roles = excluded.roles, status = excluded.status;
  perform public.platform_log('Platform team access: ' || staff_status || ' (' || array_to_string(staff_roles, ', ') || ')', 'staff', account.id, account.email);
end;
$$;

create function public.platform_audit_log(max_rows integer) returns setof public.platform_audit
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_platform_role(array['platform_admin']);
  return query select * from public.platform_audit order by created_at desc limit least(greatest(coalesce(max_rows, 200), 1), 1000);
end;
$$;

revoke all on function
  public.has_platform_role(text[]), public.platform_actor(), public.platform_log(text, text, uuid, text), public.require_platform_role(text[]),
  public.my_platform_access(), public.platform_workspaces(), public.platform_workspace_detail(uuid),
  public.platform_review_workspace(uuid, text, text, text), public.respond_to_information_request(uuid, text),
  public.escalate_support_ticket(uuid, text), public.platform_support_queue(), public.platform_ticket_events(uuid),
  public.platform_update_ticket(uuid, text, text, text), public.platform_reliability(),
  public.platform_save_incident(uuid, text, text, text, text, text, text), public.platform_incidents(), public.service_status(),
  public.platform_save_release(uuid, text, text, text, text, text), public.platform_releases(),
  public.platform_staff_list(), public.platform_set_staff(text, text, text[], text), public.platform_audit_log(integer)
from public, anon;
grant execute on function
  public.my_platform_access(), public.platform_workspaces(), public.platform_workspace_detail(uuid),
  public.platform_review_workspace(uuid, text, text, text), public.respond_to_information_request(uuid, text),
  public.escalate_support_ticket(uuid, text), public.platform_support_queue(), public.platform_ticket_events(uuid),
  public.platform_update_ticket(uuid, text, text, text), public.platform_reliability(),
  public.platform_save_incident(uuid, text, text, text, text, text, text), public.platform_incidents(), public.service_status(),
  public.platform_save_release(uuid, text, text, text, text, text), public.platform_releases(),
  public.platform_staff_list(), public.platform_set_staff(text, text, text[], text), public.platform_audit_log(integer)
to authenticated;

-- Refresh organization screens when the platform team changes a ticket or a review.
create trigger refresh_workspace after insert on public.support_ticket_events for each row execute function public.notify_workspace_refresh();

create or replace function public.application_health() returns jsonb language sql stable security definer set search_path = '' as $$ select jsonb_build_object('schema_version', 9); $$;



-- 202612170010_patient_access.sql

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
