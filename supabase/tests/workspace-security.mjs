import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
await db.exec(`
  create role anon;
  create role authenticated;
  create role service_role;
  create schema auth;
  create schema storage;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text, metadata jsonb);
  alter table storage.objects enable row level security;
  grant usage on schema public, auth, storage to anon, authenticated;
  grant select,insert,delete on storage.objects to authenticated;
`);
const migration = await readFile(
  new URL("../migrations/202611280001_initial_workspaces.sql", import.meta.url),
  "utf8",
);
await db.exec(migration);
await db.exec(
  await readFile(
    new URL(
      "../migrations/202611280002_workspace_operations.sql",
      import.meta.url,
    ),
    "utf8",
  ),
);
const owner = "a0000000-0000-4000-8000-000000000001";
const clinician = "a0000000-0000-4000-8000-000000000002";
const admin = "a0000000-0000-4000-8000-000000000003";
const outsider = "a0000000-0000-4000-8000-000000000004";
const invitee = "a0000000-0000-4000-8000-000000000005";
const w1 = "b0000000-0000-4000-8000-000000000001";
const w2 = "b0000000-0000-4000-8000-000000000002";
const p1 = "c0000000-0000-4000-8000-000000000001";
const p2 = "c0000000-0000-4000-8000-000000000002";
const exam = "d0000000-0000-4000-8000-000000000001";
let checks = 0;
async function user(id) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated");
}
async function scalar(sql) {
  return (await db.query(sql)).rows[0].value;
}
async function expectDenied(sql) {
  await assert.rejects(() => db.exec(sql));
  checks++;
}
await db.exec(`
 insert into auth.users(id,email,email_confirmed_at) values
 ('${owner}','owner@example.com',now()),('${clinician}','clinician@example.com',now()),('${admin}','admin@example.com',now()),('${outsider}','outsider@example.com',now()),('${invitee}','invitee@example.com',now());
 insert into public.workspaces(id,name,kind,status,created_by) values ('${w1}','Clinic A','independent','active','${owner}'),('${w2}','Clinic B','hospital','active','${outsider}');
 insert into public.workspace_members(workspace_id,user_id,display_name,email,role) values
 ('${w1}','${owner}','Owner','owner@example.com','owner'),('${w1}','${clinician}','Clinician','clinician@example.com','clinician'),('${w1}','${admin}','Admin','admin@example.com','admin'),('${w2}','${outsider}','Outsider','outsider@example.com','owner');
 insert into public.patients(id,workspace_id,full_name,date_of_birth,reference,sex) values
 ('${p1}','${w1}','Fictional Patient A','1990-01-01','A','Unspecified'),('${p2}','${w2}','Fictional Patient B','1990-01-01','B','Unspecified');
`);
await user(clinician);
assert.equal(
  await scalar("select count(*)::int as value from public.patients"),
  1,
);
checks++;
assert.equal(
  await scalar("select count(*)::int as value from public.workspaces"),
  1,
);
checks++;
await expectDenied(
  `insert into public.patients(workspace_id,full_name,date_of_birth,reference,sex) values('${w2}','Wrong tenant','1990-01-01','X','Unspecified')`,
);
await expectDenied(
  `insert into public.examinations(workspace_id,patient_id,mode,indication,created_by) values('${w1}','${p2}','Heart','Review','${clinician}')`,
);
await expectDenied(
  `select public.create_invitation(gen_random_uuid(),'${w1}','new@example.com','admin','Staff')`,
);
await db.exec(
  `insert into public.examinations(id,workspace_id,patient_id,mode,indication,created_by,recording_authorized) values('${exam}','${w1}','${p1}','Heart','Review','${clinician}',true)`,
);
checks++;
await expectDenied(
  `update public.examinations set workspace_id='${w2}' where id='${exam}'`,
);
await expectDenied(
  `update public.examinations set status='Signed',signed_at=now() where id='${exam}'`,
);
const clipId = "f1000000-0000-4000-8000-000000000001";
const clipPath = `${w1}/${exam}/${clipId}.webm`;
await db.exec(
  `insert into storage.objects(bucket_id,name,owner_id) values('recordings','${clipPath}','${clinician}')`,
);
checks++;
await expectDenied(
  `insert into storage.objects(bucket_id,name,owner_id) values('recordings','${w2}/${exam}/bad.webm','${clinician}')`,
);
await db.exec(
  `insert into public.recordings(id,workspace_id,exam_id,site,mode,duration,mime_type,source,storage_path) values('${clipId}','${w1}','${exam}','Aortic','Heart',5,'audio/webm','Browser microphone','${clipPath}')`,
);
checks++;
assert.equal(
  await scalar("select count(*)::int as value from storage.objects"),
  1,
);
checks++;
await db.exec(`delete from storage.objects where name='${clipPath}'`);
assert.equal(
  await scalar("select count(*)::int as value from storage.objects"),
  1,
);
checks++;
await expectDenied(
  `insert into public.recordings(workspace_id,exam_id,site,mode,duration,mime_type,source,storage_path) values('${w1}','${exam}','Lung site','Lungs',5,'audio/webm','Browser microphone','${w1}/${exam}/bad.webm')`,
);
await db.exec(
  `update public.examinations set status='Signed',signed_at=now(),notes='Fictional assessment for test' where id='${exam}'`,
);
checks++;
await expectDenied(
  `update public.examinations set notes='Modified' where id='${exam}'`,
);
await expectDenied(
  `insert into public.recordings(workspace_id,exam_id,site,mode,duration,mime_type,source,storage_path) values('${w1}','${exam}','Aortic','Heart',5,'audio/webm','Browser microphone','${w1}/${exam}/invalid.webm')`,
);
await user(admin);
assert.equal(
  await scalar("select count(*)::int as value from storage.objects"),
  0,
);
checks++;
assert.equal(
  await scalar("select count(*)::int as value from public.patients"),
  0,
);
checks++;
assert.equal(
  await scalar("select count(*)::int as value from public.examinations"),
  0,
);
checks++;
assert.equal(
  await scalar(`select count(*)::int as value from public.workspace_members`),
  3,
);
checks++;
const inviteId = "e0000000-0000-4000-8000-000000000001";
await db.exec(
  `select public.create_invitation('${inviteId}','${w1}','invitee@example.com','clinician','General medicine')`,
);
checks++;
await expectDenied(
  `update public.workspace_members set role='owner' where user_id='${admin}'`,
);
await user(outsider);
assert.equal(
  await scalar("select count(*)::int as value from storage.objects"),
  0,
);
checks++;
await expectDenied(`select public.accept_invitation('${inviteId}')`);
assert.equal(
  await scalar("select count(*)::int as value from public.invitations"),
  0,
);
checks++;
await user(invitee);
await db.exec(`select public.accept_invitation('${inviteId}')`);
checks++;
assert.equal(
  await scalar("select count(*)::int as value from public.patients"),
  1,
);
checks++;
await expectDenied(`select public.accept_invitation('${inviteId}')`);
await user(owner);
const pending = (
  await db.query(
    "select public.create_workspace('Pending practice','independent') as value",
  )
).rows[0].value;
await expectDenied(
  `update public.workspaces set status='active' where id='${pending}'`,
);
assert.equal(
  await scalar(
    `select public.has_workspace_role('${pending}', array['owner'])::text as value`,
  ),
  "false",
);
checks++;

await user(owner);
const department = "f0000000-0000-4000-8000-000000000001";
await db.exec(
  `insert into public.departments(id,workspace_id,name,description) values('${department}','${w1}','Respiratory','Test department')`,
);
checks++;
await expectDenied(
  `update public.departments set workspace_id='${w2}' where id='${department}'`,
);
await db.exec(
  `update public.departments set name='Respiratory care' where id='${department}'`,
);
checks++;
const targetMember = (
  await db.query(
    `select id from public.workspace_members where user_id='${clinician}' and workspace_id='${w1}'`,
  )
).rows[0].id;
await db.exec(
  `select public.update_workspace_member('${targetMember}','clinician','Respiratory care','inactive')`,
);
checks++;
await user(clinician);
assert.equal(
  await scalar("select count(*)::int as value from public.patients"),
  0,
);
checks++;
await expectDenied(
  `insert into public.support_tickets(workspace_id,created_by,subject,category,description) values('${w1}','${clinician}','Test support','Other','Demo details')`,
);
await user(owner);
await db.exec(
  `select public.update_workspace_member('${targetMember}','clinician','Respiratory care','active')`,
);
checks++;
await expectDenied(
  `select public.update_workspace_member('${targetMember}','owner','Respiratory care','active')`,
);
assert.ok(
  (await scalar(
    `select count(*)::int as value from public.workspace_activity`,
  )) > 0,
);
checks++;
await user(clinician);
await expectDenied(
  `insert into public.devices(workspace_id,name,serial_number,model) values('${w1}','Unauthorized','SERIAL-1','Test')`,
);
const ticket = "f0000000-0000-4000-8000-000000000002";
await db.exec(
  `insert into public.support_tickets(id,workspace_id,created_by,subject,category,description) values('${ticket}','${w1}','${clinician}','Test support','Other','Fictional technical details')`,
);
checks++;
await expectDenied(
  `update public.support_tickets set status='Resolved' where id='${ticket}'`,
);
await db.exec(
  `update public.support_tickets set status='Resolved',resolution='Test resolution' where id='${ticket}'`,
);
checks++;
await expectDenied(
  `update public.support_tickets set workspace_id='${w2}' where id='${ticket}'`,
);
const referral = "f0000000-0000-4000-8000-000000000003";
await db.exec(
  `insert into public.referrals(id,workspace_id,exam_id,created_by,recipient_id,reason,disclosure_authorized) values('${referral}','${w1}','${exam}','${clinician}','${owner}','Fictional review request',true)`,
);
checks++;
await expectDenied(
  `update public.referrals set status='Completed',response='Forged response' where id='${referral}'`,
);
await user(owner);
await expectDenied(
  `update public.referrals set status='Completed' where id='${referral}'`,
);
await db.exec(
  `update public.referrals set status='Completed',response='Fictional specialist response' where id='${referral}'`,
);
checks++;
await expectDenied(
  `update public.referrals set reason='Changed scope' where id='${referral}'`,
);
await user(admin);
const report = await scalar(
  `select public.organization_activity_summary('${w1}',now() - interval '30 days') as value`,
);
assert.equal(report.exams_total, 1);
checks++;
assert.equal(report.signed_total, 1);
checks++;
assert.deepEqual(
  Object.keys(report).sort(),
  [
    "combined_total",
    "daily",
    "draft_total",
    "exams_total",
    "heart_total",
    "lungs_total",
    "recordings_total",
    "signed_total",
  ].sort(),
);
checks++;
await expectDenied(
  `select public.organization_activity_summary('${w2}',now() - interval '30 days')`,
);
await expectDenied(
  `select public.organization_activity_summary('${w1}',now() - interval '400 days')`,
);
await user(clinician);
await expectDenied(
  `select public.organization_activity_summary('${w1}',now() - interval '30 days')`,
);
assert.equal(
  await scalar(
    `select signed_by::text as value from public.examinations where id='${exam}'`,
  ),
  clinician,
);
checks++;
await user(owner);
await db.exec(
  `update public.workspace_policies set allow_internal_referrals=false where workspace_id='${w1}'`,
);
await user(clinician);
await expectDenied(
  `insert into public.referrals(workspace_id,exam_id,created_by,recipient_id,reason,disclosure_authorized) values('${w1}','${exam}','${clinician}','${owner}','Blocked by policy',true)`,
);
await user(owner);
await db.exec(
  `insert into public.devices(workspace_id,name,serial_number,model,department) values('${w1}','Test device','TEST-RENAME','Prototype','Respiratory care')`,
);
await db.exec(
  `update public.departments set name='Respiratory services' where id='${department}'`,
);
assert.equal(
  await scalar(
    `select department as value from public.devices where serial_number='TEST-RENAME'`,
  ),
  "Respiratory services",
);
checks++;
assert.equal(
  await scalar(
    `select department as value from public.workspace_members where id='${targetMember}'`,
  ),
  "Respiratory services",
);
checks++;
await db.exec("reset role");
await db.exec(
  `update auth.users set raw_user_meta_data='{"display_name":"Updated clinician"}'::jsonb where id='${clinician}'`,
);
await user(clinician);
await db.exec("select public.sync_my_profile()");
assert.equal(
  await scalar(
    `select display_name as value from public.workspace_members where id='${targetMember}'`,
  ),
  "Updated clinician",
);
checks++;

await db.exec("reset role");
for (const migration of [
  "202611290003_live_workspace.sql",
  "202611290004_invitation_email.sql",
  "202612010005_organization_signup.sql",
  "202612080006_organization_owner_clinical_access.sql",
  "202612080007_my_pending_invitations.sql",
])
  await db.exec(
    await readFile(
      new URL(`../migrations/${migration}`, import.meta.url),
      "utf8",
    ),
  );
await user(clinician);
assert.equal(
  (await scalar("select public.application_health() as value")).schema_version,
  7,
);
checks++;
const liveExam = "d1000000-0000-4000-8000-000000000001";
const liveClip = "f1000000-0000-4000-8000-000000000002";
await db.exec(
  `insert into public.examinations(id,workspace_id,patient_id,mode,indication,created_by,recording_authorized) values('${liveExam}','${w1}','${p1}','Heart','Capture verification','${clinician}',true)`,
);
const reserveSql = `select public.reserve_recording_upload('${liveClip}','${liveExam}','Aortic','Heart',5,'audio/webm','${"a".repeat(64)}',20) as value`;
const reservation = await scalar(reserveSql);
assert.equal(reservation.upload_status, "pending");
checks++;
assert.equal((await scalar(reserveSql)).id, liveClip);
checks++;
await expectDenied(`select public.complete_recording_upload('${liveClip}')`);
await expectDenied(
  `update public.examinations set status='Signed',notes='Fictional review' where id='${liveExam}'`,
);
await expectDenied(reserveSql.replace("a".repeat(64), "b".repeat(64)));
await expectDenied(
  `insert into public.recordings(id,workspace_id,exam_id,site,mode,duration,mime_type,source,storage_path,created_by) values(gen_random_uuid(),'${w1}','${liveExam}','Aortic','Heart',5,'audio/webm','Browser microphone','bad','${clinician}')`,
);
await db.exec(
  `insert into storage.objects(bucket_id,name,owner_id,metadata) values('recordings','${reservation.storage_path}','${clinician}','{"size":20,"mimetype":"audio/webm"}'::jsonb)`,
);
await user(owner);
await expectDenied(`select public.complete_recording_upload('${liveClip}')`);
await user(clinician);
assert.equal(
  (
    await scalar(
      `select public.complete_recording_upload('${liveClip}') as value`,
    )
  ).upload_status,
  "ready",
);
checks++;
await expectDenied(`select public.cancel_recording_upload('${liveClip}')`);
await db.exec(
  `update public.examinations set status='Signed',notes='Fictional completed recording assessment' where id='${liveExam}'`,
);
assert.equal(
  await scalar(
    `select revision as value from public.examinations where id='${liveExam}'`,
  ),
  1,
);
checks++;
assert.equal((await scalar(reserveSql)).upload_status, "ready");
checks++;
await expectDenied(
  `update public.examinations set recording_authorized=false where id='${liveExam}'`,
);
const retryExam = "d1000000-0000-4000-8000-000000000002";
const retryClip = "f1000000-0000-4000-8000-000000000003";
await db.exec(
  `insert into public.examinations(id,workspace_id,patient_id,mode,indication,created_by,recording_authorized) values('${retryExam}','${w1}','${p1}','Lungs','Retry verification','${clinician}',true)`,
);
const first = await db.query(
  `update public.examinations set notes='First save' where id='${retryExam}' and revision=0 returning id`,
);
const stale = await db.query(
  `update public.examinations set notes='Stale overwrite' where id='${retryExam}' and revision=0 returning id`,
);
assert.equal(first.rows.length, 1);
assert.equal(stale.rows.length, 0);
checks++;
await scalar(
  `select public.reserve_recording_upload('${retryClip}','${retryExam}','Right upper anterior','Lungs',5,'audio/webm','${"c".repeat(64)}',20) as value`,
);
await expectDenied(
  `update public.examinations set recording_authorized=false where id='${retryExam}'`,
);
await scalar(`select public.cancel_recording_upload('${retryClip}') as value`);
assert.equal(
  await scalar(
    `select count(*)::int as value from public.recordings where id='${retryClip}'`,
  ),
  0,
);
checks++;
await expectDenied(
  `select public.review_workspace('${w1}','suspended','Unauthorized change')`,
);
await user(admin);
await expectDenied(
  `select public.create_invitation(gen_random_uuid(),'${w1}','elevated@example.com','admin','Administration')`,
);
await db.exec(
  `select public.create_invitation('e1000000-0000-4000-8000-000000000001','${w1}','new-clinician@example.com','clinician','Respiratory')`,
);
const mailAttempt = await scalar(
  `select public.claim_invitation_email('e1000000-0000-4000-8000-000000000001') as value`,
);
assert.equal(
  await scalar(
    `select public.claim_invitation_email('e1000000-0000-4000-8000-000000000001') as value`,
  ),
  mailAttempt,
);
checks++;
await expectDenied(
  `select public.finish_invitation_email('${mailAttempt}',true,'forged-provider-id')`,
);
await db.exec("reset role");
await db.exec("set role service_role");
await db.exec(
  `select public.finish_invitation_email('${mailAttempt}',true,'provider-verification')`,
);
checks++;
await user(admin);
assert.equal(
  await scalar(
    `select status as value from public.invitation_email_attempts where id='${mailAttempt}'`,
  ),
  "accepted",
);
checks++;
await expectDenied(
  `select public.claim_invitation_email('e1000000-0000-4000-8000-000000000001')`,
);
await db.exec("reset role");
await db.exec(
  `select public.review_workspace('${w1}','suspended','Operator suspension verification')`,
);
checks++;
await user(clinician);
assert.equal(
  await scalar("select count(*)::int as value from public.patients"),
  0,
);
checks++;
await db.exec("reset role");
await db.exec(
  `select public.review_workspace('${w1}','active','Operator activation verification')`,
);
await user(clinician);
assert.equal(
  await scalar("select count(*)::int as value from public.patients"),
  1,
);
checks++;
// Organization-first sign-up provisions only a verified user's own pending tenant.
await user(owner);
assert.equal(
  await scalar("select public.complete_organization_signup() as value"),
  null,
);
checks++;
await db.exec("reset role");
const signupOwner = "a2000000-0000-4000-8000-000000000001";
const practiceOwner = "a2000000-0000-4000-8000-000000000002";
const unverifiedOwner = "a2000000-0000-4000-8000-000000000003";
const invalidOwner = "a2000000-0000-4000-8000-000000000004";
const intent = (name, kind) =>
  JSON.stringify({
    signup_flow: "organization",
    signup_workspace_name: name,
    signup_workspace_kind: kind,
    role: "admin",
    status: "active",
    workspace_id: w1,
  });
for (const [id, name, kind, verified] of [
  [signupOwner, "  Registration Hospital  ", "hospital", true],
  [practiceOwner, "Independent Practice", "independent", true],
  [unverifiedOwner, "Unverified Hospital", "hospital", false],
  [invalidOwner, "Invalid Hospital", "platform", true],
]) {
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,$3,$4)",
    [
      id,
      `${id}@example.com`,
      verified ? new Date().toISOString() : null,
      intent(name, kind),
    ],
  );
}
await user(unverifiedOwner);
await expectDenied("select public.complete_organization_signup()");
await user(invalidOwner);
await expectDenied("select public.complete_organization_signup()");
await db.exec("reset role");
await db.query("update auth.users set raw_user_meta_data=$1 where id=$2", [
  intent("   ", "hospital"),
  invalidOwner,
]);
await user(invalidOwner);
await expectDenied("select public.complete_organization_signup()");
await user(signupOwner);
const registered = await scalar(
  "select public.complete_organization_signup() as value",
);
assert.equal(
  await scalar("select public.complete_organization_signup() as value"),
  registered,
);
checks++;
assert.deepEqual(
  (
    await db.query(
      `select name,kind,status,created_by,signup_owner_id from public.workspaces where id='${registered}'`,
    )
  ).rows[0],
  {
    name: "Registration Hospital",
    kind: "hospital",
    status: "pending",
    created_by: signupOwner,
    signup_owner_id: signupOwner,
  },
);
checks++;
assert.equal(
  await scalar(
    `select role as value from public.workspace_members where workspace_id='${registered}' and user_id='${signupOwner}'`,
  ),
  "owner",
);
checks++;
await expectDenied(
  `update public.workspaces set status='active' where id='${registered}'`,
);
await user(practiceOwner);
const practice = await scalar(
  "select public.complete_organization_signup() as value",
);
assert.notEqual(practice, registered);
assert.equal(
  await scalar(
    `select kind as value from public.workspaces where id='${practice}'`,
  ),
  "independent",
);
assert.equal(
  await scalar(
    `select count(*)::int as value from public.workspaces where id='${registered}'`,
  ),
  0,
);
checks++;
await db.exec("reset role");
assert.equal(
  await scalar(
    `select count(*)::int as value from public.workspace_policies where workspace_id='${registered}'`,
  ),
  1,
);
assert.equal(
  await scalar(
    `select count(*)::int as value from public.workspaces where signup_owner_id='${signupOwner}'`,
  ),
  1,
);
assert.equal(
  await scalar(
    `select status as value from public.workspaces where id='${w1}'`,
  ),
  "active",
);
checks++;
// Changed metadata cannot recreate or rename a completed registration.
await db.query("update auth.users set raw_user_meta_data=$1 where id=$2", [
  intent("Changed", "independent"),
  signupOwner,
]);
await user(signupOwner);
assert.equal(
  await scalar("select public.complete_organization_signup() as value"),
  registered,
);
assert.equal(
  await scalar(
    `select name as value from public.workspaces where id='${registered}'`,
  ),
  "Registration Hospital",
);
checks++;
await db.exec("reset role; set role anon");
await expectDenied("select public.complete_organization_signup()");
await db.exec("reset role");

// Organization accounts manage people and do not practise: a hospital/clinic owner
// has no clinical access, while clinicians it adds keep theirs.
const hospitalClinician = "a0000000-0000-4000-8000-0000000000c2";
await db.exec(`
 insert into auth.users(id,email,email_confirmed_at) values ('${hospitalClinician}','hospital-clinician@example.com',now());
 insert into public.workspace_members(workspace_id,user_id,display_name,email,role) values ('${w2}','${hospitalClinician}','Hospital clinician','hospital-clinician@example.com','clinician');
`);
await user(outsider);
assert.equal(
  await scalar(`select count(*)::int as value from public.patients where workspace_id='${w2}'`),
  0,
);
checks++;
await expectDenied(
  `insert into public.patients(workspace_id,full_name,date_of_birth,reference,sex) values('${w2}','Owner patient','1990-01-01','O','Unspecified')`,
);
assert.equal(
  await scalar(`select public.has_workspace_role('${w2}',array['owner','admin']) as value`),
  true,
);
checks++;
await db.exec(
  `select public.create_invitation(gen_random_uuid(),'${w2}','new-clinician@example.com','clinician','')`,
);
checks++;
await db.exec(
  `insert into public.support_tickets(workspace_id,created_by,subject,description,category,status,resolution) values('${w2}','${outsider}','Microphone setup','Browser input not detected','Device','Open','')`,
);
checks++;
await user(hospitalClinician);
assert.equal(
  await scalar(`select count(*)::int as value from public.patients where workspace_id='${w2}'`),
  1,
);
checks++;
await user(owner);
assert.equal(
  await scalar(`select count(*)::int as value from public.patients where workspace_id='${w1}'`) > 0,
  true,
);
checks++;

// Invited people see their own pending invitations on sign-in, without the link,
// and nobody else's.
const newClinician = "a0000000-0000-4000-8000-0000000000c3";
const unverified = "a0000000-0000-4000-8000-0000000000c4";
await db.exec("reset role");
await db.exec(`
 insert into auth.users(id,email,email_confirmed_at) values ('${newClinician}','New-Clinician@example.com',now());
 insert into auth.users(id,email,email_confirmed_at) values ('${unverified}','unverified@example.com',null);
`);
await user(outsider);
await db.exec(
  `select public.create_invitation(gen_random_uuid(),'${w2}','unverified@example.com','clinician','')`,
);
await user(newClinician);
await db.exec("reset role");
const workspaceNames = (
  await db.query(`select id,name from public.workspaces where id in ('${w1}','${w2}')`)
).rows;
await user(newClinician);
// Invited to both workspaces: both are listed, matched case-insensitively on email.
const mine = (await db.query("select * from public.my_pending_invitations()")).rows;
assert.deepEqual(
  mine.map((row) => row.workspace_name).sort(),
  workspaceNames.map((row) => row.name).sort(),
);
assert.ok(mine.every((row) => row.role === "clinician"));
checks++;
assert.equal(
  await scalar("select count(*)::int as value from public.invitations"),
  0,
);
checks++;
await db.exec(`select public.accept_invitation('${mine[0].id}')`);
assert.equal(
  (await db.query("select * from public.my_pending_invitations()")).rows.length,
  1,
);
checks++;
await user(unverified);
assert.equal(
  (await db.query("select * from public.my_pending_invitations()")).rows.length,
  0,
);
checks++;
await user(clinician);
assert.equal(
  (await db.query("select * from public.my_pending_invitations()")).rows.length,
  0,
);
checks++;
await db.exec("reset role; set role anon");
await expectDenied("select * from public.my_pending_invitations()");
await db.exec("reset role");
await db.close();
console.log(
  `Passed ${checks} database checks, including live upload finalization, conflicts, operator approval, tenant isolation and mail permissions.`,
);
