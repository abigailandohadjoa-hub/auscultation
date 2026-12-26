import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
const required = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_CLINICIAN_URL",
  "NEXT_PUBLIC_ORGANIZATION_URL",
];
async function configuration(area) {
  let text = "";
  try {
    text = await readFile(
      new URL(`../apps/${area}/.env.local`, import.meta.url),
      "utf8",
    );
  } catch {}
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    )
      value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, "");
    values[match[1]] = value;
  }
  for (const name of [
    ...required,
    "SUPABASE_SERVICE_ROLE_KEY",
    "RESEND_API_KEY",
    "MAIL_FROM",
    "SMTP_HOST",
    "SMTP_USER",
    "SMTP_PASS",
  ])
    if (process.env[name]) values[name] = process.env[name];
  return values;
}
let failed = false;
const configs = {};
for (const area of ["clinician", "organization", "platform"]) {
  const env = await configuration(area);
  configs[area] = env;
  const missing = required.filter((name) => !env[name]);
  if (missing.length) {
    failed = true;
    console.error(
      `${area}: missing ${missing.join(", ")} in apps/${area}/.env.local`,
    );
    continue;
  }
  let valid = true;
  for (const name of required.filter((name) => name.endsWith("_URL"))) {
    try {
      const url = new URL(env[name]);
      if (
        url.protocol !== "https:" &&
        !["localhost", "127.0.0.1"].includes(url.hostname)
      )
        throw new Error();
      if (url.username || url.password || url.search || url.hash)
        throw new Error();
    } catch {
      failed = true;
      valid = false;
      console.error(
        `${area}: ${name} must be a valid HTTPS address (HTTP localhost is allowed for local tests).`,
      );
    }
  }
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (key.startsWith("sb_secret_")) {
    failed = true;
    valid = false;
    console.error(
      `${area}: a private server key cannot be used as the public key.`,
    );
  } else if (!key.startsWith("sb_publishable_")) {
    try {
      const payload = JSON.parse(Buffer.from(key.split(".")[1], "base64url"));
      if (payload.role !== "anon") throw new Error();
    } catch {
      failed = true;
      valid = false;
      console.error(`${area}: use a Supabase publishable or legacy anon key.`);
    }
  }
  const sender =
    env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS
      ? []
      : ["SMTP_HOST, SMTP_USER and SMTP_PASS (or RESEND_API_KEY and MAIL_FROM)"];
  if (!sender.length || (env.RESEND_API_KEY && env.MAIL_FROM)) sender.length = 0;
  const missingMail = [
    ...(env.SUPABASE_SERVICE_ROLE_KEY ? [] : ["SUPABASE_SERVICE_ROLE_KEY"]),
    ...sender,
  ];
  if (area === "organization" && missingMail.length)
    console.warn(
      `organization: invitation email still needs ${missingMail.join(", ")}. Copied invitation links remain available.`,
    );
  if (valid && process.argv.includes("--remote")) {
    try {
      const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, key, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: {
          fetch: (input, init) =>
            fetch(input, { ...init, signal: AbortSignal.timeout(10000) }),
        },
      });
      const { data, error } = await client.rpc("application_health");
      if (error) throw error;
      if (data?.schema_version !== 10)
        throw new Error("Expected schema version 10.");
      console.log(`${area}: connected and schema version 10 confirmed.`);
    } catch {
      failed = true;
      console.error(
        `${area}: could not verify the configured Supabase schema. Apply any missing migrations (or supabase/install.sql for a new project) and confirm the project URL/key, then retry.`,
      );
    }
  } else if (valid)
    console.log(
      `${area}: configuration fields passed local checks. Use --remote to verify the database.`,
    );
}
for (const name of required)
  for (const other of ["organization", "platform"])
    if (
      configs.clinician[name] &&
      configs[other]?.[name] &&
      configs.clinician[name].replace(/\/$/, "") !==
        configs[other][name].replace(/\/$/, "")
    ) {
      failed = true;
      console.error(`All apps must use matching ${name} values (clinician and ${other} differ).`);
    }
if (failed) process.exitCode = 1;
