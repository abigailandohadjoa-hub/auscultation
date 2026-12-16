begin;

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

commit;
