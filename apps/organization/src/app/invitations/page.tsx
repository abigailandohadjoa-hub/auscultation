"use client";
import { useState } from "react";
import { Mail } from "lucide-react";
import { Empty, Status } from "@heartbeat/shared/components/ui";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { formatDate, type Invitation } from "@heartbeat/shared/lib/model";
import { revokeInvitation } from "@heartbeat/shared/lib/repository";
import { requireSupabase } from "@heartbeat/shared/lib/supabase";
import { invitationUrl } from "@heartbeat/shared/lib/app-links";
import { accessLabel } from "@heartbeat/shared/lib/patient-access";
import { errorMessage, UserFacingError } from "@heartbeat/shared/lib/errors";

function InvitationActions({ invitation }: { invitation: Invitation }) {
  const { reload, notify } = useWorkspace();
  const [busy, setBusy] = useState(false);
  async function run(action: "copy" | "send" | "revoke") {
    setBusy(true);
    try {
      if (action === "copy") {
        await navigator.clipboard.writeText(
          invitationUrl(invitation.id, invitation.role),
        );
        notify("Invitation link copied.");
      }
      if (action === "revoke") {
        await revokeInvitation(invitation.id);
        await reload();
        notify("Invitation revoked.");
      }
      if (action === "send") {
        const {
          data: { session },
          error,
        } = await requireSupabase().auth.getSession();
        if (error || !session)
          throw new UserFacingError("Sign in before sending this invitation.");
        const response = await fetch(`/api/invitations/${invitation.id}/send`, {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const result = await response.json();
        if (!response.ok)
          throw new UserFacingError(
            response.status === 503
              ? "Email invitations are unavailable. Copy the link and share it with the recipient."
              : response.status === 401
                ? "Your session has ended. Sign in again to send the invitation."
                : "The invitation email could not be sent. Copy the link or try again later.",
          );
        notify(result.message || "Invitation email queued for delivery.");
        await reload();
      }
    } catch (failure) {
      notify(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="row-actions">
      <button
        className="text-button"
        disabled={busy}
        onClick={() => void run("copy")}
      >
        Copy link
      </button>
      <button
        className="text-button"
        disabled={busy}
        onClick={() => void run("send")}
      >
        <Mail size={14} />
        Send email
      </button>
      <button
        className="text-button destructive"
        disabled={busy}
        onClick={() => void run("revoke")}
      >
        Revoke
      </button>
    </div>
  );
}

export default function InvitationsPage() {
  const { invitations, activeInvitations } = useWorkspace();
  return (
    <>
      <PageHeading
        title="Invitations"
        description="Invite your team and track pending access."
        action="invite"
      />
      <section className="panel">
        <div className="list-toolbar">
          <strong>{activeInvitations.length} pending invitations</strong>
          <span className="subtle">Links expire after 7 days</span>
        </div>
        {!invitations.length ? (
          <Empty title="Bring your team together">
            Create an invitation, then send an email or copy its link for your
            colleague.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Role / department</th>
                  <th>Status</th>
                  <th>Expires</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {invitations.map((invitation) => {
                  const active =
                    invitation.status === "pending" &&
                    new Date(invitation.expires_at) > new Date();
                  return (
                    <tr key={invitation.id}>
                      <td>
                        <strong>{invitation.email}</strong>
                      </td>
                      <td>
                        <span className="capitalize">{invitation.role}</span>
                        <small className="table-subline">
                          {invitation.department}
                          {invitation.role === "clinician" &&
                            invitation.clinical_access &&
                            ` · ${accessLabel(invitation.clinical_access)}`}
                        </small>
                      </td>
                      <td>
                        <Status
                          value={
                            invitation.status === "pending" && !active
                              ? "Expired"
                              : invitation.status
                          }
                        />
                      </td>
                      <td>{formatDate(invitation.expires_at)}</td>
                      <td>
                        {active ? (
                          <InvitationActions invitation={invitation} />
                        ) : (
                          <span className="subtle">No pending action</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <div className="context-note">
        <Mail size={18} />
        <p>
          Clinician invitations open the clinical app; administrator invitations
          open the organization app. Email submission confirms provider
          acceptance, rather than delivery to an inbox.
        </p>
      </div>
    </>
  );
}
