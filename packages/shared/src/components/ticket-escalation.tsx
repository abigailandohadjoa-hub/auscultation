"use client";

import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import type { SupportTicket } from "../lib/model";
import { escalateTicket } from "../lib/operations";
import { errorMessage } from "../lib/errors";
import { FieldError } from "./field-error";
import { useWorkspace } from "./workspace-context";

// Organization staff handle tickets first. An administrator can hand a ticket to the
// platform team; both sides then see the same history.
export function TicketEscalation({ ticket }: { ticket: SupportTicket }) {
  const { ticketEvents, canAdmin, reload, notify } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const events = ticketEvents.filter((event) => event.ticket_id === ticket.id);
  const withPlatform =
    ticket.escalation_status === "Escalated" ||
    ticket.escalation_status === "Investigating";
  const canEscalate =
    canAdmin && !withPlatform && ticket.status !== "Resolved";

  return (
    <div className="ticket-escalation">
      {ticket.escalation_status && ticket.escalation_status !== "Not escalated" && (
        <p className="escalation-state">
          <strong>Platform team:</strong> {ticket.escalation_status}
          {withPlatform ? ` · ${ticket.responsible_team}` : ""}
        </p>
      )}
      {events.length > 0 && (
        <ol className="timeline">
          {events.map((event) => (
            <li
              key={event.id}
              className={event.actor_side === "Platform" ? "platform" : ""}
            >
              <strong>
                {event.kind === "Escalated"
                  ? "Escalated to the platform team"
                  : event.kind === "Resolved"
                    ? "Resolved by the platform team"
                    : `${event.escalation_status} · ${event.responsible_team}`}
              </strong>
              <small>
                {event.actor_side === "Platform"
                  ? "HeartBeat platform team"
                  : event.actor_name}{" "}
                ·{" "}
                {new Date(event.created_at).toLocaleString("en-GB", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </small>
              <p>{event.note}</p>
            </li>
          ))}
        </ol>
      )}
      {canEscalate && !open && (
        <button
          type="button"
          className="text-button"
          onClick={() => setOpen(true)}
        >
          <ArrowUpRight size={16} />
          {ticket.escalation_status === "Resolved"
            ? "Escalate again"
            : "Escalate to platform team"}
        </button>
      )}
      {canEscalate && open && (
        <div className="escalate-form">
          <label>
            What does the platform team need to know?
            <textarea
              rows={3}
              maxLength={3000}
              value={reason}
              disabled={busy}
              onChange={(event) => setReason(event.target.value)}
              placeholder="What you tried, who is affected, and since when."
            />
          </label>
          <p className="helper">
            The platform team sees this ticket and your organization’s name. They
            cannot see patients or recordings.
          </p>
          <FieldError message={error} />
          <div className="row-actions">
            <button
              type="button"
              className="button primary"
              disabled={busy || reason.trim().length < 5}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await escalateTicket(ticket, reason);
                  await reload();
                  notify("Ticket escalated to the platform team.");
                  setOpen(false);
                  setReason("");
                } catch (failure) {
                  setError(errorMessage(failure, "Ticket could not be escalated."));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Escalating…" : "Escalate"}
            </button>
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
