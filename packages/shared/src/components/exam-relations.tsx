"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarPlus, ChevronRight, FilePen, History } from "lucide-react";
import type { Examination, ExamRelation } from "../lib/model";
import { formatDate } from "../lib/model";
import { saveExam } from "../lib/repository";
import { errorMessage } from "../lib/errors";
import { Dialog } from "./ui";
import { FieldError } from "./field-error";
import { SubmitButton } from "./forms/submit-button";
import { useWorkspace } from "./workspace-context";

// A signed examination is never edited. A correction is an amendment and a later
// encounter is a follow-up; both are new examinations that link back to the original.

/** Notices that place an examination in its history: what it amends or follows,
 * and anything that later amends or follows it. */
export function ExamRelationNotices({ exam }: { exam: Examination }) {
  const { exams } = useWorkspace();
  const original = exam.related_exam_id
    ? exams.find((item) => item.id === exam.related_exam_id)
    : undefined;
  const amendments = exams.filter(
    (item) => item.related_exam_id === exam.id && item.relation === "Amendment",
  );
  const followUps = exams.filter(
    (item) => item.related_exam_id === exam.id && item.relation === "Follow-up",
  );
  const signedAmendment = amendments.find((item) => item.status === "Signed");
  if (!exam.relation && !amendments.length && !followUps.length) return null;
  return (
    <div className="relation-notices">
      {exam.relation && (
        <div className="relation-notice">
          <History size={18} aria-hidden="true" />
          <div>
            <strong>
              {exam.relation === "Amendment" ? "Amendment" : "Follow-up"} of the
              examination from{" "}
              {original ? formatDate(original.created_at) : "an earlier date"}
            </strong>
            {exam.relation_reason && <span>{exam.relation_reason}</span>}
          </div>
          {original && (
            <Link className="text-button" href={`/examinations/${original.id}`}>
              View original
              <ChevronRight size={16} />
            </Link>
          )}
        </div>
      )}
      {amendments.map((item) => (
        <div
          className={`relation-notice ${item === signedAmendment ? "amended" : ""}`}
          key={item.id}
        >
          <FilePen size={18} aria-hidden="true" />
          <div>
            <strong>
              {item.status === "Signed"
                ? `Amended on ${formatDate(item.signed_at || item.created_at)}`
                : "Amendment in progress"}
            </strong>
            <span>{item.relation_reason}</span>
          </div>
          <Link className="text-button" href={`/examinations/${item.id}`}>
            View amendment
            <ChevronRight size={16} />
          </Link>
        </div>
      ))}
      {followUps.map((item) => (
        <div className="relation-notice" key={item.id}>
          <CalendarPlus size={18} aria-hidden="true" />
          <div>
            <strong>Follow-up on {formatDate(item.created_at)}</strong>
            <span>{item.indication}</span>
          </div>
          <Link className="text-button" href={`/examinations/${item.id}`}>
            Open
            <ChevronRight size={16} />
          </Link>
        </div>
      ))}
    </div>
  );
}

/** Buttons on a signed examination to amend it or start a follow-up. */
export function SignedRecordActions({ exam }: { exam: Examination }) {
  const { exams, canPractice } = useWorkspace();
  const [starting, setStarting] = useState<ExamRelation | null>(null);
  if (!canPractice || exam.status !== "Signed") return null;
  const openAmendment = exams.find(
    (item) =>
      item.related_exam_id === exam.id &&
      item.relation === "Amendment" &&
      item.status !== "Signed",
  );
  return (
    <>
      <div className="signed-record-actions">
        {openAmendment ? (
          <Link
            className="button secondary"
            href={`/examinations/${openAmendment.id}`}
          >
            <FilePen size={16} />
            Continue amendment
          </Link>
        ) : (
          <button
            className="button secondary"
            onClick={() => setStarting("Amendment")}
          >
            <FilePen size={16} />
            Amend record
          </button>
        )}
        <button
          className="button secondary"
          onClick={() => setStarting("Follow-up")}
        >
          <CalendarPlus size={16} />
          Start follow-up
        </button>
      </div>
      {starting && (
        <StartRelatedRecord
          exam={exam}
          relation={starting}
          onClose={() => setStarting(null)}
        />
      )}
    </>
  );
}

function StartRelatedRecord({
  exam,
  relation,
  onClose,
}: {
  exam: Examination;
  relation: ExamRelation;
  onClose: () => void;
}) {
  const { snapshot, reload, notify } = useWorkspace();
  const router = useRouter();
  const amendment = relation === "Amendment";
  const [reason, setReason] = useState("");
  const [indication, setIndication] = useState(
    amendment ? exam.indication : "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog
      busy={busy}
      title={amendment ? "Amend this record" : "Start a follow-up"}
      subtitle={
        amendment
          ? "The signed record stays as it is. Your amendment is a new record linked to it, and is signed separately."
          : "A new examination for the same patient, linked to this one."
      }
      onClose={onClose}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            const created = await saveExam({
              id: crypto.randomUUID(),
              workspace_id: exam.workspace_id,
              patient_id: exam.patient_id,
              mode: exam.mode,
              indication: indication.trim(),
              // An amendment starts from the signed assessment so the correction is clear.
              notes: amendment ? exam.notes : "",
              recording_authorized: false,
              status: "Draft",
              created_by: snapshot.user_id,
              created_at: new Date().toISOString(),
              signed_at: null,
              related_exam_id: exam.id,
              relation,
              relation_reason: reason.trim(),
            });
            await reload();
            notify(amendment ? "Amendment started." : "Follow-up started.");
            onClose();
            router.push(`/examinations/${created.id}`);
          } catch (failure) {
            setError(
              errorMessage(
                failure,
                amendment
                  ? "The amendment could not be started."
                  : "The follow-up could not be started.",
              ),
            );
            setBusy(false);
          }
        }}
      >
        <div className="form-fields">
          {amendment ? (
            <label>
              What needs correcting?
              <textarea
                rows={3}
                required
                minLength={5}
                maxLength={1000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="What was wrong or missing in the signed record"
              />
            </label>
          ) : (
            <>
              <label>
                Reason for the follow-up
                <input
                  required
                  maxLength={500}
                  value={indication}
                  onChange={(event) => setIndication(event.target.value)}
                  placeholder="Why the patient is being seen again"
                />
              </label>
              <label>
                Note for the record (optional)
                <input
                  maxLength={1000}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
            </>
          )}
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
            label={amendment ? "Start amendment" : "Start follow-up"}
            busyLabel="Starting…"
            intent="create"
          />
        </div>
      </form>
    </Dialog>
  );
}
