"use client";
import { errorMessage, UserFacingError } from "../../lib/errors";
import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { FieldError } from "../field-error";
import { AuthFrame } from "./auth-frame";
import { PasswordField } from "./password-field";
import { SubmitButton } from "./submit-button";
import { CodeVerification } from "./code-verification";

export function RequestPasswordReset({ onBack }: { onBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [error, setError] = useState("");
  return (
    <AuthFrame
      title="Reset your password"
      description={
        sentTo
          ? "Enter the code from your email, then choose a new password."
          : "Enter your account email and we’ll send you a reset code."
      }
      eyebrow="Account recovery"
    >
      {sentTo ? (
        <CodeVerification
          email={sentTo}
          purpose="recovery"
          busy={busy}
          onBusyChange={setBusy}
          // The workspace switches to "Choose a new password" on PASSWORD_RECOVERY.
          onVerified={async () => {}}
          onBack={() => setSentTo("")}
        />
      ) : (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const email = String(new FormData(event.currentTarget).get("email"))
              .trim()
              .toLowerCase();
            setBusy(true);
            setError("");
            try {
              if (!supabase)
                throw new UserFacingError(
                  "Account access is temporarily unavailable. Please try again later.",
                );
              const { error: failure } =
                await supabase.auth.resetPasswordForEmail(email);
              if (failure) throw failure;
              setSentTo(email);
            } catch (failure) {
              setError(
                errorMessage(failure, "Unable to send a reset code."),
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="form-fields">
            <label>
              Email
              <input
                type="email"
                name="email"
                required
                autoComplete="email"
                disabled={busy}
              />
            </label>
            <FieldError message={error} />
            <SubmitButton
              busy={busy}
              label="Send reset code"
              busyLabel="Sending code…"
            />
          </div>
        </form>
      )}
      {!sentTo && (
        <button
          className="button secondary auth-back"
          disabled={busy}
          onClick={onBack}
        >
          <ChevronLeft size={16} />
          Back to sign in
        </button>
      )}
    </AuthFrame>
  );
}

export function ChooseNewPassword({
  onComplete,
}: {
  onComplete: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <AuthFrame
      title="Choose a new password"
      description="Use a password you haven’t used for this account before."
      eyebrow="Account recovery"
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const password = String(data.get("password"));
          setError("");
          if (password !== String(data.get("confirm"))) {
            setError("The passwords do not match.");
            return;
          }
          setBusy(true);
          try {
            if (!supabase)
              throw new UserFacingError(
                "Account access is temporarily unavailable. Please try again later.",
              );
            const { error: failure } = await supabase.auth.updateUser({
              password,
            });
            if (failure) throw failure;
            await onComplete();
          } catch (failure) {
            setError(
              errorMessage(
                failure,
                "Your password could not be changed. Request a new reset code if this one has expired.",
              ),
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="form-fields">
          <PasswordField
            label="New password"
            minLength={12}
            autoComplete="new-password"
            disabled={busy}
          />
          <PasswordField
            name="confirm"
            label="Confirm new password"
            minLength={12}
            autoComplete="new-password"
            disabled={busy}
          />
          <FieldError message={error} />
          <SubmitButton
            busy={busy}
            label="Save new password"
            busyLabel="Saving password…"
          />
        </div>
      </form>
      <button
        className="button secondary auth-back"
        disabled={busy}
        onClick={async () => {
          await supabase?.auth.signOut();
          await onComplete();
        }}
      >
        Cancel and sign out
      </button>
    </AuthFrame>
  );
}
