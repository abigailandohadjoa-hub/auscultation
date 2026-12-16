begin;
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

commit;
