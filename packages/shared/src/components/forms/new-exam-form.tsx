"use client";
import { errorMessage } from "../../lib/errors";
import { usePendingAction } from "../use-pending-action";

import { useState } from "react";

import type {
  Examination,
  Organization,
  Patient,
  Snapshot,
} from "../../lib/model";
import { saveExam } from "../../lib/repository";
import { FieldError } from "../field-error";
import { SubmitButton } from "./submit-button";
import { readPreferences } from "../../lib/preferences";

export function NewExamForm({
  snapshot,
  workspace,
  patientId,
  onCreated,
  onClose,
}: {
  snapshot: Snapshot;
  workspace: Organization;
  patientId?: string;
  onCreated: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const [preferences] = useState(() => readPreferences(snapshot.user_id));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  usePendingAction(busy);
  const patients = snapshot.patients.filter(
    (patient) => patient.workspace_id === workspace.id,
  );
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        const data = new FormData(event.currentTarget);
        if (!patients.some((patient) => patient.id === data.get("patient"))) {
          setError("Choose a patient in this workspace.");
          setBusy(false);
          return;
        }
        const id = crypto.randomUUID();
        try {
          await saveExam({
            id,
            workspace_id: workspace.id,
            patient_id: String(data.get("patient")),
            mode: data.get("mode") as Examination["mode"],
            indication: String(data.get("indication") || "").trim(),
            notes: "",
            recording_authorized: data.get("authorized") === "on",
            created_by: snapshot.user_id,
            status: "Draft",
            signed_at: null,
            created_at: new Date().toISOString(),
          });
          await onCreated(id);
        } catch (failure) {
          setError(errorMessage(failure, "Examination could not be created."));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-fields">
        <label>
          Patient
          <select name="patient" required defaultValue={patientId || ""}>
            <option value="" disabled>
              Select a patient
            </option>
            {patients.map((patient) => (
              <option key={patient.id} value={patient.id}>
                {patient.full_name} · {patient.reference}
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>Examination</legend>
          <div className="mode-choices">
            {["Heart", "Lungs", "Heart & lungs"].map((mode) => (
              <label key={mode}>
                <input
                  type="radio"
                  name="mode"
                  value={mode}
                  defaultChecked={mode === preferences.default_mode}
                />
                <span>{mode}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <label>
          Reason for examination
          <input
            name="indication"
            placeholder="Why the patient is being examined"
            required
            maxLength={500}
          />
        </label>
        <label className="checkbox-label">
          <input type="checkbox" name="authorized" />
          <span>
            Patient identity is confirmed and recording is authorized.
            <small>
              You can create a draft and confirm authorization before recording.
            </small>
          </span>
        </label>
        <FieldError message={error} />
      </div>
      <div className="dialog-footer">
        <button
          type="button"
          className="button secondary"
          onClick={onClose}
          disabled={busy}
        >
          Cancel
        </button>
        <SubmitButton
          busy={busy}
          label="Create examination"
          busyLabel="Creating examination…"
          intent="create"
          disabled={!patients.length}
        />
      </div>
    </form>
  );
}
