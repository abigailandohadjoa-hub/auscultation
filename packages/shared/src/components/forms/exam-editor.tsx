"use client";
import { errorMessage, UserFacingError } from "../../lib/errors";

import { useState, useCallback } from "react";
import { Check, LoaderCircle, ShieldCheck } from "lucide-react";
import type { Examination, Patient, Snapshot } from "../../lib/model";
import { saveExam } from "../../lib/repository";
import { useUnsavedChanges } from "../use-unsaved-changes";
import { Recorder } from "../recorder";
import { FieldError } from "../field-error";
import { useWorkspace } from "../workspace-context";

export function ExamEditor({
  snapshot,
  exam,
  onSaved,
  onBusyChange,
  onClose,
}: {
  snapshot: Snapshot;
  exam: Examination;
  onSaved: () => Promise<void>;
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
}) {
  const { membership } = useWorkspace();
  const editable =
    exam.created_by === snapshot.user_id || membership?.role === "owner";
  const [draft, setDraft] = useState(exam);
  const [reviewed, setReviewed] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [recording, setRecording] = useState(false);
  const signed = exam.status === "Signed";
  const readOnly = signed || !editable;
  const busy = saving || recording;
  const canLeave = useUnsavedChanges(
    !readOnly &&
      !busy &&
      (draft.indication !== exam.indication ||
        draft.notes !== exam.notes ||
        draft.recording_authorized !== exam.recording_authorized),
  );
  const recordingBusy = useCallback(
    (value: boolean) => {
      setRecording(value);
      onBusyChange(value);
    },
    [onBusyChange],
  );

  async function save(sign = false, targetStatus?: Examination["status"]) {
    setError("");
    setMessage("");
    setSaving(true);
    onBusyChange(true);
    try {
      if (sign && (!reviewed || !draft.notes.trim()))
        throw new UserFacingError(
          "Add your clinical assessment and confirm your review before signing.",
        );
      const savedExam = {
        ...draft,
        status: sign ? "Signed" : targetStatus || draft.status,
        signed_at: sign ? new Date().toISOString() : null,
      } satisfies Examination;
      const persisted = await saveExam(savedExam);
      setDraft(persisted);
      await onSaved();
      if (sign) onClose();
      else setMessage("Examination saved.");
    } catch (failure) {
      setError(errorMessage(failure, "Examination could not be saved."));
    } finally {
      setSaving(false);
      onBusyChange(false);
    }
  }

  return (
    <div className="exam-editor">
      <div className="exam-meta">
        <span>{exam.mode}</span>
        <span>{signed ? "Signed record" : "Examination draft"}</span>
      </div>
      <div className="form-fields compact">
        <label>
          Reason for examination
          <input
            value={draft.indication}
            disabled={readOnly || busy}
            onChange={(event) =>
              setDraft({ ...draft, indication: event.target.value })
            }
          />
        </label>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={draft.recording_authorized}
            disabled={readOnly || busy}
            onChange={(event) =>
              setDraft({ ...draft, recording_authorized: event.target.checked })
            }
          />
          <span>Patient identity confirmed and recording authorized.</span>
        </label>
        {!readOnly &&
          draft.recording_authorized !== exam.recording_authorized && (
            <p className="helper">
              Save changes to apply recording authorization.
            </p>
          )}
      </div>
      <Recorder
        exam={exam}
        readOnly={readOnly}
        recordings={snapshot.recordings.filter(
          (clip) =>
            clip.workspace_id === exam.workspace_id &&
            clip.exam_id === exam.id &&
            clip.upload_status !== "pending",
        )}
        onSaved={onSaved}
        onBusyChange={recordingBusy}
      />
      <div className="form-fields compact">
        <label>
          Clinical notes and assessment
          <textarea
            rows={4}
            placeholder="Document your observations, assessment and next steps…"
            value={draft.notes}
            disabled={readOnly || busy}
            onChange={(event) =>
              setDraft({ ...draft, notes: event.target.value })
            }
          />
        </label>
        <div className="form-note">
          <ShieldCheck size={18} />
          <span>
            Automated analysis is not available. Document your own clinical
            assessment.
          </span>
        </div>
        {!readOnly && (
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={reviewed}
              onChange={(event) => setReviewed(event.target.checked)}
              disabled={busy}
            />
            <span>
              I have reviewed this examination and take responsibility for the
              clinical assessment.
            </span>
          </label>
        )}
        <FieldError message={error} />
        {message && (
          <p className="success-message" role="status">
            <Check size={16} />
            {message}
          </p>
        )}
      </div>
      <div className="dialog-footer">
        {readOnly ? (
          <button
            className="button secondary"
            onClick={() => {
              if (canLeave()) onClose();
            }}
          >
            Close record
          </button>
        ) : (
          <>
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => save()}
            >
              Save changes
            </button>
            <button
              className="button secondary"
              disabled={busy || exam.status === "Ready for review"}
              onClick={() => save(false, "Ready for review")}
            >
              Ready for review
            </button>
            <button
              className="button primary"
              disabled={busy || !reviewed || !draft.notes.trim()}
              onClick={() => save(true)}
            >
              {saving ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <Check size={16} />
              )}
              Sign examination
            </button>
          </>
        )}
      </div>
    </div>
  );
}
