begin;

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


commit;
