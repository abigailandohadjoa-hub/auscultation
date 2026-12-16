-- Prefer the platform app (Organizations) for reviews: it records the decision, the message the
-- organization sees, and an entry in the platform audit log. This file remains for operators
-- working directly in the database.

-- Step 1: inspect registrations. Run this SELECT separately.
select w.id,w.name,w.kind,w.status,w.created_at,m.display_name as owner_name,m.email as owner_email
from public.workspaces w join public.workspace_members m on m.workspace_id=w.id and m.role='owner'
order by w.created_at desc;

-- Step 2: after verifying the organization/practice and owner, replace the UUID and review note.
-- Run ONLY the following statement for the specific registration being approved.
-- select public.review_workspace('REPLACE_WITH_WORKSPACE_UUID'::uuid,'active','Verified organization and owner for controlled live testing.');

-- To suspend or decline a registration, use the same function with 'suspended' or 'rejected'.
-- These operator functions cannot be executed with a browser publishable key or authenticated client role.
