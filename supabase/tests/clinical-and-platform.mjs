// Checks for migrations 008 (clinical record integrity, department heads) and
// 009 (platform management), run against every migration in order.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text, metadata jsonb);
  alter table storage.objects enable row level security;
  grant usage on schema public, auth, storage to anon, authenticated;
  grant select,insert,delete on storage.objects to authenticated;
`);
const dir = new URL("../migrations/", import.meta.url);
for (const name of (await readdir(dir)).filter((n) => n.endsWith(".sql")).sort())
  await db.exec(await readFile(new URL(name, dir), "utf8"));

let checks = 0;
const ok = () => checks++;
async function as(id) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id ?? ""]);
  await db.exec(id ? "set role authenticated" : "set role anon");
}
const value = async (sql) => (await db.query(sql)).rows[0]?.value;
async function denied(sql, pattern) {
  await assert.rejects(() => db.exec(sql), pattern);
  ok();
}

const id = (prefix, n) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [owner, doctor, admin, head, colleague, staffAdmin, reviewer, support, infra, outsider] = Array.from({ length: 10 }, (_, i) => id("a", i + 1));
const hospital = id("b", 1);
const practice = id("b", 2);
const patient = id("c", 1);
const otherPatient = id("c", 2);
const exam = id("d", 1);
const device = id("e", 1);

await db.exec(`
 insert into auth.users(id,email,email_confirmed_at) values
  ('${owner}','owner@example.com',now()),('${doctor}','doctor@example.com',now()),('${admin}','admin@example.com',now()),
  ('${head}','head@example.com',now()),('${colleague}','colleague@example.com',now()),('${staffAdmin}','staff-admin@example.com',now()),
  ('${reviewer}','reviewer@example.com',now()),('${support}','support@example.com',now()),('${infra}','infra@example.com',now()),
  ('${outsider}','outsider@example.com',now());
 insert into public.workspaces(id,name,kind,status,created_by) values ('${hospital}','Test Hospital','hospital','active','${owner}'),('${practice}','Test Practice','independent','pending','${outsider}');
 insert into public.workspace_members(workspace_id,user_id,display_name,email,role,department) values
  ('${hospital}','${owner}','Hospital account','owner@example.com','owner',''),
  ('${hospital}','${doctor}','Doctor','doctor@example.com','clinician','Cardiology'),
  ('${hospital}','${admin}','Admin','admin@example.com','admin',''),
  ('${hospital}','${head}','Head','head@example.com','clinician','Cardiology'),
  ('${hospital}','${colleague}','Colleague','colleague@example.com','clinician','Respiratory'),
  ('${practice}','${outsider}','Practice owner','outsider@example.com','owner','');
 insert into public.patients(id,workspace_id,full_name,date_of_birth,reference,sex) values
  ('${patient}','${hospital}','Fictional Patient','1980-01-01','P-1','Unspecified'),
  ('${otherPatient}','${hospital}','Second Patient','1981-01-01','P-2','Unspecified');
 insert into public.devices(id,workspace_id,name,serial_number,model,department) values ('${device}','${hospital}','Stethoscope 1','SN-1','HB-1','Cardiology');
 insert into public.platform_staff(user_id,display_name,email,roles) values
  ('${staffAdmin}','Staff admin','staff-admin@example.com',array['platform_admin']),
  ('${reviewer}','Reviewer','reviewer@example.com',array['reviewer']),
  ('${support}','Support','support@example.com',array['support']),
  ('${infra}','Infra','infra@example.com',array['infrastructure']);
`);

await as(doctor);
assert.equal((await value("select public.application_health() as value")).schema_version >= 9, true);
ok();

// ---- 008: amendments and follow-ups -------------------------------------------------
await db.exec(`insert into public.examinations(id,workspace_id,patient_id,mode,indication,created_by,recording_authorized) values('${exam}','${hospital}','${patient}','Heart & lungs','Breathlessness','${doctor}',true)`);
await denied(
  `insert into public.examinations(workspace_id,patient_id,mode,indication,created_by,related_exam_id,relation,relation_reason) values('${hospital}','${patient}','Heart','Fix','${doctor}','${exam}','Amendment','Wrong site recorded')`,
  /Only a signed examination can be amended/,
);

// Recording: reserve, store and complete, then assess quality.
const clip = id("f", 1);
const sha = "a".repeat(64);
const reserve = (clipId, extra = "") =>
  `select public.reserve_recording_upload('${clipId}','${exam}','Aortic','Heart',8,'audio/webm','${sha}',100${extra}) as value`;
async function store(clipId) {
  const reserved = await value(`select storage_path as value from public.recordings where id='${clipId}'`);
  await db.exec(`insert into storage.objects(bucket_id,name,owner_id,metadata) values('recordings','${reserved}','${doctor}','{"size":100,"mimetype":"audio/webm"}'::jsonb)`);
  return value(`select public.complete_recording_upload('${clipId}') as value`);
}
assert.equal((await value(reserve(clip, `,null,'${device}'`))).device_id, device);
ok();
await store(clip);
assert.equal(await value(`select quality as value from public.recordings where id='${clip}'`), "Unassessed");
ok();
await denied(`select public.assess_recording_quality('${clip}','Not usable',array[]::text[],'')`, /at least one problem/);
await denied(`select public.assess_recording_quality('${clip}','Not usable',array['Static'],'')`);
await db.exec(`select public.assess_recording_quality('${clip}','Not usable',array['Background noise','Clipping'],'Fan running')`);
assert.deepEqual(
  (await db.query(`select quality, quality_issues, quality_method, quality_assessed_by from public.recordings where id='${clip}'`)).rows[0],
  { quality: "Not usable", quality_issues: ["Background noise", "Clipping"], quality_method: "Clinician review", quality_assessed_by: doctor },
);
ok();
await denied(`update public.recordings set quality='Usable' where id='${clip}'`);

// Replacement keeps the original and marks it superseded.
const replacement = id("f", 2);
await denied(
  `select public.reserve_recording_upload('${replacement}','${exam}','Mitral','Heart',8,'audio/webm','${sha}',100,'${clip}') as value`,
  /same examination site/,
);
await value(reserve(replacement, `,'${clip}'`));
assert.equal(await value(`select superseded_by as value from public.recordings where id='${clip}'`), null);
ok();
await store(replacement);
assert.equal(await value(`select superseded_by as value from public.recordings where id='${clip}'`), replacement);
ok();
await denied(reserve(id("f", 3), `,'${clip}'`), /already been replaced/);
await as(colleague);
await denied(`select public.assess_recording_quality('${replacement}','Usable',array[]::text[],'')`, /access denied/);
await as(doctor);
await db.exec(`select public.assess_recording_quality('${replacement}','Usable',array[]::text[],'')`);
ok();

// Sign, then amend.
await db.exec(`update public.examinations set notes='Normal heart sounds', status='Signed' where id='${exam}'`);
await denied(`update public.examinations set notes='Changed' where id='${exam}'`, /Start an amendment/);
await denied(`select public.assess_recording_quality('${replacement}','Unassessed',array[]::text[],'')`, /after the examination is signed/);
const amendment = id("d", 2);
await denied(
  `insert into public.examinations(workspace_id,patient_id,mode,indication,created_by,related_exam_id,relation,relation_reason) values('${hospital}','${patient}','Heart','Fix','${doctor}','${exam}','Amendment','')`,
);
await denied(
  `insert into public.examinations(workspace_id,patient_id,mode,indication,created_by,related_exam_id,relation,relation_reason) values('${hospital}','${otherPatient}','Heart','Fix','${doctor}','${exam}','Amendment','Wrong patient')`,
  /same patient/,
);
await db.exec(
  `insert into public.examinations(id,workspace_id,patient_id,mode,indication,created_by,related_exam_id,relation,relation_reason) values('${amendment}','${hospital}','${patient}','Heart & lungs','Breathlessness','${doctor}','${exam}','Amendment','Lung findings omitted')`,
);
ok();
await denied(
  `insert into public.examinations(workspace_id,patient_id,mode,indication,created_by,related_exam_id,relation,relation_reason) values('${hospital}','${patient}','Heart','Again','${doctor}','${exam}','Amendment','Second open amendment')`,
);
await denied(`update public.examinations set relation_reason='Changed reason' where id='${amendment}'`, /provenance/);
await db.exec(
  `insert into public.examinations(workspace_id,patient_id,mode,indication,created_by,related_exam_id,relation) values('${hospital}','${patient}','Lungs','Review in two weeks','${doctor}','${exam}','Follow-up')`,
);
ok();

// ---- 008: heads of department ---------------------------------------------------------
const headMember = await value(`select id as value from public.workspace_members where user_id='${head}'`);
await as(head);
await denied(`select public.department_overview('${hospital}')`, /heads of department only/);
await denied(`select public.set_department_head('${headMember}',true)`, /Administrator access/);
await as(admin);
await db.exec(`select public.set_department_head('${headMember}',true)`);
ok();
await as(head);
const overview = await value(`select public.department_overview('${hospital}') as value`);
assert.equal(overview.department, "Cardiology");
assert.deepEqual(overview.members.map((m) => m.display_name).sort(), ["Doctor", "Head"]);
assert.equal(overview.devices.length, 1);
assert.equal(overview.exams_30d, 3);
assert.equal(overview.recordings_30d, 2);
assert.ok(!JSON.stringify(overview).includes("Fictional Patient"));
assert.ok(!JSON.stringify(overview).includes("Normal heart sounds"));
ok();
// A head gets no extra clinical reach: still only the organization's normal clinical access.
assert.equal(await value("select count(*)::int as value from public.invitations"), 0);
ok();
await as(admin);
await db.exec(`select public.update_workspace_member('${headMember}','clinician','Respiratory','active')`);
assert.equal(await value(`select department_head as value from public.workspace_members where id='${headMember}'`), false);
ok();

// ---- 009: platform access ----------------------------------------------------------------
await as(doctor);
assert.equal(await value("select public.my_platform_access() as value"), null);
ok();
await denied("select * from public.platform_workspaces()", /Platform team access/);
await denied("select * from public.platform_staff");
await as(reviewer);
assert.deepEqual((await value("select public.my_platform_access() as value")).roles, ["reviewer"]);
ok();
const directory = (await db.query("select * from public.platform_workspaces()")).rows;
assert.equal(directory.length, 2);
assert.equal(directory.find((w) => w.id === hospital).owner_email, "owner@example.com");
ok();
// Platform staff never read clinical tables.
assert.equal(await value("select count(*)::int as value from public.patients"), 0);
assert.equal(await value("select count(*)::int as value from public.examinations"), 0);
assert.equal(await value("select count(*)::int as value from public.recordings"), 0);
ok();

// Review: request information, organization responds, then activate.
await denied(`select public.platform_review_workspace('${practice}','information_requested','','')`, /Explain the decision/);
await db.exec(`select public.platform_review_workspace('${practice}','information_requested','Send your practice licence number.','Licence not found in register')`);
await db.exec("reset role");
assert.equal(await value(`select status as value from public.workspaces where id='${practice}'`), "information_requested");
ok();
await as(outsider);
assert.equal(await value(`select review_message as value from public.workspaces where id='${practice}'`), "Send your practice licence number.");
ok();
// Internal review notes are not readable by the organization.
await denied("select * from public.workspace_reviews");
await db.exec(`select public.respond_to_information_request('${practice}','Licence number MDC-12345')`);
assert.equal(await value(`select status as value from public.workspaces where id='${practice}'`), "pending");
ok();
await as(support);
await denied(`select public.platform_review_workspace('${practice}','active','','')`, /Platform team access/);
await as(reviewer);
await db.exec(`select public.platform_review_workspace('${practice}','active','Welcome to HeartBeat.','Licence verified')`);
const detail = await value(`select public.platform_workspace_detail('${practice}') as value`);
assert.deepEqual(detail.reviews.map((r) => r.decision), ["active", "response", "information_requested"]);
assert.equal(detail.reviews.at(-1).internal_note, "Licence not found in register");
ok();

// ---- 009: support escalation ---------------------------------------------------------------
const ticket = id("9", 1);
await as(doctor);
await db.exec(`insert into public.support_tickets(id,workspace_id,created_by,subject,category,description) values('${ticket}','${hospital}','${doctor}','Upload stuck','Synchronization','Recording upload never finishes')`);
await denied(`update public.support_tickets set escalation_status='Escalated' where id='${ticket}'`);
await denied(`select public.escalate_support_ticket('${ticket}','Needs platform help')`, /administrator access/);
await as(admin);
await db.exec(`select public.escalate_support_ticket('${ticket}','Storage upload fails for all clinicians')`);
await denied(`select public.escalate_support_ticket('${ticket}','Again please')`, /already with the platform team/);
await as(reviewer);
await denied("select * from public.platform_support_queue()", /Platform team access/);
await as(support);
const queue = (await db.query("select * from public.platform_support_queue()")).rows;
assert.equal(queue.length, 1);
assert.equal(queue[0].workspace_name, "Test Hospital");
ok();
await db.exec(`select public.platform_update_ticket('${ticket}','Investigating','Infrastructure','Storage team is checking the bucket.')`);
await db.exec(`select public.platform_update_ticket('${ticket}','Resolved','Infrastructure','Storage permissions restored.')`);
await as(admin);
const events = (await db.query(`select kind, actor_side, note from public.support_ticket_events where ticket_id='${ticket}' order by created_at`)).rows;
assert.deepEqual(events.map((e) => e.kind), ["Escalated", "Update", "Resolved"]);
assert.equal(events[2].actor_side, "Platform");
ok();
await as(colleague);
assert.equal(await value("select count(*)::int as value from public.support_ticket_events"), 0);
ok();

// ---- 009: reliability, incidents, releases, staff, audit -----------------------------------
await as(infra);
const reliability = await value("select public.platform_reliability() as value");
assert.equal(reliability.organizations_active, 2);
assert.equal(reliability.recordings_7d, 2);
ok();
const incident = id("8", 1);
await db.exec(`select public.platform_save_incident('${incident}','Slow uploads','Major','Investigating','Recording uploads in all organizations','Uploads may take longer than usual.','Opened after alerts')`);
await as(doctor);
assert.equal((await value("select public.service_status() as value"))[0].title, "Slow uploads");
ok();
await as(infra);
await db.exec(`select public.platform_save_incident('${incident}','Slow uploads','Major','Resolved','Recording uploads in all organizations','Uploads are back to normal.','Fixed')`);
await as(doctor);
assert.equal((await value("select public.service_status() as value")).length, 0);
ok();

const release = id("7", 1);
await as(infra);
await db.exec(`select public.platform_save_release('${release}','1.1.0','Recording quality review','Redeploy 1.0.3','Planned','')`);
await denied(`select public.platform_save_release('${release}','1.1.0','x','y','Released','')`, /Approve the release/);
await denied(`select public.platform_save_release('${release}','1.1.0','x','y','Approved','')`, /someone other than its author/);
await as(staffAdmin);
await db.exec(`select public.platform_save_release('${release}','1.1.0','Recording quality review','Redeploy 1.0.3','Approved','Reviewed')`);
await db.exec(`select public.platform_save_release('${release}','1.1.0','Recording quality review','Redeploy 1.0.3','Released','Deployed')`);
assert.equal((await value("select public.platform_releases() as value"))[0].approved_by_name, "Staff admin");
ok();

await as(reviewer);
await denied(`select public.platform_set_staff('doctor@example.com','Doctor',array['support'],'active')`, /Platform team access/);
await as(staffAdmin);
await denied(`select public.platform_set_staff('staff-admin@example.com','Staff admin',array['support'],'active')`, /own platform administrator/);
await db.exec(`select public.platform_set_staff('doctor@example.com','Doctor',array['support'],'active')`);
assert.equal((await db.query("select * from public.platform_staff_list()")).rows.length, 5);
ok();
const audit = (await db.query("select action from public.platform_audit_log(100)")).rows.map((r) => r.action);
for (const action of ["Review: information_requested", "Review: active", "Ticket resolved", "Incident resolved", "Release approved"])
  assert.ok(audit.includes(action), action);
ok();
await as(null);
await denied("select public.my_platform_access()");
await denied("select public.service_status()");
await db.exec("reset role");
await db.close();
console.log(`Passed ${checks} amendment, recording quality, department and platform-management checks.`);
