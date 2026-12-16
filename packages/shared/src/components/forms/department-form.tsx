"use client";
import { errorMessage } from "../../lib/errors";
import { usePendingAction } from "../use-pending-action";
import { useState } from "react";
import type { Department } from "../../lib/model";
import { saveDepartment } from "../../lib/operations";
import { useWorkspace } from "../workspace-context";
import { FieldError } from "../field-error";
import { SubmitButton } from "./submit-button";

export function DepartmentForm({
  department,
  onClose,
}: {
  department?: Department;
  onClose: () => void;
}) {
  const { workspace, reload, notify } = useWorkspace();
  const [busy, setBusy] = useState(false);
  usePendingAction(busy);
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        const fields = new FormData(event.currentTarget);
        try {
          await saveDepartment({
            id: department?.id || crypto.randomUUID(),
            workspace_id: workspace.id,
            name: String(fields.get("name")).trim(),
            description: String(fields.get("description")).trim(),
            created_at: department?.created_at || new Date().toISOString(),
          });
          await reload();
          notify(department ? "Department updated." : "Department created.");
          onClose();
        } catch (failure) {
          setError(errorMessage(failure, "Department could not be saved."));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-fields">
        <label>
          Department name
          <input
            name="name"
            defaultValue={department?.name}
            placeholder="Department name"
            required
            minLength={2}
            maxLength={80}
          />
        </label>
        <label>
          Description
          <textarea
            name="description"
            defaultValue={department?.description}
            rows={3}
            placeholder="Describe the care or responsibilities of this team."
            maxLength={500}
          />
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
          label={department ? "Save department" : "Create department"}
          busyLabel="Saving department…"
          intent="save"
        />
      </div>
    </form>
  );
}
