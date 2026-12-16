-- Read-only installation checks. Run as an operator in the Supabase SQL editor.
select public.application_health() as application;
select id,public,file_size_limit,allowed_mime_types from storage.buckets where id='recordings';
select tablename,rowsecurity from pg_tables where schemaname='public' and tablename in ('workspaces','workspace_members','patients','examinations','recordings','invitations','departments','devices','workspace_policies','referrals','support_tickets','workspace_activity','workspace_refresh','invitation_email_attempts','platform_staff','platform_audit','workspace_reviews','support_ticket_events','platform_incidents','platform_incident_updates','platform_releases','platform_release_events','patient_access_grants') order by tablename;
select exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='workspace_refresh') as refresh_realtime_enabled;
select has_function_privilege('authenticated','public.review_workspace(uuid,text,text)','EXECUTE') as clients_can_approve_workspaces,
       has_function_privilege('authenticated','public.finish_invitation_email(uuid,boolean,text)','EXECUTE') as clients_can_forge_email_status;
