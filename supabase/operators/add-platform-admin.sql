-- Add the first platform administrator. Run in the Supabase SQL editor as the project owner.
-- Everyone after the first is added from the platform app (Platform team → Add person).
--
-- Step 1: the person signs up in the clinician app with their own account and verifies
-- their email. Then check the account exists. Run this SELECT separately.
select id, email, email_confirmed_at from auth.users where lower(email) = lower('REPLACE_WITH_EMAIL');

-- Step 2: replace the email and name, then run ONLY this statement.
-- insert into public.platform_staff(user_id, display_name, email, roles)
-- select id, 'REPLACE_WITH_FULL_NAME', email, array['platform_admin']
-- from auth.users where lower(email) = lower('REPLACE_WITH_EMAIL') and email_confirmed_at is not null;

-- Step 3: confirm. The person can now sign in to the platform app.
-- select user_id, display_name, email, roles, status from public.platform_staff;
--
-- Platform roles give no access to patients, examinations, notes or audio.
