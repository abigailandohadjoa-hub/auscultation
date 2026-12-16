# HeartBeat Listener — heart and lung care

Web applications for a digital stethoscope that records heart and lung sounds. There are three apps on one Supabase backend:

- **Clinician app** (`apps/clinician/`): patients, heart and lung examinations, audio capture from the stethoscope or another microphone, a clinician's quality check for each recording, re-recording that keeps the earlier clip, signed reports, amendments and follow-ups to signed examinations, internal referrals, patient access requests (including emergency access), upload status, support and profile preferences. Heads of department also see a department overview with no patient details. It is designed first for the stethoscope's own small screen (up to 260px wide) and for phones, then for larger screens.
- **Organization app** (`apps/organization/`): team access, each clinician's patient access level, decisions on patient access requests and review of emergency access, heads of department, invitations (with optional email sending), departments, device inventory, policies labelled by how each is enforced, aggregate clinical activity, the access log, and support with escalation to the platform team. Organization pages never request clinical notes or audio.
- **Platform app** (`apps/platform/`): for the HeartBeat team. Organization review (approve, request information, decline, suspend), escalated support, reliability signals, incidents shown to users, releases with a second-person approval, platform team roles and an audit log of every platform action. Platform roles give no access to patients, examinations, notes or audio.
- **Shared package** (`packages/shared/`): the interface components, styles and the Supabase data layer used by all three apps.

## Getting started

Use Node.js 22 or 24 LTS. Copy each app's `.env.example` to `.env.local` and set the same Supabase project URL and publishable key in all three. If configuration is missing, the apps open a setup screen. There is no demonstration mode or example data.

```bash
npm ci
npm run check:live
npm run check:live -- --remote
npm test
npm run typecheck
npm run build
npm run dev
```

`npm run dev` starts all three apps: the clinician app at `http://localhost:3000`, the organization app at `http://localhost:3001` and the platform app at `http://localhost:3002`. Each address keeps its own sign-in session. Hosted recording requires HTTPS.

Each app can be installed from the browser: **Add to Home Screen** on iPhone and iPad (Safari), **Install app** on Android and desktop (Chrome, Edge). It then opens full screen with its own icon. Installing needs the hosted HTTPS address. Updates reach everyone when a new version is deployed; there is nothing to download. To change the icon, edit `packages/shared/assets/` and run `node scripts/generate-icons.mjs`.

**[The live test guide](docs/LIVE_TEST_GUIDE.md)** covers the accounts, email services and settings to configure, and the full cross-account test procedure. **[The backend status](docs/CONNECTION_STATUS.md)** records what has been installed on the current Supabase project.

## Database

For a fresh Supabase project, run **[supabase/install.sql](supabase/install.sql)** once in the SQL editor. It installs all ten migrations and inserts no patient or example data. Do not also apply the individual migrations to that installation. Existing projects are updated by applying only the unapplied files in `supabase/migrations/`.

Operator queries are in `supabase/operators/`. New workspaces wait for review by the platform team, and organization accounts cannot approve themselves. Add the first platform administrator with `supabase/operators/add-platform-admin.sql`; everyone after that is added from the platform app.

### Who can open a patient

Each clinician in an organization has a patient access level, chosen on their invitation and changeable on their page in the organization app: **all patients**, **their department** (patients registered in their department) or **their own patients**. A patient's department is the department of the clinician who registered them. Every clinician can always open patients they registered or examined.

For anyone else, a clinician finds the patient by exact patient number (seeing only initials and birth year) and sends a request with a reason. An administrator, or the head of the patient's department, approves it for 8 hours to 30 days, or declines it. In an emergency a clinician can open the record at once for 12 hours; it is flagged until an administrator or head reviews it. A referral shows its recipient only the referred examination. Every request, decision and emergency access is in the activity log. Organization accounts and administrators never open patient records. Independent practices have one clinician, so none of this applies there.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start all three apps for local development |
| `npm test` | Database permission tests, SQL bundle check and interface message tests |
| `npm run test:database` | Permission and workflow checks against an isolated, disposable PostgreSQL database |
| `npm run typecheck` / `npm run build` | TypeScript checks and production builds for all three apps |
| `npm run check:live` | Check local settings without printing keys; `--remote` also checks the backend schema |
| `npm run sql:bundle` / `npm run sql:check` | Regenerate or verify `supabase/install.sql` from the ordered migrations |
| `npm run account:create` | Create a confirmed test account and invite it to an active workspace. Needs the organization app's server key; the password is typed at a hidden prompt |

## Current scope

The web apps require a connection to save. A failed audio upload keeps a pending entry that can be retried while the clip is still in memory, or discarded. Recording quality is checked by the clinician; there is no automated quality or diagnostic analysis. Choosing the stethoscope used records which registered device it was; it does not pair the device. Native encrypted offline storage, stethoscope pairing, validated diagnostic or quality analysis, and referrals outside the organization need their own integrations. Retention settings record policy for review; they do not delete data automatically. The live test guide describes these limits and the operational steps still needed before a clinical release.

See [the shared design system](docs/DESIGN_SYSTEM.md) for the tokens, components and interaction rules used across the apps.
