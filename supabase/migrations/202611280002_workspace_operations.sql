begin;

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

commit;
