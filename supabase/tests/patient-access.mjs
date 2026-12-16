// Checks for migration 010: patient access levels, access requests, emergency access
// and referrals, run against every migration in order.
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
async function as(user) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ""]);
  await db.exec(user ? "set role authenticated" : "set role anon");
}
const value = async (sql, params = []) => (await db.query(sql, params)).rows[0]?.value;
const count = async (sql, params = []) => Number(await value(`select count(*)::int as value from (${sql}) q`, params));
async function denied(sql, pattern, params = []) {
  await assert.rejects(() => db.query(sql, params), pattern);
  ok();
}
async function sees(user, table, rowId, expected, label) {
  await as(user);
  assert.equal(await count(`select 1 from public.${table} where id = $1`, [rowId]), expected ? 1 : 0, label);
  ok();
}

const id = (prefix, n) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [owner, admin, cardioAll, cardioDept, cardioOwn, respDept, head, referred, practiceOwner] = Array.from({ length: 9 }, (_, i) => id("a", i + 1));
const hospital = id("b", 1);
const practice = id("b", 2);
const [cardioPatient, respPatient, ownPatient, practicePatient] = [1, 2, 3, 4].map((n) => id("c", n));
const [cardioExam, respExam, respExam2] = [1, 2, 3].map((n) => id("d", n));

await db.exec(`
 insert into auth.users(id,email,email_confirmed_at) values
  ('${owner}','owner@hospital.test',now()),('${admin}','admin@hospital.test',now()),
  ('${cardioAll}','all@hospital.test',now()),('${cardioDept}','dept@hospital.test',now()),('${cardioOwn}','own@hospital.test',now()),
  ('${respDept}','resp@hospital.test',now()),('${head}','head@hospital.test',now()),('${referred}','referred@hospital.test',now()),
  ('${practiceOwner}','practice@clinic.test',now());
 insert into public.workspaces(id,name,kind,status,created_by) values
  ('${hospital}','Hospital','hospital','active','${owner}'),('${practice}','Practice','independent','active','${practiceOwner}');
 insert into public.workspace_members(workspace_id,user_id,display_name,email,role,department,clinical_access,department_head) values
  ('${hospital}','${owner}','Hospital account','owner@hospital.test','owner','','organization',false),
  ('${hospital}','${admin}','Admin','admin@hospital.test','admin','','organization',false),
  ('${hospital}','${cardioAll}','All Access','all@hospital.test','clinician','Cardiology','organization',false),
  ('${hospital}','${cardioDept}','Dept Access','dept@hospital.test','clinician','Cardiology','department',false),
  ('${hospital}','${cardioOwn}','Own Access','own@hospital.test','clinician','Cardiology','own',false),
  ('${hospital}','${respDept}','Resp Access','resp@hospital.test','clinician','Respiratory','department',false),
  ('${hospital}','${head}','Resp Head','head@hospital.test','clinician','Respiratory','department',true),
  ('${hospital}','${referred}','Referred','referred@hospital.test','clinician','Cardiology','own',false),
  ('${practice}','${practiceOwner}','Practice owner','practice@clinic.test','owner','','organization',false);
 update public.workspace_policies set allow_internal_referrals = true where workspace_id = '${hospital}';
`);

// Patients registered by clinicians take the clinician's department.
await as(cardioAll);
await db.query(`insert into public.patients(id,workspace_id,full_name,date_of_birth,reference,sex) values ($1,$2,'Kwame Mensah','1970-02-03','KB-100','Male')`, [cardioPatient, hospital]);
await as(respDept);
await db.query(`insert into public.patients(id,workspace_id,full_name,date_of_birth,reference,sex) values ($1,$2,'Ama Owusu','1985-05-06','KB-200','Female')`, [respPatient, hospital]);
await as(cardioOwn);
await db.query(`insert into public.patients(id,workspace_id,full_name,date_of_birth,reference,sex) values ($1,$2,'Yaw Boateng','1990-07-08','KB-300','Male')`, [ownPatient, hospital]);
await as(practiceOwner);
await db.query(`insert into public.patients(id,workspace_id,full_name,date_of_birth,reference,sex) values ($1,$2,'Esi Adjei','1960-09-10','PR-1','Female')`, [practicePatient, practice]);
await db.exec("reset role");
assert.equal(await value(`select department as value from public.patients where id = '${cardioPatient}'`), "Cardiology"); ok();
assert.equal(await value(`select created_by::text as value from public.patients where id = '${respPatient}'`), respDept); ok();
await denied(`update public.patients set created_by = '${admin}' where id = '${cardioPatient}'`, /keeps the clinician/);

await db.exec(`
 insert into public.examinations(id,workspace_id,patient_id,created_by,mode,indication,status,notes,recording_authorized) values
  ('${cardioExam}','${hospital}','${cardioPatient}','${cardioAll}','Heart','Chest pain','Draft','',true),
  ('${respExam}','${hospital}','${respPatient}','${respDept}','Lungs','Cough','Draft','',true),
  ('${respExam2}','${hospital}','${respPatient}','${respDept}','Lungs','Cough','Draft','',true);
`);

// Access levels.
await sees(cardioAll, "patients", respPatient, true, "organization-level access sees every patient");
await sees(cardioDept, "patients", cardioPatient, true, "department access sees own department");
await sees(cardioDept, "patients", respPatient, false, "department access does not see another department");
await sees(cardioDept, "examinations", respExam, false, "department access does not see another department's exams");
await sees(cardioOwn, "patients", ownPatient, true, "own access sees patients they registered");
await sees(cardioOwn, "patients", cardioPatient, false, "own access does not see a colleague's patient");
await sees(cardioOwn, "examinations", cardioExam, false, "own access does not see a colleague's exam");
await sees(respDept, "patients", respPatient, true, "department access sees own department (respiratory)");
await sees(owner, "patients", cardioPatient, false, "organization account has no clinical access");
await sees(admin, "patients", cardioPatient, false, "administrator has no clinical access");
await sees(practiceOwner, "patients", practicePatient, true, "independent practitioner sees own patients");
await sees(practiceOwner, "patients", cardioPatient, false, "independent practitioner cannot see the hospital");
await sees(cardioAll, "patients", practicePatient, false, "hospital clinician cannot see an independent practice");

// No examination for a patient one cannot see.
await as(cardioOwn);
await denied(`insert into public.examinations(workspace_id,patient_id,created_by,mode,indication,status,notes,recording_authorized) values ('${hospital}','${respPatient}','${cardioOwn}','Heart','Chest pain','Draft','',true)`, /row-level security/);

// Finding a patient: exact number only, minimal details.
await as(cardioOwn);
const found = await value(`select public.find_patient_for_access('${hospital}','kb-200') as value`);
assert.equal(found.initials, "AO"); assert.equal(found.birth_year, 1985); assert.equal(found.has_access, false); assert.equal(found.full_name, undefined); ok();
assert.equal(await value(`select public.find_patient_for_access('${hospital}','KB-2') as value`), null); ok();
await as(admin);
await denied(`select public.find_patient_for_access('${hospital}','KB-200')`, /Clinical access is required/);

// Requesting access.
await as(cardioOwn);
await denied(`select public.request_patient_access('${respPatient}','short')`, /at least 10 characters/);
await denied(`select public.request_patient_access('${ownPatient}','I registered this patient myself')`, /already have access/);
const requestId = await value(`select public.request_patient_access('${respPatient}','Covering the respiratory ward tonight') as value`);
await denied(`select public.request_patient_access('${respPatient}','Covering the respiratory ward tonight')`, /already have a request waiting/);
await sees(cardioOwn, "patients", respPatient, false, "a waiting request gives no access");
await as(cardioOwn);
await denied(`select public.decide_patient_access('${requestId}',true,8,'')`, /cannot decide/);

// Who may decide: administrators and the head of the patient's department.
await as(respDept);
assert.equal(await count(`select * from public.patient_access_requests('${hospital}')`), 0, "an ordinary clinician sees no one else's requests"); ok();
await as(head);
const headView = await db.query(`select * from public.patient_access_requests('${hospital}')`);
assert.equal(headView.rows.length, 1); assert.equal(headView.rows[0].can_decide, true); assert.equal(headView.rows[0].patient_initials, "AO"); ok();
await as(cardioDept);
assert.equal(await count(`select * from public.patient_access_requests('${hospital}')`), 0, "another department's member cannot see the request"); ok();
await as(head);
await denied(`select public.decide_patient_access('${requestId}',true,0,'')`, /up to 30 days/);
await db.query(`select public.decide_patient_access('${requestId}',true,8,'Cover agreed')`);
ok();
await denied(`select public.decide_patient_access('${requestId}',false,null,'')`, /already been decided/);
await sees(cardioOwn, "patients", respPatient, true, "approved access opens the patient");
await sees(cardioOwn, "examinations", respExam, true, "approved access opens the exams");

// Expired access closes the record again.
await db.exec("reset role");
await db.exec(`update public.patient_access_grants set expires_at = now() - interval '1 minute' where id = '${requestId}'`);
await sees(cardioOwn, "patients", respPatient, false, "expired access closes the patient");
await as(cardioOwn);
assert.equal(await value(`select status as value from public.patient_access_requests('${hospital}') where id = '${requestId}'`), "expired"); ok();

// Declining, and administrators deciding.
await as(cardioDept);
const declined = await value(`select public.request_patient_access('${respPatient}','Second opinion on the lung sounds') as value`);
await as(admin);
await db.query(`select public.decide_patient_access('${declined}',false,null,'Ask the respiratory team for a referral')`);
await sees(cardioDept, "patients", respPatient, false, "declined request gives no access");

// Ending access early.
await as(cardioDept);
const ended = await value(`select public.request_patient_access('${respPatient}','Reviewing the patient for a transfer') as value`);
await as(admin);
await db.query(`select public.decide_patient_access('${ended}',true,24,'')`);
await sees(cardioDept, "patients", respPatient, true, "approved by an administrator");
await as(cardioDept);
await db.query(`select public.end_patient_access('${ended}')`);
ok();
await sees(cardioDept, "patients", respPatient, false, "ended access closes the record");

// Emergency access: immediate, 12 hours, flagged for review.
await as(cardioDept);
const emergency = await value(`select public.request_patient_access('${respPatient}','Patient collapsed in the cardiology ward',true) as value`);
await sees(cardioDept, "patients", respPatient, true, "emergency access opens at once");
await db.exec("reset role");
const hours = await value(`select round(extract(epoch from expires_at - created_at) / 3600) as value from public.patient_access_grants where id = '${emergency}'`);
assert.equal(Number(hours), 12); ok();
await as(cardioDept);
await denied(`select public.end_patient_access('${emergency}', true)`, /cannot review/);
await as(head);
await db.query(`select public.end_patient_access('${emergency}', true)`);
await db.exec("reset role");
assert.ok(await value(`select reviewed_at as value from public.patient_access_grants where id = '${emergency}'`)); ok();
assert.ok(await count(`select 1 from public.workspace_activity where action like 'Emergency access to patient KB-200%'`) === 1); ok();

// The grants table is only reachable through the functions.
await as(cardioDept);
await denied(`select * from public.patient_access_grants`, /permission denied/);
await denied(`insert into public.patient_access_grants(workspace_id,patient_id,user_id,requester_name,reason,status,expires_at) values ('${hospital}','${respPatient}','${cardioDept}','x','self approved access','approved',now()+interval '1 day')`, /permission denied/);

// Referrals: the recipient sees the referred exam and the patient, not the other exams.
await db.exec("reset role");
await db.exec(`update public.examinations set notes = 'Assessment', status = 'Signed' where id = '${respExam}'`);
await as(respDept);
await db.query(`insert into public.referrals(workspace_id,exam_id,created_by,recipient_id,reason,disclosure_authorized) values ($1,$2,$3,$4,'Please review the lung sounds',true)`, [hospital, respExam, respDept, referred]);
await sees(referred, "examinations", respExam, true, "referral opens the referred exam");
await sees(referred, "patients", respPatient, true, "referral shows the patient's identity");
await sees(referred, "examinations", respExam2, false, "referral does not open the patient's other exams");
await as(referred);
await denied(`insert into public.examinations(workspace_id,patient_id,created_by,mode,indication,status,notes,recording_authorized) values ('${hospital}','${respPatient}','${referred}','Lungs','Cough','Draft','',true)`, /row-level security/);

// Invitations carry the access level.
await as(admin);
const invite = id("f", 1);
await denied(`select public.create_invitation('${id("f", 9)}','${hospital}','x@hospital.test','clinician','','department')`, /Choose a department/);
await db.query(`select public.create_invitation($1,$2,'new@hospital.test','clinician','Respiratory','own')`, [invite, hospital]);
await db.exec(`reset role; insert into auth.users(id,email,email_confirmed_at) values ('${id("a", 20)}','new@hospital.test',now())`);
await as(id("a", 20));
await db.query(`select public.accept_invitation($1)`, [invite]);
await db.exec("reset role");
assert.equal(await value(`select clinical_access as value from public.workspace_members where user_id = '${id("a", 20)}'`), "own"); ok();

// Changing a clinician's level.
const deptMember = await value(`select id as value from public.workspace_members where user_id = '${cardioDept}'`);
const adminMember = await value(`select id as value from public.workspace_members where user_id = '${admin}'`);
await as(cardioAll);
await denied(`select public.set_member_access('${deptMember}','organization')`, /Administrator access/);
await as(admin);
await denied(`select public.set_member_access('${adminMember}','own')`, /apply to clinicians/);
await denied(`select public.update_workspace_member('${deptMember}','clinician','','active')`, /department-level patient access/);
await db.query(`select public.set_member_access('${deptMember}','organization')`);
await sees(cardioDept, "patients", respPatient, true, "raising the level opens the other department");
await db.exec("reset role");
// Renaming a department keeps its patients with it.
await db.exec(`insert into public.departments(workspace_id,name) values ('${hospital}','Respiratory')`);
await db.exec(`update public.departments set name = 'Chest medicine' where workspace_id = '${hospital}' and name = 'Respiratory'`);
assert.equal(await value(`select department as value from public.patients where id = '${respPatient}'`), "Chest medicine"); ok();
await sees(respDept, "patients", respPatient, true, "department access follows a renamed department");
await db.exec("reset role");
assert.equal(await value(`select schema_version::int as value from (select (public.application_health()->>'schema_version') as schema_version) h`), 10); ok();

console.log(`Passed ${checks} patient access level, request, emergency access and referral checks.`);
