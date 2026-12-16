import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role;
create schema auth; create schema storage;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner_id text,metadata jsonb,created_at timestamptz default now());
alter table storage.objects enable row level security;
grant usage on schema auth,storage to anon,authenticated; grant select,insert,delete on storage.objects to authenticated;`);
const bundle = await readFile(
  new URL("../install.sql", import.meta.url),
  "utf8",
);
await db.exec(bundle);
assert.equal(
  (await db.query("select public.application_health() as health")).rows[0]
    .health.schema_version,
  10,
);
for (const table of [
  "workspaces",
  "patients",
  "examinations",
  "recordings",
  "workspace_members",
  "invitations",
  "departments",
  "devices",
  "referrals",
  "support_tickets",
  "workspace_activity",
  "workspace_policies",
  "workspace_refresh",
  "invitation_email_attempts",
  "platform_staff",
  "platform_audit",
  "workspace_reviews",
  "support_ticket_events",
  "platform_incidents",
  "platform_incident_updates",
  "platform_releases",
  "platform_release_events",
  "patient_access_grants",
])
  assert.equal(
    (await db.query(`select count(*)::int as count from public.${table}`))
      .rows[0].count,
    0,
  );
await db.exec(
  await readFile(
    new URL("../operators/verify-installation.sql", import.meta.url),
    "utf8",
  ),
);
await assert.rejects(() => db.exec(bundle), /Workspace tables already exist/);
await db.exec("rollback");
assert.equal(
  (await db.query("select count(*)::int as count from public.patients")).rows[0]
    .count,
  0,
);
await db.close();
console.log(
  "Fresh installation passed: schema version 10, 23 empty tables, operator checks, and safe repeat-install rejection.",
);
