import nodemailer from "nodemailer";

// Invitation email goes out through any SMTP account (for example the same Gmail
// account Supabase Auth sends codes from) or through Resend's API. SMTP wins when
// SMTP_HOST is set. Every value is server-only.

export type Mail = {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  reference: string;
};

function smtpSettings() {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.replace(/\s+/g, "");
  if (!host || !user || !pass) return null;
  const port = Number(process.env.SMTP_PORT || 465);
  return { host, port, secure: port === 465, auth: { user, pass } };
}

export function mailProvider(): "smtp" | "resend" | null {
  if (smtpSettings()) return "smtp";
  if (process.env.RESEND_API_KEY?.trim()) return "resend";
  return null;
}

// The sender: MAIL_FROM, or the SMTP account itself under the product name.
export function mailSender() {
  const from = process.env.MAIL_FROM?.trim();
  if (from) return from;
  const user = process.env.SMTP_USER?.trim();
  return user ? `HeartBeat Listener <${user}>` : "";
}

// Returns the provider's message id. Throws if the provider refuses the message.
export async function sendMail(mail: Mail): Promise<string> {
  const smtp = smtpSettings();
  if (smtp) {
    const transport = nodemailer.createTransport({
      ...smtp,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
    const result = await transport.sendMail({
      from: mail.from,
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      headers: { "X-Entity-Ref-ID": mail.reference },
    });
    return result.messageId || "";
  }
  const result = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `workspace-invitation/${mail.reference}`,
    },
    body: JSON.stringify({
      from: mail.from,
      to: [mail.to],
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      headers: { "X-Entity-Ref-ID": mail.reference },
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!result.ok) throw new Error("Mail provider rejected the request.");
  const body = await result.json();
  return typeof body.id === "string" ? body.id : "";
}
