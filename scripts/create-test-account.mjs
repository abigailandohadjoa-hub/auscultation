// Creates a confirmed test account and a pending invitation into an active workspace.
// Run it yourself in a terminal: `npm run account:create`. The password is typed
// at a hidden prompt and goes straight to Supabase; it is never printed or saved.
// Uses SUPABASE_SERVICE_ROLE_KEY from apps/organization/.env.local (server-only).
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";

async function env() {
  const text = await readFile(
    new URL("../apps/organization/.env.local", import.meta.url),
    "utf8",
  );
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match) values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return values;
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
let muted = false;
// While muted, typed characters are not echoed.
rl._writeToOutput = (text) => {
  if (!muted) process.stdout.write(text);
};
const ask = (question) =>
  new Promise((resolve) => rl.question(question, (a) => resolve(a.trim())));
// The prompt is written through readline (so it is not cleared), then echo is muted.
async function askHidden(question) {
  const answer = new Promise((resolve) => rl.question(question, resolve));
  muted = true;
  const value = await answer;
  muted = false;
  process.stdout.write("\n");
  return value;
}

const config = await env();
for (const name of [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "NEXT_PUBLIC_CLINICIAN_URL",
  "NEXT_PUBLIC_ORGANIZATION_URL",
])
  if (!config[name]) {
    console.error(`Missing ${name} in apps/organization/.env.local.`);
    process.exit(1);
  }
const admin = createClient(
  config.NEXT_PUBLIC_SUPABASE_URL,
  config.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const { data: workspaces, error: wsError } = await admin
  .from("workspaces")
  .select("id,name")
  .eq("status", "active")
  .order("name");
if (wsError || !workspaces?.length) {
  console.error("No active workspace found.", wsError?.message ?? "");
  process.exit(1);
}
let workspace = workspaces[0];
if (workspaces.length > 1) {
  workspaces.forEach((w, i) => console.log(`  ${i + 1}. ${w.name}`));
  workspace = workspaces[Number(await ask("Workspace number: ")) - 1];
  if (!workspace) process.exit(1);
}
console.log(`Workspace: ${workspace.name}\n`);

const email = (await ask("Email: ")).toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Enter a valid email address.");
  process.exit(1);
}
const displayName = await ask("Display name (e.g. Dr Test Clinician): ");
const role = (await ask("Role [clinician/admin] (clinician): ")) || "clinician";
if (!["clinician", "admin"].includes(role)) {
  console.error("Role must be clinician or admin.");
  process.exit(1);
}
const department = await ask("Department (optional): ");

const { data: existing } = await admin
  .from("workspace_members")
  .select("id")
  .eq("workspace_id", workspace.id)
  .ilike("email", email)
  .maybeSingle();
if (existing) {
  console.error("This person is already a member of the workspace.");
  process.exit(1);
}

const { data: created, error: createError } = await (async () => {
  console.log("\nChoose a password. Nothing appears while you type; press Enter when done.");
  let password = "";
  for (let attempt = 1; attempt <= 3 && !password; attempt++) {
    const first = await askHidden("Password (at least 12 characters): ");
    if (first.length < 12) {
      console.log(`That was ${first.length} characters. Use at least 12.`);
      continue;
    }
    const again = await askHidden("Type the same password again: ");
    if (again !== first) {
      console.log("The two passwords didn't match. Try again.");
      continue;
    }
    password = first;
  }
  if (!password)
    return { error: { message: "No password set after 3 tries. Run the command again." } };
  return admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName || email },
  });
})();
rl.close();
if (createError) {
  console.error(`Account not created: ${createError.message}`);
  process.exit(1);
}
console.log(`Account created and confirmed: ${created.user.email}`);

// Reuse an invitation already sent from the organization app, if one is pending.
const { data: pending } = await admin
  .from("invitations")
  .select("id,role")
  .eq("workspace_id", workspace.id)
  .ilike("email", email)
  .eq("status", "pending")
  .gt("expires_at", new Date().toISOString())
  .maybeSingle();
const { data: invite, error: inviteError } = pending
  ? { data: pending, error: null }
  : await admin
      .from("invitations")
      .insert({ workspace_id: workspace.id, email, role, department })
      .select("id,role")
      .single();
if (pending && pending.role !== role)
  console.log(`Using the existing ${pending.role} invitation for this email.`);
if (inviteError) {
  console.error(`Invitation not created: ${inviteError.message}`);
  process.exit(1);
}
const origin =
  invite.role === "admin"
    ? config.NEXT_PUBLIC_ORGANIZATION_URL
    : config.NEXT_PUBLIC_CLINICIAN_URL;
const link = new URL(origin);
link.searchParams.set("invitation", invite.id);
console.log(
  `\nInvitation ready (${invite.role}). Sign in as ${email}, then open:\n  ${link}\n`,
);
