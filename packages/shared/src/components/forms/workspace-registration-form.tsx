"use client";
import { errorMessage } from "../../lib/errors";
import { useState } from "react";
import { Building2, UserRound } from "lucide-react";
import type { Organization } from "../../lib/model";
import { registerWorkspace } from "../../lib/workspace-registration";
import { FieldError } from "../field-error";
import { SubmitButton } from "./submit-button";

export function WorkspaceRegistrationForm({
  onCreated,
  onBusyChange,
  onClose,
  kinds,
}: {
  onCreated: (id: string) => Promise<void>;
  onBusyChange?: (busy: boolean) => void;
  onClose?: () => void;
  /** Workspace types to offer; the type choice is hidden when only one is offered. */
  kinds?: Organization["kind"][];
}) {
  const [kind, setKind] = useState<Organization["kind"]>(
    kinds?.[0] ?? "independent",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const name = String(new FormData(event.currentTarget).get("name"));
        setBusy(true);
        onBusyChange?.(true);
        setError("");
        try {
          const id = await registerWorkspace(name, kind);
          await onCreated(id);
        } catch (failure) {
          setError(
            errorMessage(
              failure,
              "Workspace registration could not be completed.",
            ),
          );
        } finally {
          setBusy(false);
          onBusyChange?.(false);
        }
      }}
    >
      <div className="form-fields">
        {(!kinds || kinds.length > 1) && (
          <fieldset className="workspace-type-options" disabled={busy}>
            <legend>Workspace type</legend>
            {(
              [
                {
                  value: "independent",
                  label: "Independent practice",
                  description:
                    "Your own clinical workspace, with you as its owner.",
                  Icon: UserRound,
                },
                {
                  value: "hospital",
                  label: "Hospital or clinic",
                  description:
                    "A shared workspace for clinicians and organization administrators.",
                  Icon: Building2,
                },
              ] as const
            ).map((item) => (
              <label
                key={item.value}
                className={`workspace-type-option ${kind === item.value ? "selected" : ""}`}
              >
                <input
                  type="radio"
                  name="kind"
                  value={item.value}
                  checked={kind === item.value}
                  onChange={() => setKind(item.value)}
                />
                <item.Icon size={22} />
                <span>
                  <strong>{item.label}</strong>
                  <small>{item.description}</small>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <label>
          {kind === "independent" ? "Practice name" : "Workspace name"}
          <input
            name="name"
            required
            minLength={2}
            maxLength={120}
            placeholder={
              kind === "independent"
                ? "Practice name as registered"
                : "Registered name of the hospital or clinic"
            }
            disabled={busy}
          />
        </label>
        <p className="helper">
          The workspace is registered under your account and awaits platform
          verification before clinical access is enabled. Patient records remain
          separate from your other workspaces.
        </p>
        <FieldError message={error} />
      </div>
      <div className="dialog-footer">
        {onClose && (
          <button
            className="button secondary"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
        )}
        <SubmitButton
          busy={busy}
          label="Register workspace"
          busyLabel="Registering workspace…"
          intent="create"
        />
      </div>
    </form>
  );
}
