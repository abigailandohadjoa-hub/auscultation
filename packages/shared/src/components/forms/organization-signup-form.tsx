"use client";

import { useState } from "react";
import { errorMessage, UserFacingError } from "../../lib/errors";
import { requireSupabase } from "../../lib/supabase";
import { FieldError } from "../field-error";
import { PasswordField } from "./password-field";
import { SubmitButton } from "./submit-button";

export function OrganizationSignupForm({
  busy,
  onBusyChange,
  onAuthenticated,
  onNeedsCode,
}: {
  busy: boolean;
  onBusyChange: (value: boolean) => void;
  onAuthenticated: () => Promise<void>;
  onNeedsCode: (email: string) => void;
}) {
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        onBusyChange(true);
        setError("");
        try {
          const name = String(data.get("organization_name") || "").trim();
          const kind = String(data.get("organization_kind") || "");
          if (name.length < 2 || name.length > 120)
            throw new UserFacingError(
              "Enter an organization name between 2 and 120 characters.",
            );
          if (!["hospital", "independent"].includes(kind))
            throw new UserFacingError("Choose an organization type.");
          const email = String(data.get("email")).trim().toLowerCase();
          const { data: result, error: failure } =
            await requireSupabase().auth.signUp({
              email,
              password: String(data.get("password")),
              options: {
                data: {
                  signup_flow: "organization",
                  signup_workspace_name: name,
                  signup_workspace_kind: kind,
                },
              },
            });
          if (failure) throw failure;
          if (result.session) await onAuthenticated();
          else onNeedsCode(email);
        } catch (failure) {
          setError(
            errorMessage(failure, "Unable to register your organization."),
          );
        } finally {
          onBusyChange(false);
        }
      }}
    >
      <div className="form-fields">
        <label>
          Organization name
          <input
            name="organization_name"
            required
            minLength={2}
            maxLength={120}
            autoComplete="organization"
            disabled={busy}
          />
        </label>
        <div className="form-field">
          <label htmlFor="organization-email">Email</label>
          <input
            id="organization-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            disabled={busy}
            aria-describedby="organization-owner-hint"
          />
          <span className="form-hint" id="organization-owner-hint">
            This email belongs to the owner account managing your organization.
          </span>
        </div>
        <PasswordField
          minLength={12}
          autoComplete="new-password"
          disabled={busy}
        />
        <label>
          Organization type
          <select
            name="organization_kind"
            defaultValue="hospital"
            required
            disabled={busy}
          >
            <option value="hospital">Hospital or clinic</option>
            <option value="independent">Independent practice</option>
          </select>
        </label>
        <p className="form-hint">
          We’ll email you a code to confirm your address. Your organization
          is then reviewed by the HeartBeat team before it opens.
        </p>
        <FieldError message={error} />
        <SubmitButton
          busy={busy}
          label="Register organization"
          busyLabel="Registering organization…"
        />
      </div>
    </form>
  );
}
