"use client";
import { errorMessage } from "../../lib/errors";
import { usePendingAction } from "../use-pending-action";
import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useWorkspace } from "../workspace-context";
import { FieldError } from "../field-error";
import { SubmitButton } from "./submit-button";
import { saveTicket } from "../../lib/operations";
import type { SupportTicket } from "../../lib/model";

export function SupportTicketForm({ onClose }: { onClose: () => void }) {
  const { workspace, snapshot, reload, notify } = useWorkspace();
  const [busy, setBusy] = useState(false);
  usePendingAction(busy);
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        const values = new FormData(event.currentTarget);
        const now = new Date().toISOString();
        try {
          await saveTicket({
            id: crypto.randomUUID(),
            workspace_id: workspace.id,
            created_by: snapshot.user_id,
            subject: String(values.get("subject")).trim(),
            description: String(values.get("description")).trim(),
            category: values.get("category") as SupportTicket["category"],
            priority: values.get("priority") as SupportTicket["priority"],
            status: "Open",
            resolution: "",
            created_at: now,
            updated_at: now,
          });
          await reload();
          notify("Support ticket created.");
          onClose();
        } catch (failure) {
          setError(errorMessage(failure, "Ticket could not be saved."));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-fields">
        <label>
          Subject
          <input
            name="subject"
            required
            minLength={3}
            maxLength={150}
            placeholder="Briefly describe the issue"
          />
        </label>
        <div className="form-row">
          <label>
            Category
            <select name="category">
              {[
                "Device",
                "Recording",
                "Synchronization",
                "Account access",
                "Privacy",
                "Other",
              ].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label>
            Priority
            <select name="priority">
              <option>Normal</option>
              <option>High</option>
            </select>
          </label>
        </div>
        <label>
          What happened?
          <textarea
            name="description"
            required
            minLength={5}
            maxLength={5000}
            rows={5}
            placeholder="What were you doing? What did you expect, and what happened instead? Include the device or app version if known."
          />
        </label>
        <div className="form-note">
          <ShieldCheck size={18} />
          <span>
            Describe the issue and the steps that led to it. Keep patient names,
            recordings and clinical details out of the support report.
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
          label="Create support ticket"
          busyLabel="Creating support ticket…"
          intent="create"
        />
      </div>
    </form>
  );
}
