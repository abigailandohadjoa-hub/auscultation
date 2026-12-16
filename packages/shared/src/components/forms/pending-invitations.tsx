"use client";

import { useState } from "react";
import { ChevronRight, Building2, LoaderCircle } from "lucide-react";
import type { Area, PendingInvitation } from "../../lib/model";
import { applicationUrl } from "../../lib/app-links";
import { errorMessage } from "../../lib/errors";
import { supabase } from "../../lib/supabase";
import { AuthFrame } from "./auth-frame";

// Shown after sign-in to an account that has no workspace yet but has been invited
// to one, so joining never depends on the invitation email or link arriving.
export function PendingInvitations({
  area,
  invitations,
  onAccepted,
  onSetUpOwn,
}: {
  area: Area;
  invitations: PendingInvitation[];
  onAccepted: () => Promise<void>;
  onSetUpOwn: () => void;
}) {
  const [accepting, setAccepting] = useState("");
  const [error, setError] = useState("");
  const single = invitations.length === 1 ? invitations[0] : null;

  const accept = async (invitation: PendingInvitation) => {
    // Administrators work in the organization app and clinicians in the clinician app.
    const home = invitation.role === "admin" ? "organization" : "clinician";
    setAccepting(invitation.id);
    setError("");
    try {
      const result = await supabase!.rpc("accept_invitation", {
        invitation_id: invitation.id,
      });
      if (result.error) throw result.error;
      if (home !== area) {
        window.location.href = applicationUrl(home);
        return;
      }
      await onAccepted();
    } catch (failure) {
      setError(errorMessage(failure, "Invitation could not be accepted."));
      setAccepting("");
    }
  };

  return (
    <AuthFrame
      title={single ? `Join ${single.workspace_name}` : "Join your team"}
      description={
        single
          ? `You’ve been invited as ${roleLabel(single.role)}${single.department ? ` in ${single.department}` : ""}.`
          : "You’ve been invited to more than one organization. Choose one to join."
      }
      eyebrow="Team invitation"
    >
      <div className="form-fields">
        {error && (
          <p role="alert" className="inline-error">
            {error}
          </p>
        )}
        {!single && (
          <ul className="pending-invitation-list">
            {invitations.map((invitation) => (
              <li key={invitation.id}>
                <Building2 size={20} aria-hidden="true" />
                <span>
                  <strong>{invitation.workspace_name}</strong>
                  <small>
                    {roleLabel(invitation.role, true)}
                    {invitation.department ? ` · ${invitation.department}` : ""}
                  </small>
                </span>
                <button
                  type="button"
                  className="button primary"
                  disabled={Boolean(accepting)}
                  aria-busy={accepting === invitation.id}
                  onClick={() => accept(invitation)}
                >
                  {accepting === invitation.id ? "Joining…" : "Join"}
                </button>
              </li>
            ))}
          </ul>
        )}
        {single && (
          <button
            type="button"
            className="button primary"
            disabled={Boolean(accepting)}
            aria-busy={Boolean(accepting)}
            onClick={() => accept(single)}
          >
            {accepting ? "Joining…" : "Accept invitation"}
            {accepting ? (
              <LoaderCircle size={18} className="spin" aria-hidden="true" />
            ) : (
              <ChevronRight size={18} aria-hidden="true" />
            )}
          </button>
        )}
        <button
          type="button"
          className="button secondary"
          disabled={Boolean(accepting)}
          onClick={async () => {
            await supabase?.auth.signOut();
          }}
        >
          Use a different account
        </button>
        {area === "clinician" && (
          <button
            type="button"
            className="text-button"
            disabled={Boolean(accepting)}
            onClick={onSetUpOwn}
          >
            Set up my own practice instead
          </button>
        )}
      </div>
    </AuthFrame>
  );
}

function roleLabel(role: PendingInvitation["role"], capital = false) {
  const label = role === "admin" ? "an administrator" : "a clinician";
  if (!capital) return label;
  return role === "admin" ? "Administrator" : "Clinician";
}
