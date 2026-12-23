import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { invitationUrl } from "@heartbeat/shared/lib/app-links";
import { invitationEmail } from "@heartbeat/shared/lib/email";

export const runtime = "nodejs";
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const headers = { "Cache-Control": "no-store" };
  const respond = (message: string, status: number) =>
    NextResponse.json({ message }, { status, headers });
  const { id } = await params;
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      id,
    )
  )
    return respond("Invitation unavailable.", 404);
  const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const mailKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  const organizationUrl = process.env.NEXT_PUBLIC_ORGANIZATION_URL;
  if (
    !projectUrl ||
    !publicKey ||
    !serviceKey ||
    !mailKey ||
    !from ||
    !organizationUrl
  )
    return respond(
      "Email invitations are unavailable. Copy the invitation link and share it with the recipient.",
      503,
    );
  if (
    request.headers.get("origin") &&
    request.headers.get("origin") !== new URL(organizationUrl).origin
  )
    return respond("This request origin is not allowed.", 403);
  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return respond("Sign in before sending an invitation.", 401);
  const client = createClient(projectUrl, publicKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser(token);
  if (authError || !user)
    return respond("Your session expired. Sign in again.", 401);
  const { data: invite, error } = await client
    .from("invitations")
    .select(
      "id,email,role,department,clinical_access,status,expires_at,workspaces(name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error || !invite)
    return respond("Invitation unavailable or access denied.", 404);
  if (invite.status !== "pending" || new Date(invite.expires_at) <= new Date())
    return respond("This invitation is no longer active.", 409);
  const { data: attemptId, error: claimError } = await client.rpc(
    "claim_invitation_email",
    { invitation_id: id },
  );
  if (claimError)
    return respond(
      "Please wait before resending. The workspace email limit may have been reached.",
      429,
    );
  const operator = createClient(projectUrl, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  try {
    const link = invitationUrl(id, invite.role);
    const workspace = Array.isArray(invite.workspaces)
      ? invite.workspaces[0]
      : invite.workspaces;
    const message = invitationEmail({
      workspace: workspace?.name || "Your organization",
      role: invite.role,
      department: invite.department || "",
      access: invite.clinical_access || "organization",
      email: invite.email,
      link,
      expires: new Date(invite.expires_at),
    });
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${mailKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `workspace-invitation/${attemptId}`,
      },
      body: JSON.stringify({
        from,
        to: [invite.email],
        subject: message.subject,
        html: message.html,
        text: message.text,
        headers: { "X-Entity-Ref-ID": String(attemptId) },
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!result.ok) throw new Error("Mail provider rejected the request.");
    const body = await result.json();
    const { error: finishError } = await operator.rpc(
      "finish_invitation_email",
      {
        attempt_id: attemptId,
        accepted: true,
        provider_reference: typeof body.id === "string" ? body.id : "",
      },
    );
    if (finishError)
      return respond(
        "The invitation email is queued, but its status could not be updated. Check with the recipient before sending again.",
        202,
      );
    return respond("Invitation email queued for delivery.", 202);
  } catch {
    await operator.rpc("finish_invitation_email", {
      attempt_id: attemptId,
      accepted: false,
      provider_reference: "",
    });
    return respond(
      "The email could not be sent. Copy the invitation link or try again later.",
      502,
    );
  }
}
