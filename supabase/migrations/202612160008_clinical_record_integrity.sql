begin;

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

commit;
