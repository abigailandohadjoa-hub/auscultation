"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Dialog, Empty, Status } from "@heartbeat/shared/components/ui";
import { FieldError } from "@heartbeat/shared/components/field-error";
import { errorMessage } from "@heartbeat/shared/lib/errors";
import {
  PlatformHeading,
  usePlatform,
  usePlatformData,
} from "../../components/platform-layout";
import {
  dateTime,
  hasRole,
  loadIncidents,
  saveIncident,
  timeAgo,
  type Incident,
  type IncidentSeverity,
  type IncidentStatus,
} from "../../lib/platform";

export default function IncidentsPage() {
  const { access } = usePlatform();
  const canEdit = hasRole(access, "infrastructure", "support");
  const { data, error } = usePlatformData(loadIncidents);
  const [editing, setEditing] = useState<Incident | "new" | null>(null);
  const open = (data ?? []).filter((item) => item.status !== "Resolved");
  const closed = (data ?? []).filter((item) => item.status === "Resolved");
  return (
    <>
      <PlatformHeading
        title="Incidents"
        description="While an incident is open, its message is shown at the top of the clinician and organization apps."
      >
        {canEdit && (
          <button className="button primary" onClick={() => setEditing("new")}>
            <Plus size={17} />
            Open incident
          </button>
        )}
      </PlatformHeading>
      <FieldError message={error} />
      <section className="panel">
        <div className="section-title">
          <h2>Open</h2>
        </div>
        {data && !open.length ? (
          <Empty title="No open incidents">
            Users see no service notice.
          </Empty>
        ) : (
          <div className="incident-list">
            {open.map((incident) => (
              <IncidentCard
                key={incident.id}
                incident={incident}
                onEdit={canEdit ? () => setEditing(incident) : undefined}
              />
            ))}
          </div>
        )}
      </section>
      {closed.length > 0 && (
        <section className="panel">
          <div className="section-title">
            <h2>Resolved</h2>
          </div>
          <div className="incident-list">
            {closed.slice(0, 20).map((incident) => (
              <IncidentCard key={incident.id} incident={incident} />
            ))}
          </div>
        </section>
      )}
      {editing && (
        <IncidentDialog
          incident={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function IncidentCard({
  incident,
  onEdit,
}: {
  incident: Incident;
  onEdit?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <article className="incident-card">
      <div className="incident-top">
        <div>
          <strong>{incident.title}</strong>
          <small>
            Started {dateTime(incident.started_at)}
            {incident.resolved_at
              ? ` · resolved ${dateTime(incident.resolved_at)}`
              : ` · updated ${timeAgo(incident.updated_at)}`}
          </small>
        </div>
        <div className="incident-badges">
          <Status value={incident.severity} />
          <Status value={incident.status} />
        </div>
      </div>
      <p className="incident-message">“{incident.public_message}”</p>
      {incident.affected && <small>Affected: {incident.affected}</small>}
      <div className="row-actions">
        <button
          type="button"
          className="text-button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Hide" : "Show"} updates ({incident.updates.length})
        </button>
        {onEdit && (
          <button type="button" className="text-button" onClick={onEdit}>
            Post update
          </button>
        )}
      </div>
      {expanded && (
        <ol className="timeline">
          {incident.updates.map((update) => (
            <li key={update.id} className="platform">
              <strong>{update.status}</strong>
              <small>
                {update.actor_name} · {dateTime(update.created_at)}
              </small>
              <p>{update.note}</p>
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}

function IncidentDialog({
  incident,
  onClose,
}: {
  incident: Incident | null;
  onClose: () => void;
}) {
  const { refresh, notify, setBusy: setShellBusy } = usePlatform();
  const [draft, setDraft] = useState({
    id: incident?.id ?? crypto.randomUUID(),
    title: incident?.title ?? "",
    severity: incident?.severity ?? ("Minor" as IncidentSeverity),
    status: incident?.status ?? ("Investigating" as IncidentStatus),
    affected: incident?.affected ?? "",
    public_message: incident?.public_message ?? "",
  });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog
      busy={busy}
      title={incident ? "Update incident" : "Open an incident"}
      subtitle="The message is shown to every clinician and administrator until the incident is resolved."
      onClose={onClose}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setShellBusy(true);
          setError("");
          try {
            await saveIncident(draft, note);
            notify(
              draft.status === "Resolved"
                ? "Incident resolved. The notice is gone."
                : incident
                  ? "Incident updated."
                  : "Incident opened. Users now see the notice.",
            );
            refresh();
            onClose();
          } catch (failure) {
            setError(errorMessage(failure, "The incident could not be saved."));
          } finally {
            setBusy(false);
            setShellBusy(false);
          }
        }}
      >
        <div className="form-fields">
          <label>
            Title
            <input
              required
              minLength={3}
              maxLength={150}
              value={draft.title}
              disabled={busy}
              placeholder="Short description of the problem"
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            />
          </label>
          <div className="form-row">
            <label>
              Severity
              <select
                value={draft.severity}
                disabled={busy}
                onChange={(event) =>
                  setDraft({ ...draft, severity: event.target.value as IncidentSeverity })
                }
              >
                <option>Minor</option>
                <option>Major</option>
                <option>Critical</option>
              </select>
            </label>
            <label>
              Status
              <select
                value={draft.status}
                disabled={busy}
                onChange={(event) =>
                  setDraft({ ...draft, status: event.target.value as IncidentStatus })
                }
              >
                <option>Investigating</option>
                <option>Identified</option>
                <option>Monitoring</option>
                <option>Resolved</option>
              </select>
            </label>
          </div>
          <label>
            What is affected (internal)
            <input
              maxLength={500}
              value={draft.affected}
              disabled={busy}
              placeholder="Features and organizations affected"
              onChange={(event) => setDraft({ ...draft, affected: event.target.value })}
            />
          </label>
          <label>
            Message users see
            <textarea
              rows={3}
              required
              minLength={5}
              maxLength={1000}
              value={draft.public_message}
              disabled={busy}
              placeholder="Plain language: what people will notice and what to do."
              onChange={(event) =>
                setDraft({ ...draft, public_message: event.target.value })
              }
            />
          </label>
          <label>
            Update note (internal)
            <input
              required
              minLength={3}
              maxLength={1000}
              value={note}
              disabled={busy}
              placeholder="What changed since the last update"
              onChange={(event) => setNote(event.target.value)}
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
            Cancel
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? "Saving…" : incident ? "Save update" : "Open incident"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
