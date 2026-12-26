# Backend status

Current state of the Supabase project used for local testing, as of 16 December 2026.

## Database

- All ten migrations are installed. `application_health()` reports schema version 10 through all three applications' public connections.
- All 23 application tables exist with row-level security enabled.
- Migrations 008 and 009 were applied on 16 December 2026 with `supabase/operators/upgrade-7-to-9.sql`, as one transaction.
- Migration 010 (patient access levels and requests) was applied on 16 December 2026 with `supabase/operators/upgrade-9-to-10.sql`, as one transaction. Both existing members kept access to all patients. The access-request table can only be reached through its checked functions, and anonymous clients cannot call them.
- No platform team member has been added yet. Add the first administrator with `supabase/operators/add-platform-admin.sql`.
- The `recordings` storage bucket is private. Workspace refresh notifications carry metadata only (workspace ID, version and time), never notes or audio.
- Browser clients cannot approve workspaces, forge invitation email status or directly insert completed recording metadata. Anonymous clients have no access to patient data; live checks of patients, examinations, recordings, memberships, invitations, support tickets and activity returned nothing.
- Hospital and clinic owner accounts have administrative access only, with no clinical access (migration 006). Independent practice owners keep clinical access.
- A signed-in account with no workspace sees the pending invitations sent to its verified email address and can join with one action (migration 007).
- No example patients, organizations or clinician accounts have been created.

Do not rerun `supabase/install.sql` on this database. Apply only new migrations from `supabase/migrations/`.

## Authentication

- Site URL: `http://localhost:3000`.
- Allowed redirects: `http://localhost:3000/**` and `http://localhost:3001/**`. Add `http://localhost:3002/**` for the platform app's password recovery.
- Minimum password length: 12 characters.
- Email confirmation is required.
- The server-only service-role key is set only in the organization app's ignored `.env.local` file, for invitation email tracking. It is never exposed to the browser.

## Still needed for production

- Custom SMTP for Supabase Auth emails (sign-up confirmation and password recovery).
- An invitation sender for the organization app: an SMTP account (`SMTP_*`, e.g. Gmail with an App password) or a Resend key with a verified `MAIL_FROM`, plus `SUPABASE_SERVICE_ROLE_KEY`. Copying the invitation link works without them.
- Hosting and HTTPS domains for all three apps; the localhost Site URL and redirects must then be replaced.
- A first platform administrator, added with `supabase/operators/add-platform-admin.sql` after migration 009.
- Stethoscope pairing, native offline sync and any automated diagnostic assistance, each of which needs its own integration.

See [the live test guide](LIVE_TEST_GUIDE.md) for the full setup and test procedure.
