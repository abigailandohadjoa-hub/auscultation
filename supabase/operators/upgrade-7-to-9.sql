-- Upgrade an existing HeartBeat database from schema version 7 to 9
-- (migrations 008 clinical record integrity and 009 platform management).
-- Paste the whole file into the Supabase SQL editor and run it once.
-- It runs as one transaction: if anything fails, nothing is changed.
-- It refuses to run unless the database reports schema version 7.

begin;

do $$
begin
  if (select public.application_health()->>'schema_version') <> '7' then
    raise exception 'This upgrade is for schema version 7. This database reports %.',
      (select public.application_health()->>'schema_version');
  end if;
end $$;

-- ===== 202612160008_clinical_record_integrity.sql =====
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

-- ===== 202612160009_platform_management.sql =====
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

commit;

-- Afterwards this should return {"schema_version": 9}:
-- select public.application_health();
