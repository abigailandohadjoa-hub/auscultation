// Applies the branded, code-based Supabase Auth emails, and optionally sends them through Resend.
//
//   Preview only (writes HTML files, changes nothing):
//     node --experimental-strip-types scripts/configure-auth-email.mjs --preview <folder>
//
//   Apply to the live project (values come from the environment and are never saved):
//     SUPABASE_ACCESS_TOKEN=… SUPABASE_PROJECT_REF=… RESEND_API_KEY=… MAIL_FROM="HeartBeat Listener <no-reply@your-domain>" \
//     node --experimental-strip-types scripts/configure-auth-email.mjs --apply
//
// Without RESEND_API_KEY and MAIL_FROM only the templates and code length change, and Supabase keeps
// its built-in sender, which is limited to a few emails an hour.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  authEmailTemplates,
  invitationEmail,
} from "../packages/shared/src/lib/email.ts";

const CODE_LENGTH = 6;
const args = process.argv.slice(2);
const templates = authEmailTemplates();

const previewAt = args.indexOf("--preview");
if (previewAt !== -1) {
  const folder = resolve(args[previewAt + 1] || "email-preview");
  mkdirSync(folder, { recursive: true });
  const sample = (html) =>
    html
      .replaceAll("{{ .Token }}", "482913")
      .replaceAll("{{ .Email }}", "name@example.org")
      .replaceAll("{{ .NewEmail }}", "new.name@example.org");
  for (const [name, { subject, html }] of Object.entries(templates))
    writeFileSync(
      join(folder, `${name}.html`),
      sample(html).replace("<title>", `<title>${sample(subject)} · `),
    );
  const invite = invitationEmail({
    workspace: "Example Hospital",
    role: "clinician",
    department: "Cardiology",
    access: "department",
    email: "name@example.org",
    link: "http://localhost:3000/?invitation=example",
    expires: new Date(Date.now() + 7 * 864e5),
  });
  writeFileSync(join(folder, "invitation.html"), invite.html);
  console.log(`Wrote ${Object.keys(templates).length + 1} previews to ${folder}`);
  process.exit(0);
}

if (!args.includes("--apply")) {
  console.log("Pass --preview <folder> or --apply. Nothing was changed.");
  process.exit(1);
}

const token = process.env.SUPABASE_ACCESS_TOKEN;
const ref = process.env.SUPABASE_PROJECT_REF;
if (!token || !ref) {
  console.error("Set SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF.");
  process.exit(1);
}

const config = { mailer_otp_length: CODE_LENGTH };
for (const [name, { subject, html }] of Object.entries(templates)) {
  config[`mailer_subjects_${name}`] = subject;
  config[`mailer_templates_${name}_content`] = html;
}

const resendKey = process.env.RESEND_API_KEY;
const from = process.env.MAIL_FROM;
if (resendKey && from) {
  const address = from.match(/<([^>]+)>/)?.[1] || from.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) {
    console.error("MAIL_FROM must be an address on a domain verified in Resend.");
    process.exit(1);
  }
  Object.assign(config, {
    smtp_host: "smtp.resend.com",
    smtp_port: "465",
    smtp_user: "resend",
    smtp_pass: resendKey,
    smtp_admin_email: address,
    smtp_sender_name: "HeartBeat Listener",
    rate_limit_email_sent: 60,
  });
}

const response = await fetch(
  `https://api.supabase.com/v1/projects/${ref}/config/auth`,
  {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(config),
  },
);
if (!response.ok) {
  console.error(`Supabase refused the change (${response.status}).`);
  console.error(await response.text());
  process.exit(1);
}
const saved = await response.json();
console.log(
  `Code length ${saved.mailer_otp_length}; templates updated: ${Object.keys(templates).join(", ")}.`,
);
console.log(
  saved.smtp_host
    ? `Sending through ${saved.smtp_host} as ${saved.smtp_admin_email}.`
    : "Sending through Supabase's built-in sender (limited to a few emails an hour).",
);
