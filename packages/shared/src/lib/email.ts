// Branded HTML email shared by the invitation sender and the Supabase Auth templates.
// Email clients ignore stylesheets and SVG, so everything is inline styles and tables.

const brand = "#22634f";
const ink = "#1c2421";
const muted = "#5d6b66";
const line = "#e3e9e6";
const page = "#f3f6f5";
const font =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// The arguments below are trusted HTML: escape any value that came from a person first.
export function emailLayout({
  preheader,
  title,
  intro,
  body,
  footnote,
}: {
  preheader: string;
  title: string;
  intro: string;
  body: string;
  footnote: string;
}) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${title}</title>
</head>
<body style="margin:0;padding:0;background:${page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${page};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid ${line};border-radius:20px;">
<tr><td style="padding:28px 32px 0 32px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td width="44" height="44" align="center" valign="middle" style="width:44px;height:44px;background:${brand};border-radius:12px;color:#ffffff;font-size:22px;line-height:44px;font-family:${font};">&#9829;</td>
<td style="padding-left:12px;font-family:${font};">
<div style="font-size:16px;font-weight:700;color:${ink};line-height:20px;">HeartBeat Listener</div>
<div style="font-size:13px;color:${muted};line-height:18px;">Heart &amp; lung care</div>
</td>
</tr></table>
</td></tr>
<tr><td style="padding:28px 32px 0 32px;font-family:${font};">
<h1 style="margin:0 0 12px 0;font-size:24px;line-height:30px;font-weight:700;letter-spacing:-0.01em;color:${ink};">${title}</h1>
<p style="margin:0;font-size:16px;line-height:24px;color:${ink};">${intro}</p>
</td></tr>
<tr><td style="padding:24px 32px 0 32px;font-family:${font};">${body}</td></tr>
<tr><td style="padding:28px 32px 28px 32px;font-family:${font};">
<p style="margin:0;padding-top:20px;border-top:1px solid ${line};font-size:13px;line-height:20px;color:${muted};">${footnote}</p>
</td></tr>
</table>
<p style="margin:16px 0 0 0;font-family:${font};font-size:12px;line-height:18px;color:${muted};">HeartBeat Listener &middot; Heart &amp; lung care</p>
</td></tr>
</table>
</body>
</html>`;
}

export function codeBlock(code: string) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${page};border-radius:14px;">
<tr><td align="center" style="padding:22px 16px;font-family:${font};">
<div style="font-size:12px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:${muted};">Your code</div>
<div style="margin-top:8px;font-family:'SF Mono',Menlo,Consolas,monospace;font-size:34px;line-height:40px;font-weight:700;letter-spacing:0.3em;color:${brand};">${code}</div>
</td></tr>
</table>`;
}

export function buttonBlock(label: string, href: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="background:${brand};border-radius:999px;">
<a href="${href}" style="display:inline-block;padding:14px 26px;font-family:${font};font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;">${label}</a>
</td></tr></table>`;
}

export function detailRows(rows: [string, string][]) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${line};border-radius:14px;">
${rows
  .map(
    ([label, value], index) => `<tr>
<td style="padding:12px 16px;${index ? `border-top:1px solid ${line};` : ""}font-family:${font};font-size:14px;color:${muted};">${label}</td>
<td align="right" style="padding:12px 16px;${index ? `border-top:1px solid ${line};` : ""}font-family:${font};font-size:14px;font-weight:600;color:${ink};">${value}</td>
</tr>`,
  )
  .join("\n")}
</table>`;
}

export function steps(items: string[]) {
  return items
    .map(
      (item, index) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:${index ? 12 : 0}px;"><tr>
<td width="26" valign="top" style="width:26px;font-family:${font};"><div style="width:22px;height:22px;border-radius:11px;background:#e6f0ec;color:${brand};font-size:12px;font-weight:700;line-height:22px;text-align:center;">${index + 1}</div></td>
<td style="padding-left:10px;font-family:${font};font-size:15px;line-height:22px;color:${ink};">${item}</td>
</tr></table>`,
    )
    .join("\n");
}

const roleNames = {
  admin: "an organization administrator",
  clinician: "a clinician",
} as const;
const accessNames = {
  organization: "All patients",
  department: "Their department",
  own: "Their own patients",
} as const;

export function invitationEmail({
  workspace,
  role,
  department,
  access,
  email,
  link,
  expires,
}: {
  workspace: string;
  role: "admin" | "clinician";
  department: string;
  access: string;
  email: string;
  link: string;
  expires: Date;
}) {
  const app = role === "admin" ? "HeartBeat Organization" : "HeartBeat Clinician";
  const place = escapeHtml(workspace);
  const expiry = expires.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const rows: [string, string][] = [
    ["Organization", place],
    ["Role", role === "admin" ? "Administrator" : "Clinician"],
  ];
  if (department) rows.push(["Department", escapeHtml(department)]);
  if (role === "clinician" && access in accessNames)
    rows.push([
      "Patient access",
      accessNames[access as keyof typeof accessNames],
    ]);
  rows.push(["Expires", expiry]);
  const subject = `${workspace} invited you to HeartBeat Listener`;
  const html = emailLayout({
    preheader: `Join ${place} on HeartBeat Listener as ${roleNames[role]}.`,
    title: `Join ${place}`,
    intro: `You’ve been invited to join <strong>${place}</strong> on HeartBeat Listener as ${roleNames[role]}.`,
    body: `${detailRows(rows)}
<div style="height:24px;line-height:24px;">&nbsp;</div>
${buttonBlock(`Open ${app}`, escapeHtml(link))}
<div style="height:24px;line-height:24px;">&nbsp;</div>
${steps([
  `Open ${app} with the button above.`,
  `Create your account, or sign in, using <strong>${escapeHtml(email)}</strong>.`,
  "Enter the code we email you. Your invitation will be waiting.",
])}`,
    footnote: `This invitation was sent to ${escapeHtml(email)} and expires on ${expiry}. If you weren’t expecting it, you can ignore this email.`,
  });
  const text = `You've been invited to join ${workspace} on HeartBeat Listener as ${roleNames[role]}.

1. Open ${app}: ${link}
2. Create your account, or sign in, using ${email}.
3. Enter the code we email you. Your invitation will be waiting.

This invitation expires on ${expiry}. If you weren't expecting it, you can ignore this email.`;
  return { subject, html, text };
}

// Supabase Auth templates use Go template fields such as {{ .Token }} and {{ .Email }}.
export function authEmailTemplates() {
  const code = codeBlock("{{ .Token }}");
  const expiry = "The code expires in one hour and works once.";
  return {
    confirmation: {
      subject: "{{ .Token }} is your HeartBeat Listener confirmation code",
      html: emailLayout({
        preheader: "Enter this code to confirm your email address.",
        title: "Confirm your email",
        intro:
          "Enter this code in HeartBeat Listener to confirm your email address and finish setting up your account.",
        body: code,
        footnote: `${expiry} If you didn’t create an account with {{ .Email }}, you can ignore this email.`,
      }),
    },
    recovery: {
      subject: "{{ .Token }} is your HeartBeat Listener reset code",
      html: emailLayout({
        preheader: "Enter this code to choose a new password.",
        title: "Reset your password",
        intro:
          "Enter this code in HeartBeat Listener, then choose a new password.",
        body: code,
        footnote: `${expiry} If you didn’t ask to reset your password, you can ignore this email. Your password stays the same.`,
      }),
    },
    email_change: {
      subject: "{{ .Token }} is your HeartBeat Listener code",
      html: emailLayout({
        preheader: "Enter this code to confirm your new email address.",
        title: "Confirm your new email",
        intro:
          "Enter this code in HeartBeat Listener to confirm <strong>{{ .NewEmail }}</strong> as your new email address.",
        body: code,
        footnote: `${expiry} If you didn’t ask for this change, contact your organization administrator.`,
      }),
    },
    reauthentication: {
      subject: "{{ .Token }} is your HeartBeat Listener verification code",
      html: emailLayout({
        preheader: "Enter this code to confirm it’s you.",
        title: "Confirm it’s you",
        intro: "Enter this code in HeartBeat Listener to continue.",
        body: code,
        footnote: `${expiry} If you didn’t ask for this code, change your password.`,
      }),
    },
    magic_link: {
      subject: "{{ .Token }} is your HeartBeat Listener sign-in code",
      html: emailLayout({
        preheader: "Enter this code to sign in.",
        title: "Your sign-in code",
        intro: "Enter this code in HeartBeat Listener to sign in.",
        body: code,
        footnote: `${expiry} If you didn’t try to sign in, you can ignore this email.`,
      }),
    },
  };
}
