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
  loadReleases,
  saveRelease,
  type Release,
  type ReleaseStatus,
} from "../../lib/platform";

// A release is planned with a rollback plan, approved by a second person, then
// released. A released version can be rolled back with a reason.
const nextSteps: Record<ReleaseStatus, ReleaseStatus[]> = {
  Planned: ["Approved"],
  Approved: ["Released"],
  Released: ["Rolled back"],
  "Rolled back": [],
};

const stepLabel: Record<ReleaseStatus, string> = {
  Planned: "Save plan",
  Approved: "Approve",
  Released: "Mark released",
  "Rolled back": "Record rollback",
};

export default function ReleasesPage() {
  const { access } = usePlatform();
  const canEdit = hasRole(access, "infrastructure");
  const { data, error } = usePlatformData(loadReleases);
  const [planning, setPlanning] = useState(false);
  const [acting, setActing] = useState<{ release: Release; status: ReleaseStatus } | null>(null);
  return (
    <>
      <PlatformHeading
        title="Releases"
        description="Every change to the live service: what it is, who approved it and how to undo it."
      >
        {canEdit && (
          <button className="button primary" onClick={() => setPlanning(true)}>
            <Plus size={17} />
            Plan release
          </button>
        )}
      </PlatformHeading>
      <FieldError message={error} />
      <section className="panel">
        {data && !data.length ? (
          <Empty title="No releases recorded">
            Plan a release before changing the live service.
          </Empty>
        ) : (
          <div className="incident-list">
            {(data ?? []).map((release) => (
              <article className="incident-card" key={release.id}>
                <div className="incident-top">
                  <div>
                    <strong>Version {release.version}</strong>
                    <small>
                      Planned by {release.created_by_name}
                      {release.approved_by_name
                        ? ` · approved by ${release.approved_by_name}`
                        : ""}
                      {release.released_at
                        ? ` · released ${dateTime(release.released_at)}`
                        : ""}
                    </small>
                  </div>
                  <Status value={release.status} />
                </div>
                <p>{release.summary}</p>
                <small>Rollback plan: {release.rollback_plan}</small>
                {canEdit && nextSteps[release.status].length > 0 && (
                  <div className="row-actions">
                    {nextSteps[release.status].map((status) => {
                      const ownRelease =
                        status === "Approved" &&
                        release.created_by_name === access.display_name;
                      return (
                        <button
                          key={status}
                          className="text-button"
                          disabled={ownRelease}
                          title={
                            ownRelease
                              ? "Someone other than the author must approve"
                              : undefined
                          }
                          onClick={() => setActing({ release, status })}
                        >
                          {stepLabel[status]}
                        </button>
                      );
                    })}
                  </div>
                )}
                {release.events.length > 0 && (
                  <ol className="timeline">
                    {release.events.map((event) => (
                      <li key={event.id} className="platform">
                        <strong>{event.status}</strong>
                        <small>
                          {event.actor_name} · {dateTime(event.created_at)}
                        </small>
                        {event.note && <p>{event.note}</p>}
                      </li>
                    ))}
                  </ol>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
      {planning && <PlanDialog onClose={() => setPlanning(false)} />}
      {acting && (
        <StepDialog
          release={acting.release}
          status={acting.status}
          onClose={() => setActing(null)}
        />
      )}
    </>
  );
}

function PlanDialog({ onClose }: { onClose: () => void }) {
  const { refresh, notify, setBusy: setShellBusy } = usePlatform();
  const [draft, setDraft] = useState({
    id: crypto.randomUUID(),
    version: "",
    summary: "",
    rollback_plan: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog
      busy={busy}
      title="Plan a release"
      subtitle="Someone else on the infrastructure team approves it before it goes live."
      onClose={onClose}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setShellBusy(true);
          setError("");
          try {
            await saveRelease(draft, "Planned", "");
            notify("Release planned.");
            refresh();
            onClose();
          } catch (failure) {
            setError(errorMessage(failure, "The release could not be saved."));
          } finally {
            setBusy(false);
            setShellBusy(false);
          }
        }}
      >
        <div className="form-fields">
          <label>
            Version
            <input
              required
              maxLength={40}
              value={draft.version}
              disabled={busy}
              placeholder="Version number"
              onChange={(event) => setDraft({ ...draft, version: event.target.value })}
            />
          </label>
          <label>
            What changes
            <textarea
              rows={3}
              required
              minLength={5}
              maxLength={2000}
              value={draft.summary}
              disabled={busy}
              placeholder="Features, fixes and any database migrations."
              onChange={(event) => setDraft({ ...draft, summary: event.target.value })}
            />
          </label>
          <label>
            Rollback plan
            <textarea
              rows={3}
              required
              minLength={5}
              maxLength={2000}
              value={draft.rollback_plan}
              disabled={busy}
              placeholder="How to return to the previous version if something goes wrong."
              onChange={(event) =>
                setDraft({ ...draft, rollback_plan: event.target.value })
              }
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
            {busy ? "Saving…" : "Plan release"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function StepDialog({
  release,
  status,
  onClose,
}: {
  release: Release;
  status: ReleaseStatus;
  onClose: () => void;
}) {
  const { refresh, notify, setBusy: setShellBusy } = usePlatform();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const rollback = status === "Rolled back";
  return (
    <Dialog
      busy={busy}
      title={`${stepLabel[status]} · ${release.version}`}
      subtitle={release.summary}
      onClose={onClose}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setShellBusy(true);
          setError("");
          try {
            await saveRelease(release, status, note);
            notify(`Release ${status.toLowerCase()}.`);
            refresh();
            onClose();
          } catch (failure) {
            setError(errorMessage(failure, "The release could not be updated."));
          } finally {
            setBusy(false);
            setShellBusy(false);
          }
        }}
      >
        <div className="form-fields">
          {status === "Approved" && (
            <p className="form-note">
              Rollback plan: {release.rollback_plan}
            </p>
          )}
          <label>
            {rollback ? "Why was it rolled back?" : "Note (optional)"}
            <textarea
              rows={3}
              required={rollback}
              minLength={rollback ? 5 : undefined}
              maxLength={2000}
              value={note}
              disabled={busy}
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
          <button className={`button ${rollback ? "danger" : "primary"}`} disabled={busy}>
            {busy ? "Saving…" : stepLabel[status]}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
