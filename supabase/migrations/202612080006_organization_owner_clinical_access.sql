begin;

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

commit;
