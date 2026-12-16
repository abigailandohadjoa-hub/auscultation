begin;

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

commit;
