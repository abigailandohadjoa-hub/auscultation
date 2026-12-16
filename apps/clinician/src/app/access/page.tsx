"use client";

import { useState } from "react";
import Link from "next/link";
import { KeyRound, Search, Siren } from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { Empty } from "@heartbeat/shared/components/ui";
import { FieldError } from "@heartbeat/shared/components/field-error";
import { AccessRequestList } from "@heartbeat/shared/components/access-requests";
import { useAccessRequests } from "@heartbeat/shared/lib/use-access-requests";
import {
  accessLabel,
  findPatientForAccess,
  requestPatientAccess,
} from "@heartbeat/shared/lib/patient-access";
import { errorMessage } from "@heartbeat/shared/lib/errors";
import type { PatientLookup } from "@heartbeat/shared/lib/model";

// A clinician asks for access to a patient outside their access level. The patient
// is found by exact patient number, so the directory cannot be browsed.
function RequestAccess({ onRequested }: { onRequested: () => Promise<void> }) {
  const { workspace, reload, notify } = useWorkspace();
  const [reference, setReference] = useState("");
  const [found, setFound] = useState<PatientLookup | null | undefined>(undefined);
  const [reason, setReason] = useState("");
  const [emergency, setEmergency] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <section className="panel">
      <div className="section-title">
        <h2>Ask for access to a patient</h2>
      </div>
      <form
        className="form-fields"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            setFound(await findPatientForAccess(workspace.id, reference));
            setReason("");
            setEmergency(false);
          } catch (failure) {
            setError(errorMessage(failure, "The patient could not be looked up."));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="access-lookup">
          <label>
            Patient number
            <input
              value={reference}
              onChange={(event) => {
                setReference(event.target.value);
                setFound(undefined);
              }}
              autoComplete="off"
              maxLength={60}
              placeholder="Exactly as on the patient’s record"
            />
          </label>
          <button type="submit" className="button secondary" disabled={busy || !reference.trim()}>
            <Search size={16} aria-hidden="true" />
            Find
          </button>
        </div>
        {found === null && (
          <small className="field-hint">
            No patient in {workspace.name} has that number. Check it and try again.
          </small>
        )}
      </form>
      {found && (
        <div className="access-result">
          <strong>
            Patient {found.reference} · {found.initials} · born {found.birth_year}
            {found.department && ` · ${found.department}`}
          </strong>
          {found.has_access ? (
            <span>
              You can already open this patient.{" "}
              <Link href={`/patients/${found.id}`}>Open the record</Link>
            </span>
          ) : found.pending_request ? (
            <span>Your request is waiting for a decision.</span>
          ) : (
            <form
              className="form-fields"
              onSubmit={async (event) => {
                event.preventDefault();
                setBusy(true);
                setError("");
                try {
                  await requestPatientAccess(found.id, reason, emergency);
                  await Promise.all([onRequested(), emergency ? reload() : Promise.resolve()]);
                  notify(
                    emergency
                      ? "Emergency access open for 12 hours. It will be reviewed."
                      : "Request sent. You’ll see the decision here.",
                  );
                  setFound(undefined);
                  setReference("");
                } catch (failure) {
                  setError(errorMessage(failure, "The request could not be sent."));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                Why you need access
                <textarea
                  required
                  minLength={10}
                  maxLength={1000}
                  rows={3}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="For example, the clinical reason and your role in the patient’s care"
                />
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={emergency}
                  onChange={(event) => setEmergency(event.target.checked)}
                />
                <span>
                  <strong>This is an emergency.</strong> Open the record now for 12
                  hours. Your administrator and head of department will review it.
                </span>
              </label>
              <button type="submit" className="button primary" disabled={busy}>
                {emergency ? <Siren size={16} aria-hidden="true" /> : <KeyRound size={16} aria-hidden="true" />}
                {busy ? "Sending…" : emergency ? "Open in an emergency" : "Send request"}
              </button>
            </form>
          )}
        </div>
      )}
      <FieldError message={error} />
    </section>
  );
}

export default function AccessPage() {
  const { workspace, membership } = useWorkspace();
  const { requests, error, reload, loading } = useAccessRequests();

  if (workspace.kind !== "hospital")
    return (
      <section className="panel">
        <Empty title="Every patient here is yours">
          Patient access requests are for organizations with more than one clinician.
        </Empty>
      </section>
    );

  const toDecide = (requests ?? []).filter(
    (request) =>
      !request.is_mine &&
      (request.status === "requested" || (request.emergency && !request.reviewed_at)),
  );
  const mine = (requests ?? []).filter((request) => request.is_mine);

  return (
    <>
      <PageHeading
        title="Patient access"
        description={`You can open ${accessLabel(membership?.clinical_access).toLowerCase()}${
          membership?.clinical_access === "department" && membership.department
            ? ` (${membership.department})`
            : ""
        }, and any patient you register or examine. Ask here for anyone else.`}
        action="none"
      />
      <FieldError message={error} />
      {requests === null ? (
        <section className="panel">
          <Empty title="Not available yet">
            Your organization’s database needs the latest update before access
            requests can be used.
          </Empty>
        </section>
      ) : (
        <>
          <RequestAccess onRequested={reload} />
          {toDecide.length > 0 && (
            <section className="panel">
              <div className="section-title">
                <h2>For you to decide</h2>
              </div>
              <AccessRequestList requests={toDecide} onChanged={reload} />
            </section>
          )}
          <section className="panel">
            <div className="section-title">
              <h2>Your requests</h2>
            </div>
            {loading ? null : mine.length ? (
              <AccessRequestList requests={mine} onChanged={reload} />
            ) : (
              <Empty title="No requests yet">
                Requests you send, and how they were decided, appear here.
              </Empty>
            )}
          </section>
        </>
      )}
    </>
  );
}
