"use client";
import { errorMessage } from "../../lib/errors";
import { usePendingAction } from "../use-pending-action";
import { useState } from "react";
import { useWorkspace } from "../workspace-context";
import { saveTicket } from "../../lib/operations";
import { formatDate, type SupportTicket } from "../../lib/model";
import { FieldError } from "../field-error";
import { SubmitButton } from "./submit-button";
import { Status } from "../ui";
import { TicketEscalation } from "../ticket-escalation";

export function TicketResolutionForm({
  ticket,
  onClose,
}: {
  ticket: SupportTicket;
  onClose: () => void;
}) {
  const { reload, notify } = useWorkspace();
  const [status, setStatus] = useState(ticket.status);
  const [resolution, setResolution] = useState(ticket.resolution);
  const [busy, setBusy] = useState(false);
  usePendingAction(busy);
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        try {
          await saveTicket({
            ...ticket,
            status,
            resolution: resolution.trim(),
            updated_at: new Date().toISOString(),
          });
          await reload();
          notify("Support ticket updated.");
          onClose();
        } catch (failure) {
          setError(errorMessage(failure, "Ticket could not be updated."));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="ticket-original">
        <div>
          <Status value={ticket.status} />
          <span>
            {ticket.category} · {ticket.priority} priority ·{" "}
            {formatDate(ticket.created_at)}
          </span>
        </div>
        <p>{ticket.description}</p>
      </div>
      <TicketEscalation ticket={ticket} />
      <div className="form-fields">
        <label>
          Status
          <select
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as SupportTicket["status"])
            }
          >
            <option>Open</option>
            <option>In progress</option>
            <option>Resolved</option>
          </select>
        </label>
        <label>
          Resolution or progress note
          <textarea
            rows={4}
            value={resolution}
            onChange={(event) => setResolution(event.target.value)}
            maxLength={3000}
            required={status === "Resolved"}
            placeholder="Document the investigation, workaround or verified resolution."
          />
        </label>
        <FieldError message={error} />
      </div>
      <div className="dialog-footer">
        <button
          type="button"
          className="button secondary"
          disabled={busy}
          onClick={onClose}
        >
          Close
        </button>
        <SubmitButton
          busy={busy}
          label="Save ticket update"
          busyLabel="Saving ticket update…"
          intent="save"
        />
      </div>
    </form>
  );
}
