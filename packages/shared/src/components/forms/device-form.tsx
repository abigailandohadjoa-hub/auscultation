"use client";
import { errorMessage } from "../../lib/errors";
import { usePendingAction } from "../use-pending-action";
import { useState } from "react";
import type { Device } from "../../lib/model";
import { saveDevice } from "../../lib/operations";
import { useWorkspace } from "../workspace-context";
import { FieldError } from "../field-error";
import { SubmitButton } from "./submit-button";

export function DeviceForm({
  device,
  onClose,
}: {
  device?: Device;
  onClose: () => void;
}) {
  const { workspace, departments, reload, notify } = useWorkspace();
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
          await saveDevice({
            id: device?.id || crypto.randomUUID(),
            workspace_id: workspace.id,
            name: String(fields.get("name")).trim(),
            serial_number: String(fields.get("serial")).trim(),
            model: String(fields.get("model")).trim(),
            department: String(fields.get("department")),
            status: fields.get("status") as Device["status"],
            notes: String(fields.get("notes")).trim(),
            created_at: device?.created_at || new Date().toISOString(),
          });
          await reload();
          notify("Device inventory saved.");
          onClose();
        } catch (failure) {
          setError(errorMessage(failure, "Device could not be saved."));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-fields">
        <label>
          Device name
          <input
            name="name"
            defaultValue={device?.name}
            placeholder="Name used on the device label"
            required
            minLength={2}
            maxLength={100}
          />
        </label>
        <div className="form-row">
          <label>
            Serial number
            <input
              name="serial"
              defaultValue={device?.serial_number}
              required
              maxLength={100}
            />
          </label>
          <label>
            Model
            <input
              name="model"
              defaultValue={device?.model}
              placeholder="Manufacturer and model"
              required
              maxLength={100}
            />
          </label>
        </div>
        <div className="form-row">
          <label>
            Assigned department
            <select name="department" defaultValue={device?.department || ""}>
              <option value="">Unassigned</option>
              {departments.map((department) => (
                <option key={department.id}>{department.name}</option>
              ))}
            </select>
          </label>
          <label>
            Inventory status
            <select name="status" defaultValue={device?.status || "Available"}>
              {["Available", "In service", "Maintenance", "Retired"].map(
                (value) => (
                  <option key={value}>{value}</option>
                ),
              )}
            </select>
          </label>
        </div>
        <label>
          Notes
          <textarea
            name="notes"
            defaultValue={device?.notes}
            rows={3}
            maxLength={1000}
            placeholder="Maintenance history or handling notes. Keep patient information out of this field."
          />
        </label>
        <p className="helper">
          Adding a device records its details. It does not connect the device
          for recording.
        </p>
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
          label="Save device"
          busyLabel="Saving device…"
          intent="save"
        />
      </div>
    </form>
  );
}
