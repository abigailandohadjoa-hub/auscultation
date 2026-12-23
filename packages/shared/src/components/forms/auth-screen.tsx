"use client";
import { errorMessage, UserFacingError } from "../../lib/errors";

import { useState } from "react";
import type { Area } from "../../lib/model";
import { supabase } from "../../lib/supabase";
import { FieldError } from "../field-error";
import { RequestPasswordReset } from "./password-recovery";
import { OrganizationSignupForm } from "./organization-signup-form";
import { AuthFrame } from "./auth-frame";
import { PasswordField } from "./password-field";
import { SubmitButton } from "./submit-button";
import { CodeVerification } from "./code-verification";

export function AuthScreen({
  area,
  invited = false,
  onAuthenticated,
}: {
  area: Area;
  invited?: boolean;
  onAuthenticated: () => Promise<void>;
}) {
  const [recover, setRecover] = useState(false);
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [verifyEmail, setVerifyEmail] = useState("");
  const organizationSignup = area === "organization" && !invited;
  if (recover) return <RequestPasswordReset onBack={() => setRecover(false)} />;
  if (verifyEmail)
    return (
      <AuthFrame
        title="Confirm your email"
        description="Enter the code from your email to finish setting up your account."
        eyebrow={
          area === "organization"
            ? "Organization workspace"
            : "Clinician workspace"
        }
      >
        <CodeVerification
          email={verifyEmail}
          purpose="signup"
          busy={busy}
          onBusyChange={setBusy}
          onVerified={onAuthenticated}
          onBack={() => {
            setVerifyEmail("");
            setError("");
            setMessage("");
          }}
        />
      </AuthFrame>
    );
  return (
    <AuthFrame
      title={
        register
          ? organizationSignup
            ? "Register your organization"
            : "Create your account"
          : "Welcome back"
      }
      description={
        invited
          ? "Use the email address on your team invitation."
          : register && organizationSignup
            ? "One workspace for your hospital, clinic or independent practice."
            : "Sign in to your heart and lung care workspace."
      }
      eyebrow={
        area === "organization"
          ? "Organization workspace"
          : "Clinician workspace"
      }
    >
      {register && organizationSignup ? (
        <OrganizationSignupForm
          busy={busy}
          onBusyChange={setBusy}
          onAuthenticated={onAuthenticated}
          onNeedsCode={setVerifyEmail}
        />
      ) : (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setMessage("");
            setError("");
            const data = new FormData(event.currentTarget);
            try {
              if (!supabase)
                throw new UserFacingError(
                  "Sign-in is temporarily unavailable. Please try again later.",
                );
              const email = String(data.get("email")).trim().toLowerCase(),
                password = String(data.get("password"));
              const { error: failure, data: authData } = register
                ? await supabase.auth.signUp({
                    email,
                    password,
                    options: {
                      data: { display_name: String(data.get("name")).trim() },
                    },
                  })
                : await supabase.auth.signInWithPassword({ email, password });
              if (failure) {
                // An account that never entered its confirmation code gets a fresh one.
                if (!register && failure.code === "email_not_confirmed") {
                  await supabase.auth.resend({ type: "signup", email });
                  setVerifyEmail(email);
                  return;
                }
                throw failure;
              }
              if (authData.session) await onAuthenticated();
              else setVerifyEmail(email);
            } catch (failure) {
              setError(errorMessage(failure, "Unable to sign in."));
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="form-fields">
            {register && (
              <label>
                Your name
                <input
                  name="name"
                  required
                  autoComplete="name"
                  disabled={busy}
                />
              </label>
            )}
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
            <PasswordField
              minLength={register ? 12 : 1}
              autoComplete={register ? "new-password" : "current-password"}
              disabled={busy}
            />
            {!register && (
              <div className="auth-options">
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={() => setRecover(true)}
                >
                  Forgot password?
                </button>
              </div>
            )}
            <FieldError message={error} />
            {message && (
              <p className="success-message" role="status">
                {message}
              </p>
            )}
            <SubmitButton
              busy={busy}
              label={register ? "Create account" : "Sign in"}
              busyLabel={register ? "Creating account…" : "Signing in…"}
            />
          </div>
        </form>
      )}
      <div className="auth-footer">
        <button
          disabled={busy}
          className="button secondary"
          onClick={() => {
            setRegister(!register);
            setError("");
            setMessage("");
          }}
        >
          {register
            ? "Already have an account? Sign in"
            : organizationSignup
              ? "Register an organization"
              : "Create an account"}
        </button>
      </div>
    </AuthFrame>
  );
}
