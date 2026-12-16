"use client";
import { errorMessage } from "../../lib/errors";
import { usePendingAction } from "../use-pending-action";

import { useState } from "react";
import { Building2 } from "lucide-react";
import type { Organization, Patient } from "../../lib/model";
import { savePatient } from "../../lib/repository";
import { FieldError } from "../field-error";
import { SubmitButton } from "./submit-button";

export function PatientForm({
  workspace,
  onSaved,
  onClose,
}: {
  workspace: Organization;
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  usePendingAction(busy);
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        const values = new FormData(event.currentTarget);
        const name = String(values.get("name") || "").trim();
        const date = String(values.get("birth") || "");
        if (name.length < 2 || !date || new Date(date) > new Date()) {
          setError("Enter a name and a valid date of birth.");
          setBusy(false);
          return;
        }
        try {
          await savePatient({
            id: crypto.randomUUID(),
            workspace_id: workspace.id,
            full_name: name,
            date_of_birth: date,
            reference: `PAT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
            sex: values.get("sex") as Patient["sex"],
            created_at: new Date().toISOString(),
          });
          await onSaved();
          onClose();
        } catch (failure) {
          setError(errorMessage(failure, "Patient could not be saved."));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-fields">
        <label>
          Full name
          <input
            name="name"
            placeholder="Patient’s full name"
            required
            autoFocus
            maxLength={150}
          />
        </label>
        <div className="form-row">
          <label>
            Date of birth
            <input
              type="date"
              name="birth"
              required
              max={new Date().toLocaleDateString("en-CA")}
            />
          </label>
          <label>
            Sex
            <select name="sex">
              <option>Unspecified</option>
              <option>Female</option>
              <option>Male</option>
              <option>Other</option>
            </select>
          </label>
        </div>
        <div className="form-note">
          <Building2 size={17} />
          This record belongs to {workspace.name}.
        </div>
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
          label="Save patient"
          busyLabel="Saving patient…"
          intent="save"
        />
      </div>
    </form>
  );
}
