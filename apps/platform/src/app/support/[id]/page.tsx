"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Empty, Status } from "@heartbeat/shared/components/ui";
import { FieldError } from "@heartbeat/shared/components/field-error";
import { errorMessage } from "@heartbeat/shared/lib/errors";
import type {
  EscalationStatus,
  ResponsibleTeam,
} from "@heartbeat/shared/lib/model";
import {
  PlatformHeading,
  RoleRequired,
  usePlatform,
  usePlatformData,
} from "../../../components/platform-layout";
import {
  dateTime,
  hasRole,
  loadQueue,
  loadTicketEvents,
  updateTicket,
} from "../../../lib/platform";

export default function TicketPage() {
  const { id } = useParams<{ id: string }>();
  const { access, refresh, notify, setBusy: setShellBusy } = usePlatform();
  const allowed = hasRole(access, "support", "infrastructure", "analysis_governance");
  const queue = usePlatformData(() => (allowed ? loadQueue() : Promise.resolve([])));
  const events = usePlatformData(
    () => (allowed ? loadTicketEvents(id) : Promise.resolve([])),
    [id],
  );
  const ticket = queue.data?.find((item) => item.id === id);
  const [status, setStatus] = useState<Exclude<EscalationStatus, "Not escalated">>(
    "Investigating",
  );
  const [team, setTeam] = useState<ResponsibleTeam>("Platform support");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [seeded, setSeeded] = useState("");

  if (!allowed)
    return <RoleRequired roles={["support", "infrastructure", "analysis_governance"]} />;
  if (queue.data && !ticket)
    return (
      <section className="panel">
        <Empty title="Ticket not found">
          Only escalated tickets are visible to the platform team.
        </Empty>
      </section>
    );
  if (!ticket) return <FieldError message={queue.error} />;
  // Start the form from the ticket's current state the first time it loads.
  if (seeded !== ticket.id) {
    setSeeded(ticket.id);
    setStatus(
      ticket.escalation_status === "Escalated"
        ? "Investigating"
        : (ticket.escalation_status as typeof status),
    );
    if (ticket.responsible_team !== "Organization") setTeam(ticket.responsible_team);
  }
  const closed = ticket.escalation_status === "Resolved";

  return (
    <>
      <PlatformHeading title={ticket.subject} description={ticket.workspace_name}>
        <Status value={ticket.escalation_status} />
      </PlatformHeading>
      <div className="platform-columns">
        <section className="panel">
          <div className="section-title">
            <h2>Ticket</h2>
          </div>
          <dl className="platform-facts">
            <div>
              <dt>Organization</dt>
              <dd>
                <Link href={`/organizations/${ticket.workspace_id}`}>
                  {ticket.workspace_name}
                </Link>
              </dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>{ticket.category}</dd>
            </div>
            <div>
              <dt>Priority</dt>
              <dd>
                <Status value={ticket.priority} />
              </dd>
            </div>
            <div>
              <dt>Responsible team</dt>
              <dd>{ticket.responsible_team}</dd>
            </div>
            <div>
              <dt>Opened</dt>
              <dd>{dateTime(ticket.created_at)}</dd>
            </div>
            <div>
              <dt>Escalated</dt>
              <dd>{dateTime(ticket.escalated_at)}</dd>
            </div>
          </dl>
          <div className="review-current">
            <small>What the organization reported</small>
            <p>{ticket.description}</p>
          </div>
        </section>
        <section className="panel">
          <div className="section-title">
            <h2>History</h2>
          </div>
          <FieldError message={events.error} />
          {events.data?.length ? (
            <ol className="timeline">
              {events.data.map((event) => (
                <li
                  key={event.id}
                  className={event.actor_side === "Platform" ? "platform" : ""}
                >
                  <strong>
                    {event.kind === "Escalated"
                      ? "Escalated by the organization"
                      : event.kind === "Resolved"
                        ? "Resolved"
                        : `${event.escalation_status} · ${event.responsible_team}`}
                  </strong>
                  <small>
                    {event.actor_name}
                    {event.actor_side === "Organization" ? " (organization)" : ""} ·{" "}
                    {dateTime(event.created_at)}
                  </small>
                  <p>{event.note}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="platform-quiet">No updates yet.</p>
          )}
        </section>
        {!closed && (
          <section className="panel">
            <div className="section-title">
              <h2>Post an update</h2>
            </div>
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                setBusy(true);
                setShellBusy(true);
                setError("");
                try {
                  await updateTicket(ticket.id, status, team, note);
                  notify(
                    status === "Resolved"
                      ? "Ticket resolved and returned to the organization."
                      : "Update posted.",
                  );
                  setNote("");
                  refresh();
                } catch (failure) {
                  setError(errorMessage(failure, "The update could not be posted."));
                } finally {
                  setBusy(false);
                  setShellBusy(false);
                }
              }}
            >
              <div className="form-fields">
                <label>
                  Status
                  <select
                    value={status}
                    disabled={busy}
                    onChange={(event) => setStatus(event.target.value as typeof status)}
                  >
                    <option>Escalated</option>
                    <option>Investigating</option>
                    <option>Resolved</option>
                  </select>
                </label>
                {status !== "Resolved" && (
                  <label>
                    Responsible team
                    <select
                      value={team}
                      disabled={busy}
                      onChange={(event) =>
                        setTeam(event.target.value as ResponsibleTeam)
                      }
                    >
                      <option>Platform support</option>
                      <option>Infrastructure</option>
                      <option>Clinical analysis</option>
                    </select>
                  </label>
                )}
                <label>
                  Note to the organization
                  <textarea
                    rows={4}
                    required
                    maxLength={3000}
                    value={note}
                    disabled={busy}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder={
                      status === "Resolved"
                        ? "What was wrong and what fixed it."
                        : "What you are checking and when they will hear next."
                    }
                  />
                </label>
                <p className="helper">
                  The organization sees this note and the HeartBeat platform team
                  as its author.
                </p>
                <FieldError message={error} />
              </div>
              <div className="dialog-footer">
                <button
                  className="button primary"
                  disabled={busy || note.trim().length < 3}
                >
                  {busy
                    ? "Posting…"
                    : status === "Resolved"
                      ? "Resolve ticket"
                      : "Post update"}
                </button>
              </div>
            </form>
          </section>
        )}
      </div>
    </>
  );
}
