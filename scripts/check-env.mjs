// Checks each app's .env.local and says exactly what is wrong, without printing any key.
//   npm run check:env
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const apps = ["clinician", "organization", "platform"];
let problems = 0;

function parse(text) {
  const values = {};
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const at = line.indexOf("=");
    if (at === -1) continue;
    const name = line.slice(0, at).trim();
    let value = line.slice(at + 1).trim();
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    values[name] = { value };
  }
  return values;
}

for (const app of apps) {
  const folder = join(root, "apps", app);
  const file = join(folder, ".env.local");
  const issues = [];
  if (!existsSync(file)) {
    const lookalike = readdirSync(folder).find(
      (name) => name.startsWith(".env.local") && name !== ".env.local",
    );
    issues.push(
      lookalike
        ? `The file is named "${lookalike}". Rename it to exactly ".env.local".`
        : "There is no .env.local file. Copy .env.example to .env.local and fill it in.",
    );
  } else {
    const values = parse(readFileSync(file, "utf8"));
    const url = values.NEXT_PUBLIC_SUPABASE_URL?.value || "";
    const key = values.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.value || "";
    if (!Object.keys(values).length)
      issues.push("The file is empty. Did you save it (Ctrl+S)?");
    if (!url) issues.push("NEXT_PUBLIC_SUPABASE_URL is missing or empty.");
    else if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url))
      issues.push(
        "NEXT_PUBLIC_SUPABASE_URL should look like https://<project>.supabase.co",
      );
    if (!key) issues.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing or empty.");
    else if (key.startsWith("sb_secret_"))
      issues.push("That is the SECRET key. Use the publishable key (sb_publishable_…).");
    else if (!key.startsWith("sb_publishable_") && key.split(".").length !== 3)
      issues.push(
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY doesn't look like a publishable key (sb_publishable_…). It may be cut off.",
      );
    for (const name of ["NEXT_PUBLIC_CLINICIAN_URL", "NEXT_PUBLIC_ORGANIZATION_URL"])
      if (!values[name]?.value) issues.push(`${name} is missing.`);
  }
  problems += issues.length;
  console.log(
    issues.length
      ? `✗ apps/${app}/.env.local\n${issues.map((issue) => `    - ${issue}`).join("\n")}`
      : `✓ apps/${app}/.env.local looks right`,
  );
}
console.log(
  problems
    ? "\nFix the items above, save, then stop the apps (Ctrl+C) and run npm run dev again."
    : "\nAll three files look right. If an app still says it is unavailable, stop it (Ctrl+C) and start it again so it rereads the file.",
);
process.exitCode = problems ? 1 : 0;
