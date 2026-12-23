import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import {
  errorMessage,
  UserFacingError,
} from "../packages/shared/src/lib/errors.ts";
import { activityLabel } from "../packages/shared/src/lib/activity-label.ts";
import { personName, memberName } from "../packages/shared/src/lib/identity.ts";
import {
  authEmailTemplates,
  invitationEmail,
} from "../packages/shared/src/lib/email.ts";

let checks = 0;
assert.equal(
  activityLabel("Workspace active: Internal localhost approval note"),
  "Organization activated",
);
checks++;
assert.equal(activityLabel("workspace_members created"), "Team member added");
checks++;
assert.equal(
  activityLabel("workspace policies updated"),
  "Organization policies updated",
);
checks++;
assert.equal(
  activityLabel("Internal debug details"),
  "Organization activity recorded",
);
checks++;

for (const failure of [
  {
    code: "PGRST202",
    message: "public.private_function(uuid) missing from schema cache",
  },
  { message: "Supabase failed: postgres://private-host/password" },
  { code: "XX000", message: "Internal database stack trace and key" },
]) {
  assert.equal(
    errorMessage(failure, "Couldn’t save changes. Try again."),
    "Couldn’t save changes. Try again.",
  );
  checks++;
}
assert.match(
  errorMessage({
    code: "42501",
    message: "permission denied for table patients",
  }),
  /permission/,
);
checks++;
assert.match(
  errorMessage({ code: "invalid_credentials", message: "provider detail" }),
  /email or password/,
);
checks++;
assert.match(
  errorMessage({ code: "email_not_confirmed" }),
  /Confirm your email/,
);
checks++;
assert.match(errorMessage({ code: "PGRST116" }), /latest version/);
checks++;
assert.match(
  errorMessage({
    code: "23505",
    message: "workspace_members_workspace_id_user_id_key",
  }),
  /already exists/,
);
checks++;
assert.match(
  errorMessage({
    code: "P0001",
    message: "A signed examination cannot be edited.",
  }),
  /follow-up examination/,
);
checks++;
assert.match(
  errorMessage(new TypeError("Failed to fetch")),
  /internet connection/,
);
checks++;
assert.match(
  errorMessage({ name: "NotAllowedError" }),
  /Microphone access was blocked/,
);
checks++;
assert.equal(
  errorMessage(new UserFacingError("Choose an examination site.")),
  "Choose an examination site.",
);
checks++;
assert.equal(personName("owner@example.test"), "Your account");
checks++;
assert.equal(personName("owner@example.test", ""), "");
checks++;
assert.equal(personName("  Dr Ada Example  "), "Dr Ada Example");
checks++;
assert.equal(
  memberName({ display_name: "owner@example.test", role: "owner" }),
  "Organization owner",
);
checks++;
assert.equal(
  memberName({ display_name: "", role: "clinician" }),
  "Team member",
);
checks++;

// Exercise the installed framework's retry prop through both real error boundaries.
const require = createRequire(import.meta.url);
const ts = require("typescript");
require.extensions[".css"] = () => {};
for (const ext of [".ts", ".tsx"])
  require.extensions[ext] = (mod, file) =>
    mod._compile(
      ts.transpileModule(readFileSync(file, "utf8"), {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          jsx: ts.JsxEmit.ReactJSX,
          target: ts.ScriptTarget.ES2022,
          esModuleInterop: true,
        },
      }).outputText,
      file,
    );
const {
  PageError,
} = require("../packages/shared/src/components/page-error.tsx");
function children(node) {
  return Array.isArray(node?.props?.children)
    ? node.props.children
    : [node?.props?.children];
}
function find(node, predicate) {
  if (!node || typeof node !== "object") return;
  if (predicate(node)) return node;
  for (const child of children(node)) {
    const result = find(child, predicate);
    if (result) return result;
  }
}
for (const area of ["clinician", "organization"]) {
  let calls = 0;
  const retry = () => calls++;
  const ErrorPage = require(`../apps/${area}/src/app/error.tsx`).default;
  const view = ErrorPage({ retry });
  assert.equal(view.props.reset, retry);
  find(PageError(view.props), (node) => node.type === "button").props.onClick();
  assert.equal(calls, 1);
  checks++;
  const GlobalError = require(
    `../apps/${area}/src/app/global-error.tsx`,
  ).default;
  const globalView = GlobalError({ retry });
  assert.equal(globalView.type, "html");
  assert.equal(
    find(globalView, (node) => node.type === PageError).props.reset,
    retry,
  );
  checks++;
}
// Every Supabase Auth email carries the one-time code, never a sign-in link.
for (const [name, { subject, html }] of Object.entries(authEmailTemplates())) {
  assert.match(html, /\{\{ \.Token \}\}/, `${name} shows the code`);
  assert.match(subject, /\{\{ \.Token \}\}/, `${name} subject shows the code`);
  assert.doesNotMatch(html, /ConfirmationURL|TokenHash/, `${name} has no link`);
  checks++;
}
{
  const invite = invitationEmail({
    workspace: '<img src=x onerror="alert(1)"> Hospital',
    role: "clinician",
    department: "Cardiology & <b>Lungs</b>",
    access: "own",
    email: "person@example.org",
    link: "https://clinician.example.org/?invitation=abc",
    expires: new Date("2026-12-30T00:00:00Z"),
  });
  assert.doesNotMatch(invite.html, /<img|<b>/, "names are escaped");
  assert.match(invite.html, /Their own patients/);
  assert.match(invite.html, /30 December 2026/);
  assert.match(invite.text, /https:\/\/clinician\.example\.org\/\?invitation=abc/);
  checks++;
}
console.log(
  `Passed ${checks} product-message, identity and error-recovery checks.`,
);
