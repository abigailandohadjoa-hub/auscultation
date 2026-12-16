"use client";
import { errorMessage } from "../../lib/errors";
import { usePendingAction } from "../use-pending-action";
import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useWorkspace } from "../workspace-context";
import { FieldError } from "../field-error";
import { SubmitButton } from "./submit-button";
import { createReferral } from "../../lib/operations";
import type { Referral } from "../../lib/model";

export function ReferralForm({ onClose }: { onClose: () => void }) {
  const {
    snapshot,
    workspace,
    exams,
    members,
    patientForExam,
    reload,
    notify,
  } = useWorkspace();
  const [busy, setBusy] = useState(false);
  usePendingAction(busy);
  const [error, setError] = useState("");
  const signed = exams.filter((exam) => exam.status === "Signed");
  const recipients = members.filter(
    (member) =>
      member.user_id !== snapshot.user_id &&
      member.role !== "admin" &&
      member.status !== "inactive",
  );
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        const values = new FormData(event.currentTarget);
        const now = new Date().toISOString();
        try {
          await createReferral({
            id: crypto.randomUUID(),
            workspace_id: workspace.id,
            exam_id: String(values.get("exam")),
            recipient_id: String(values.get("recipient")),
            created_by: snapshot.user_id,
            reason: String(values.get("reason")).trim(),
            priority: values.get("priority") as Referral["priority"],
            disclosure_authorized: values.get("authorized") === "on",
            status: "Awaiting review",
            response: "",
            created_at: now,
            updated_at: now,
          });
          await reload();
          notify("Referral created for the selected clinician.");
          onClose();
        } catch (failure) {
          setError(errorMessage(failure, "Referral could not be created."));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-fields">
        <label>
          Signed examination
          <select name="exam" required defaultValue="">
            <option value="" disabled>
              Select an examination
            </option>
            {signed.map((exam) => (
              <option key={exam.id} value={exam.id}>
                {patientForExam(exam)?.full_name} · {exam.mode}
              </option>
            ))}
          </select>
        </label>
        <label>
          Reviewing clinician
          <select name="recipient" required defaultValue="">
            <option value="" disabled>
              Select a clinician in this workspace
            </option>
            {recipients.map((member) => (
              <option value={member.user_id || ""} key={member.id}>
                {member.display_name} · {member.department}
              </option>
            ))}
          </select>
        </label>
        <label>
          Priority
          <select name="priority">
            <option>Routine</option>
            <option>Urgent</option>
          </select>
        </label>
        <label>
          Reason for referral
          <textarea
            name="reason"
            required
            maxLength={3000}
            rows={4}
            placeholder="Explain the question for the reviewing clinician and the context they need."
          />
        </label>
        <label className="checkbox-label">
          <input name="authorized" type="checkbox" required />
          <span>
            I confirm sharing this examination with the selected clinician is
            authorized.
          </span>
        </label>
        <div className="form-note">
          <ShieldCheck size={18} />
          <span>
            You can refer examinations only to clinicians in your organization.
          </span>
        </div>
        {!recipients.length && (
          <p className="helper">
            Invite another clinician to this workspace before creating a
            referral.
          </p>
        )}
        <FieldError message={error} />
      </div>
      <div className="dialog-footer">
        <button
          type="button"
          className="button secondary"
          onClick={onClose}
          disabled={busy}
        >
          Cancel
        </button>
        <SubmitButton
          busy={busy}
          label="Create referral"
          busyLabel="Creating referral…"
          intent="create"
          disabled={!signed.length || !recipients.length}
        />
      </div>
    </form>
  );
}
