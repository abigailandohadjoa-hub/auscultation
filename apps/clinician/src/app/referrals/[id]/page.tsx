"use client";
import { errorMessage } from "@heartbeat/shared/lib/errors";
import { useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ChevronRight, Check, ShieldCheck } from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { Empty, Status } from "@heartbeat/shared/components/ui";
import { FieldError } from "@heartbeat/shared/components/field-error";
import { updateReferral } from "@heartbeat/shared/lib/operations";
import { formatDate, type Referral } from "@heartbeat/shared/lib/model";

function ReferralResponse({ referral }: { referral: Referral }) {
  const { snapshot, reload, notify } = useWorkspace();
  const [status, setStatus] = useState<Referral["status"]>(
    referral.status === "Awaiting review" ? "In review" : referral.status,
  );
  const [response, setResponse] = useState(referral.response);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const closed = ["Completed", "Revoked"].includes(referral.status);
  const received = referral.recipient_id === snapshot.user_id;
  async function save(revoke = false) {
    setBusy(true);
    setError("");
    try {
      await updateReferral({
        ...referral,
        status: revoke ? "Revoked" : status,
        response: revoke ? referral.response : response.trim(),
        updated_at: new Date().toISOString(),
      });
      await reload();
      notify(revoke ? "Referral revoked." : "Referral response saved.");
    } catch (failure) {
      setError(errorMessage(failure, "Referral could not be updated."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <div className="section-title">
        <h2>Specialist response</h2>
        <Status value={referral.status} />
      </div>
      {received && !closed ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="form-fields">
            <label>
              Review status
              <select
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as Referral["status"])
                }
              >
                <option>In review</option>
                <option>Needs information</option>
                <option>Completed</option>
              </select>
            </label>
            <label>
              Your response
              <textarea
                value={response}
                onChange={(event) => setResponse(event.target.value)}
                rows={6}
                maxLength={5000}
                required={status !== "In review"}
                placeholder="Document your interpretation, questions for the referring clinician or recommended next steps."
              />
            </label>
            <FieldError message={error} />
          </div>
          <div className="dialog-footer">
            <button className="button primary" disabled={busy}>
              <Check size={16} />
              {busy ? "Saving…" : "Save response"}
            </button>
          </div>
        </form>
      ) : (
        <div className="narrative-content">
          <p>
            {referral.response ||
              (closed
                ? "No specialist response was recorded."
                : "The reviewing clinician has not added a response yet.")}
          </p>
          <small>Last updated {formatDate(referral.updated_at)}</small>
          {!closed && referral.created_by === snapshot.user_id && (
            <>
              <div className="divider" />
              <p className="helper">
                Revoke this request if the review is no longer needed. The
                original examination stays preserved.
              </p>
              <button
                className="button secondary destructive"
                disabled={busy}
                onClick={() => save(true)}
              >
                Revoke referral
              </button>
              <FieldError message={error} />
            </>
          )}
        </div>
      )}
    </section>
  );
}

export default function ReferralDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { referrals, exams, patientForExam, members } = useWorkspace();
  const referral = referrals.find((item) => item.id === id);
  if (!referral)
    return (
      <section className="panel">
        <Empty title="Referral unavailable">
          This referral is unavailable in the current workspace.
        </Empty>
      </section>
    );
  const exam = exams.find((item) => item.id === referral.exam_id);
  const patient = exam ? patientForExam(exam) : undefined;
  return (
    <>
      <PageHeading
        title={patient?.full_name || "Clinical referral"}
        description={`Specialist review · ${exam?.mode || "Examination"}`}
        action="none"
      >
        <Status value={referral.priority} />
      </PageHeading>
      <div className="referral-detail-grid">
        <div className="settings-sections">
          <section className="panel">
            <div className="section-title">
              <h2>Reason for referral</h2>
            </div>
            <div className="narrative-content">
              <p>{referral.reason}</p>
              {exam && (
                <Link
                  className="button secondary"
                  href={`/examinations/${exam.id}`}
                >
                  Review signed examination
                  <ChevronRight size={16} />
                </Link>
              )}
            </div>
          </section>
          <ReferralResponse
            key={referral.id + referral.updated_at}
            referral={referral}
          />
        </div>
        <aside className="panel summary-card">
          <ShieldCheck size={22} />
          <h3>Referral details</h3>
          <dl>
            <div>
              <dt>Referring clinician</dt>
              <dd>
                {members.find(
                  (member) => member.user_id === referral.created_by,
                )?.display_name || "Clinician"}
              </dd>
            </div>
            <div>
              <dt>Reviewing clinician</dt>
              <dd>
                {members.find(
                  (member) => member.user_id === referral.recipient_id,
                )?.display_name || "Clinician"}
              </dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{formatDate(referral.created_at)}</dd>
            </div>
            <div>
              <dt>Sharing authorization</dt>
              <dd>Confirmed by sender</dd>
            </div>
            <div>
              <dt>Scope</dt>
              <dd>Current organization</dd>
            </div>
          </dl>
        </aside>
      </div>
    </>
  );
}
