# HeartBeat Listener live test

This guide covers the clinician and organization **web applications** using one Supabase project. Both applications start empty. They do not load example patients, invent diagnostic findings, or save clinical records in a local demonstration database. A missing configuration opens a setup screen.

## What you need

| Item                                                       | Where it is used                                        | Required for                                               |
| ---------------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------- |
| Supabase project URL                                       | Both apps, `NEXT_PUBLIC_SUPABASE_URL`                   | Accounts, database, private audio, refresh notifications   |
| Supabase publishable key, or legacy `anon` key             | Both apps, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`       | Browser access subject to database permissions             |
| Clinician application address                              | Both apps, `NEXT_PUBLIC_CLINICIAN_URL`                  | App navigation and clinician invitation links              |
| Organization application address                           | Both apps, `NEXT_PUBLIC_ORGANIZATION_URL`               | App navigation and administrator invitation links          |
| Email sender with a verified sending domain                | Supabase Auth SMTP settings                             | Sign-up confirmation and password recovery                 |
| Supabase service-role key                                  | Organization server only, `SUPABASE_SERVICE_ROLE_KEY`   | Recording the result of invitation email submissions       |
| SMTP account or Resend key with verified From address     | Organization server only, `SMTP_*` or `RESEND_API_KEY` + `MAIL_FROM` | The Send email invitation action                           |
| HTTPS hosting for both apps                                | Your hosting provider                                   | Testing on other computers or phones                       |
| Two or more separate test accounts with accessible inboxes | Supabase Auth                                           | Invitations, referrals, access changes and isolation tests |

The public key is intentionally available to the browser. The service-role key and Resend key must stay in server environment settings, never in `NEXT_PUBLIC_*` variables, screenshots or messages. Link copying can work without invitation email credentials. Authentication emails still need SMTP configuration. Supabase's built-in sender is restricted and unsuitable for general live-user testing; configure a custom sender. [Supabase SMTP documentation](https://supabase.com/docs/guides/auth/auth-smtp).

Supabase supplies the initial database, authentication, private audio storage and Realtime service. AWS credentials are not required for these web workflows. AWS SES can supply Auth SMTP if you choose it. The implemented invitation endpoint uses Resend's HTTP API; switching that endpoint to SES is a separate adapter change.

## 1. Create the Supabase project

Create a project in the intended test region. Keep its database password and project-management credentials private. This first connected test should use a test project, distinct from the eventual clinical production project.

Open the SQL editor and run **`supabase/install.sql` once**. This is the complete fresh-project installation, containing the nine ordered migrations. It creates tables, permission policies, private audio storage, clinical sign-off protections, upload finalization, refresh notifications, invitation email tracking, record amendments and recording quality, and the platform team's tables. It inserts no patient or demonstration records.

Do not also run the individual migration files after the installation bundle. For future deployments to an existing database, run only migrations that have not been applied. The installation bundle refuses to run when workspace tables already exist; it does not drop existing data.

Then run `supabase/operators/verify-installation.sql`. Expected results:

- `application.schema_version` is `7`.
- The `recordings` bucket exists and `public` is `false`.
- Every listed application table has row security enabled.
- `refresh_realtime_enabled` is `true`.
- `clients_can_approve_workspaces` and `clients_can_forge_email_status` are both `false`.

The installer adds only the metadata-only `workspace_refresh` table to the existing `supabase_realtime` publication. Its events contain a workspace ID, version and timestamp. They do not broadcast patient notes or audio. [Supabase publication setup](https://supabase.com/docs/guides/realtime/postgres-changes).

## 2. Configure authentication and email

Enable email/password authentication and email confirmation in Supabase Auth. Configure your custom SMTP host, port, username, password, verified sender address and sender name in the Supabase dashboard. Set an appropriate password policy; the registration form asks for at least 12 characters. Configure account protection and session settings for the intended pilot.

For local testing set the Site URL to `http://localhost:3000`. Add these redirect patterns for both apps:

```
http://localhost:3000/**
http://localhost:3001/**
```

For hosted testing, change the Site URL to the clinician HTTPS address and allow the two actual HTTPS application addresses, including their root query-string redirects. Replace local wildcard entries when moving to production and use the narrowest redirect allowlist compatible with your deployment. The app provides explicit confirmation and recovery destinations. [Supabase redirect configuration](https://supabase.com/docs/guides/auth/redirect-urls).

Sign-up confirmation and password reset use a 6-digit code sent by email, not a link, so they work on any device and in any browser. The branded templates live in `packages/shared/src/lib/email.ts`. Preview them with `npm run email:preview`, which writes HTML files to `email-preview/` (ignored by git). Apply them to Supabase, together with the code length and Resend as the sender:

```bash
SUPABASE_ACCESS_TOKEN=… SUPABASE_PROJECT_REF=… RESEND_API_KEY=… MAIL_FROM="HeartBeat Listener <no-reply@your-domain>" npm run email:configure
```

The values are read from the environment and never saved. Without `RESEND_API_KEY` and `MAIL_FROM`, only the templates and code length change, and Supabase keeps its built-in sender, which allows only a few emails an hour. `MAIL_FROM` must be on a domain verified in Resend.

For invitation emails, set `SUPABASE_SERVICE_ROLE_KEY` on the organization app's server plus one sender: either an SMTP account (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, for example the same Gmail account and App password used for Supabase Auth) or Resend (`RESEND_API_KEY` and a `MAIL_FROM` on a verified domain). SMTP is used when both are set. Invitations go out as branded emails showing the organization, role, department, patient access level and expiry. [Resend Send Email API](https://resend.com/docs/api-reference/emails/send-email).

## 3. Configure the three applications

Use Node.js 22 or 24 LTS and npm. From the project folder:

```bash
cp apps/clinician/.env.example apps/clinician/.env.local
cp apps/organization/.env.example apps/organization/.env.local
cp apps/platform/.env.example apps/platform/.env.local
npm ci
```

Edit each `.env.local` file. Put the **same** Supabase URL and publishable key in all three, and the same app addresses in all three. The platform app needs no private keys. Initially keep the localhost addresses from the examples. Set the three private email variables only in the organization app if testing invitation sending.

Then run:

```bash
npm run check:live
npm run check:live -- --remote
npm test
npm run typecheck
npm run build
npm run dev
```

`check:live` reports missing variable names without printing keys. The remote check confirms that each app can reach the expected Supabase schema. The tests use an isolated embedded PostgreSQL database, never your configured Supabase project. Their synthetic records are not imported into the apps.

Open `http://localhost:3000`, `http://localhost:3001` and `http://localhost:3002`. The same account can sign in to the clinician and organization apps; the platform app admits only platform team members. Each origin has its own browser session, so signing in once on each app is expected. The applications share accounts and organization data through Supabase, rather than sharing browser localStorage.

## 4. Register and approve the first workspace

In the organization app, choose **Register an organization**. Enter organization name, email, password (at least 12 characters), and organization type (hospital/clinic or independent practice). The credentials belong to the owner account; a personal name is not required during organization registration. Confirm the email, then sign in. The saved details automatically create one pending workspace, its owner membership and organization policy. Refreshing or opening another tab does not create duplicate workspaces, and registration does not approve access.

Invited clinicians and administrators create personal accounts through their invitation link and join the inviting organization. They are not asked to register a separate organization. The link is not required: an account with no workspace that signs in with an invited, verified email is shown its pending invitations (`my_pending_invitations`, migration 007) and joins with one action. The clinician app only sets up independent practices; hospitals and clinics register in the organization app, because organization accounts have no clinical access. Existing accounts without saved organization sign-up details can still use the workspace setup form. Additional workspaces use the separate workspace registration action.

Reviews are done in the platform app. Once, before the first review, add yourself as platform administrator: sign up in the clinician app with your own account, verify the email, then follow `supabase/operators/add-platform-admin.sql` in the Supabase SQL editor. Add the rest of the platform team from the platform app (**Platform team → Add person**), giving each person only the roles they need.

In the platform app, open **Organizations**. New registrations are listed under **Awaiting review**. Verify the owner and organization details outside the software, then open the organization and choose **Approve**, **Request information** or **Decline**. Approval is refused until the owner's email is verified. A request for information shows your message in the organization app, where an administrator answers it and the registration returns to review. An active organization can be suspended and later restored; its records are kept. Each decision, its message, any internal note and who made it appear in the organization's review history and the audit log.

`supabase/operators/review-workspace.sql` remains for operators working directly in the database. Do not place an operator key into any browser application.

The active app refreshes automatically after notification or within the 15-second foreground refresh interval. Focus the browser window or refresh the page if necessary. Sign into the organization application with the owner account to manage its team and policies. A hospital or clinic owner account is the organization's own account: it manages people and has no clinical access, and the clinician app shows it a message instead. Clinicians it invites use the clinician app. An independent clinician owns a separate practice workspace and can use both applications.

## 5. Run the connected workflow

1. In the organization app, create departments and register your actual test device in the inventory. Inventory enrollment is an administrative record; it does not pair the device.
2. Invite a second account as a clinician. Choose Send email when configured, or Copy link and open the link using the invited inbox account. The invitation has a seven-day expiry and is tied to that verified email address. An administrator invitation opens the organization app instead.
3. Sign into the clinician app. Create a patient record for the controlled test and verify the patient identity and recording authorization before capture.
4. Create a heart, lung or combined examination. Save authorization before starting a clip. Select the correct mode and examination site.
5. Open Browse → Audio input and use Check microphone to verify the actual browser input. For an external USB audio device, first confirm the operating system and browser have selected it. Grant microphone permission only to the intended HTTPS application or localhost.
6. If the organization registered stethoscopes, choose **Stethoscope used** before recording. This records which device it was; it does not pair it. Capture a short clip, stop and save, then listen back. A saved clip must have both private file storage and completed recording metadata.
7. Mark the clip **Usable**, or **Not usable** with at least one problem (background noise, interruption, clipping, too little usable audio, other). For a clip that is not usable, choose **Record again**: the new clip replaces it at the same site, and the earlier clip is kept under **Show replaced recordings**. There is no automated signal-quality or diagnostic service; quality is the clinician's check.
8. Add notes and save. Try opening the same draft in a second browser and saving an older version: it should reject the stale save rather than overwrite the latest assessment.
9. Mark the examination ready for review, confirm clinical review and sign. Signed records become immutable. Open the examination report and print if required. The report lists each clip's device and quality.
10. On the signed examination, choose **Amend record**, give the reason and correct the assessment, then sign the amendment. The original stays as it was and now shows that it was amended, with a link to the amendment; its report says so too. Choose **Start follow-up** for a later encounter with the same patient.
11. Refer the signed examination to the second clinician with sharing authorization. Sign in as that recipient, review the examination, add a response and complete the referral. The sender can revoke an open request, but cannot forge the recipient's response.
12. Patient access. Invite a third clinician in another department with **Their own patients**. Signed in as that clinician, the first clinician's patients are not listed. Under Browse → **Patient access**, enter one of those patient numbers: only initials and birth year are shown. Send a request with a reason. As the organization administrator, open **Access requests**, approve it for 8 hours, and confirm the clinician can now open the patient. Choose **End access now** and confirm the patient disappears again. Then send an emergency access request: it opens at once, and appears under **Emergency reviews** until the administrator chooses **Mark as reviewed**.
13. In the organization app, verify aggregate examination counts and the activity history. Open a clinician under **People & roles** and choose **Make head**. Signed in as that clinician, Browse now shows **My department**, with the department's staff, devices and examination counts and no patient details. An administrator account must not receive patient notes, recordings or referral clinical content.
14. Create a technical support ticket in the clinician app. Verify it appears in the organization queue, then document progress and a resolution. As an administrator, open another open ticket and choose **Escalate to platform team**. In the platform app it appears under **Escalated support**; post an update, then resolve it. Both updates appear in the ticket's history in the organization app.
15. In the platform app, open an incident under **Incidents**. Its message appears at the top of the clinician and organization apps until it is resolved. Support descriptions should contain technical context, without patient names, clinical notes or recordings.

Core interactions, SQL permissions and empty-configuration behavior have automated checks. Actual email delivery, Auth redirects, Realtime delivery and Storage API behavior must be verified against your new project with this procedure.

## 6. Failure and isolation tests

| Test                                                       | Expected result                                                                                     |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Open either app with missing configuration                 | Setup screen; no example patients or local-data fallback                                            |
| Sign into the clinician app with a hospital/clinic owner account | Organization-account message; no clinical records. Independent practice owners can use both apps |
| Register an independent practice                           | Separate workspace, initially awaiting approval                                                     |
| Use another account's invitation                           | Acceptance denied                                                                                   |
| Use expired, revoked or already accepted invitation        | Acceptance denied with a visible message                                                            |
| Invite an administrator using a non-owner admin            | Denied by the database                                                                              |
| Access a different organization's patient or file ID       | Denied by row/file permissions                                                                      |
| Open a patient outside your access level by its link       | Patient unavailable; the record, its examinations and audio are denied                              |
| Approve your own access request                            | Denied; requests are decided by an administrator or the patient's head of department                |
| Use access after it expires or is ended                    | The patient is no longer available                                                                  |
| Sign in as an organization administrator                   | Operational pages work; clinical data is inaccessible                                               |
| Deactivate a clinician in the organization app             | Further backend access denied immediately; visible data refreshes out of the active app             |
| Suspend a workspace using the operator function            | Clinical and management mutations denied until approved again                                       |
| Deny microphone permission                                 | Capture displays an error; no fabricated clip appears                                               |
| Disconnect audio input during capture                      | Capture stops; review any captured partial clip                                                     |
| Interrupt a file upload                                    | Incomplete entry appears in Saved uploads; signing is blocked                                        |
| Retry the same clip after a lost response                  | Same content identifier is reused; duplicate records are avoided                                    |
| Close the recording page before an unfinished upload       | No durable browser queue is promised; discard the incomplete entry and capture again                |
| Discard an incomplete upload                               | Pending metadata is removed; uploaded orphan cleanup is attempted                                   |
| Edit a signed examination or discard a completed recording | Denied                                                                                              |
| Change sharing or download policy                          | New referrals or download controls follow the saved policy                                          |
| Close or navigate away with unsaved notes                  | A confirmation is shown for refresh/link navigation; cancel keeps the notes                         |
| Send invitation email without provider configuration       | Explicit configuration error; invitation link remains usable                                        |
| Send or resend an invitation                               | Server verifies the user and role; provider acceptance is recorded, without claiming inbox delivery |
| Exceed invitation email rate limits                        | Sending is throttled                                                                                |
| Lose the Realtime connection                               | Foreground polling/focus refresh provides a fallback                                                |

Browser history navigation and sudden process/device shutdown still require careful handling of unsaved work. Save the examination before switching applications or workspaces. Native durable offline storage is a separate hardware-client requirement, not part of this web client.

## 7. Hosted test

Deploy the three apps as separate Next.js Node/serverless applications from this workspace. Install dependencies from the repository root. Build the selected workspace with `npm run build --workspace @heartbeat/clinician`, `@heartbeat/organization` or `@heartbeat/platform`. On a Node server use the corresponding `npm run start:clinician`, `start:organization` or `start:platform`. Keep the platform app on its own address, and consider restricting it to the platform team's network. The organization app requires a server runtime for its invitation API; it cannot be deployed as a static-only export.

Set all public variables at build time for **every** deployment. Set private email variables only for the organization server. Use the same Supabase project for the three apps in one environment, and a separate project for a different environment. Update the application URL variables and Supabase redirect allowlist before building. Rebuild/redeploy after public configuration changes.

Phones must use the hosted HTTPS address, not the development computer's `localhost`. Browser recording requires a supported secure context and microphone permission. No hosting has been set up yet.

## 8. Operations before a clinical production release

Patient access is set per clinician: all patients, their department, or their own patients, with time-limited requests and reviewed emergency access for anything else (see the README). Agree with the institution which level each role gets, who approves requests, and how often emergency access is reviewed. A patient's department is fixed when they are registered; moving a patient between departments, and assignment to named care teams, are not built yet.

Assign the platform team in the platform app: reviewers for registrations and suspended access, support for escalated tickets, infrastructure for incidents and releases. Use `supabase/operators/support-and-storage.sql` to inspect open tickets, incomplete uploads, unreferenced files and retention-review counts. Resolve storage files using Supabase's Storage API/dashboard, not direct SQL deletion. Retention targets and preservation holds are saved policy and operational review inputs; automated deletion is not implemented.

Set monitoring, an escalation contact, dependency-update responsibility, account/session policies, database backups and separate audio-object backups. Test restoration of both records and audio into a separate environment. Supabase database backups preserve object metadata, but do not back up the file objects themselves. [Supabase backup documentation](https://supabase.com/docs/guides/platform/backups).

The shipped security headers block framing and unnecessary device permissions, restrict connections to the configured backend, and avoid a third-party font request. The app currently uses Supabase browser sessions, not cross-domain single sign-on. Full deployment security, identity assurance, institutional requirements and clinical validation still need review for the actual environment. A successful local build is not a completed clinical release assessment.

## What is still needed from you

- Create the Supabase project, run the installation SQL, and provide its URL and publishable key, or enter them directly in the three environment files.
- Choose the three public application addresses and hosting environment.
- Configure an email sender/verified domain and Supabase SMTP. Enter private invitation-sending credentials only in the organization server environment.
- Provide separate inboxes/accounts for owner, clinician and administrator testing.
- Identify the first platform administrator, and who on the platform team reviews organizations, handles escalations and incidents, and approves releases.
- For hardware integration, provide its operating system/processor, screen/input specifications, connection protocol or SDK, audio format/sample rates, pairing/authentication protocol, device identity, storage/encryption and connectivity behavior.
- For automated clinical assistance, provide the clinically validated model/service, its intended use, approved inputs and output schema, quality thresholds, failure handling and version/validation evidence. A general-purpose service cannot substitute for a clinically validated one.

Run the controlled web test first. Hardware capture, native encrypted offline synchronization, cross-organization referrals, automated retention and validated diagnostic analysis remain explicit integration boundaries.
