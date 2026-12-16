begin;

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

commit;
