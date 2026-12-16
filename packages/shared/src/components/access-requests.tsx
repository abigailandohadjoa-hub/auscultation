"use client";
// Patient access requests, as both apps show them. Patients appear by number and
// initials only; the decision, its time limit and every review are logged by the
// database.
import { useState } from "react";
import { Siren } from "lucide-react";
import type { PatientAccessRequest } from "../lib/model";
import {
  accessDurations,
  decidePatientAccess,
  endPatientAccess,
} from "../lib/patient-access";
import { errorMessage } from "../lib/errors";
import { FieldError } from "./field-error";
import { useWorkspace } from "./workspace-context";

const statusDisplay: Record<
  PatientAccessRequest["status"],
  { label: string; tone: string }
> = {
  requested: { label: "Waiting for decision", tone: "amber" },
  approved: { label: "Access open", tone: "green" },
  denied: { label: "Declined", tone: "red" },
  revoked: { label: "Ended", tone: "muted" },
  expired: { label: "Expired", tone: "muted" },
};

function when(value: string | null) {
  if (!value) return "";
  return new Date(value).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AccessStatus({ request }: { request: PatientAccessRequest }) {
  const display = statusDisplay[request.status];
  return (
    <span className={`status ${display.tone}`}>
      <span />
      {display.label}
    </span>
  );
}

function RequestItem({
  request,
  onChanged,
}: {
  request: PatientAccessRequest;
  onChanged: () => Promise<void>;
}) {
  const { notify } = useWorkspace();
  const [hours, setHours] = useState(24);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const act = async (work: () => Promise<void>, done: string) => {
    setBusy(true);
    setError("");
    try {
      await work();
      await onChanged();
      notify(done);
    } catch (failure) {
      setError(errorMessage(failure, "The request could not be updated."));
    } finally {
      setBusy(false);
    }
  };
  const open = request.status === "approved";
  const needsReview = request.emergency && !request.reviewed_at && request.can_decide;
  return (
    <article className="access-request">
      <div className="access-request-head">
        <strong>
          {request.emergency && (
            <Siren size={15} aria-label="Emergency access" className="access-flag" />
          )}{" "}
          Patient {request.patient_reference} · {request.patient_initials}
          {request.patient_department && ` · ${request.patient_department}`}
        </strong>
        <AccessStatus request={request} />
      </div>
      <p>
        {request.is_mine ? "You" : request.requester_name}
        {request.emergency ? " used emergency access: " : " asked: "}“{request.reason}”
      </p>
      <span className="meta">
        {when(request.created_at)}
        {open && request.expires_at && ` · open until ${when(request.expires_at)}`}
        {request.decided_by_name &&
          !request.emergency &&
          request.status !== "requested" &&
          ` · ${request.status === "denied" ? "declined" : "decided"} by ${request.decided_by_name}`}
        {request.decision_note && ` · “${request.decision_note}”`}
        {request.emergency &&
          (request.reviewed_at
            ? ` · reviewed ${when(request.reviewed_at)}`
            : " · not yet reviewed")}
      </span>
      {request.status === "requested" && request.can_decide && (
        <div className="access-request-actions">
          <label className="sr-only" htmlFor={`hours-${request.id}`}>
            Access lasts
          </label>
          <select
            id={`hours-${request.id}`}
            value={hours}
            disabled={busy}
            onChange={(event) => setHours(Number(event.target.value))}
          >
            {accessDurations.map((option) => (
              <option key={option.hours} value={option.hours}>
                For {option.label}
              </option>
            ))}
          </select>
          <input
            className="access-note"
            aria-label="Note to the requester (optional)"
            placeholder="Note (optional)"
            maxLength={500}
            value={note}
            disabled={busy}
            onChange={(event) => setNote(event.target.value)}
          />
          <button
            type="button"
            className="button primary"
            disabled={busy}
            onClick={() =>
              act(
                () => decidePatientAccess(request.id, true, hours, note),
                `Access approved for ${request.requester_name}.`,
              )
            }
          >
            Approve
          </button>
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={() =>
              act(
                () => decidePatientAccess(request.id, false, null, note),
                "Request declined.",
              )
            }
          >
            Decline
          </button>
        </div>
      )}
      {(needsReview ||
        (request.status === "requested" && request.is_mine) ||
        (open && (request.is_mine || request.can_decide))) && (
        <div className="access-request-actions">
          {needsReview && (
            <button
              type="button"
              className="button primary"
              disabled={busy}
              onClick={() =>
                act(() => endPatientAccess(request.id, true), "Emergency access reviewed.")
              }
            >
              Mark as reviewed
            </button>
          )}
          {request.status === "requested" && request.is_mine && (
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => act(() => endPatientAccess(request.id), "Request withdrawn.")}
            >
              Withdraw request
            </button>
          )}
          {open && (request.is_mine || request.can_decide) && (
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => act(() => endPatientAccess(request.id), "Access ended.")}
            >
              End access now
            </button>
          )}
        </div>
      )}
      <FieldError message={error} />
    </article>
  );
}

export function AccessRequestList({
  requests,
  onChanged,
}: {
  requests: PatientAccessRequest[];
  onChanged: () => Promise<void>;
}) {
  return (
    <div>
      {requests.map((request) => (
        <RequestItem key={request.id} request={request} onChanged={onChanged} />
      ))}
    </div>
  );
}
