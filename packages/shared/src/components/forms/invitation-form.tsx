"use client";
import { errorMessage } from "../../lib/errors";
import { usePendingAction } from "../use-pending-action";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import type { ClinicalAccess, Invitation, Organization, Snapshot } from "../../lib/model";
import { accessLevels } from "../../lib/patient-access";
import { createInvitation } from "../../lib/repository";
import { useWorkspace } from "../workspace-context";
import { FieldError } from "../field-error";
import { SubmitButton } from "./submit-button";

export function InvitationForm({
  workspace,
  existing,
  onSaved,
  onClose,
}: {
  workspace: Organization;
  existing: Snapshot["members"];
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const { membership } = useWorkspace();
  const [busy, setBusy] = useState(false);
  usePendingAction(busy);
  const [error, setError] = useState("");
  const [role, setRole] = useState<"admin" | "clinician">("clinician");
  const [access, setAccess] = useState<ClinicalAccess>("organization");
  // A practitioner's own workspace has one clinician; access levels apply to organizations.
  const showAccess = role === "clinician" && workspace.kind === "hospital";
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        const data = new FormData(event.currentTarget);
        const email = String(data.get("email")).trim().toLowerCase();
        if (
          existing.some(
            (member) =>
              member.workspace_id === workspace.id &&
              member.email.toLowerCase() === email,
          )
        ) {
          setError("This person is already a member of this workspace.");
          setBusy(false);
          return;
        }
        const invitation: Invitation = {
          id: crypto.randomUUID(),
          workspace_id: workspace.id,
          email,
          department: String(data.get("department")).trim(),
          role,
          clinical_access: showAccess ? access : "organization",
          status: "pending",
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
        };
        try {
          await createInvitation(invitation);
          await onSaved();
          onClose();
        } catch (failure) {
          setError(errorMessage(failure, "Invitation could not be created."));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-fields">
        <label>
          Email address
          <input
            type="email"
            name="email"
            autoFocus
            required
            placeholder="Their work email address"
          />
        </label>
        <div className="form-row">
          <label>
            Role
            <select
              name="role"
              value={role}
              onChange={(event) => setRole(event.target.value as "admin" | "clinician")}
            >
              <option value="clinician">Clinician</option>
              {membership?.role === "owner" && (
                <option value="admin">Organization admin</option>
              )}
            </select>
          </label>
          <label>
            Department
            <input
              name="department"
              required
              placeholder="Department they will work in"
              maxLength={80}
            />
          </label>
        </div>
        {showAccess && (
          <fieldset className="access-choice">
            <legend>Patient access</legend>
            {accessLevels.map((level) => (
              <label key={level.value} className="access-option">
                <input
                  type="radio"
                  name="access"
                  value={level.value}
                  checked={access === level.value}
                  onChange={() => setAccess(level.value)}
                />
                <span>
                  <strong>{level.label}</strong>
                  <small>{level.description}</small>
                </span>
              </label>
            ))}
            <small className="field-hint">
              They can ask for access to any other patient. You or their head of
              department approve each request for a set time.
            </small>
          </fieldset>
        )}
        {role === "admin" && (
          <small className="field-hint">
            Administrators manage people, devices and policies. They cannot open
            patient records.
          </small>
        )}
        <div className="form-note">
          <ShieldCheck size={18} />
          <span>
            Invitations expire after 7 days. Share the invitation link with the
            intended recipient.
          </span>
        </div>
        <FieldError message={error} />
      </div>
      <div className="dialog-footer">
        <button
          type="button"
          className="button secondary"
          disabled={busy}
          onClick={onClose}
        >
          Cancel
        </button>
        <SubmitButton
          busy={busy}
          label="Create invitation"
          busyLabel="Creating invitation…"
          intent="create"
        />
      </div>
    </form>
  );
}
