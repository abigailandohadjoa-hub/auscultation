"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { errorMessage, UserFacingError } from "../../lib/errors";
import { supabase } from "../../lib/supabase";
import { FieldError } from "../field-error";
import { SubmitButton } from "./submit-button";

export const CODE_LENGTH = 6;
const RESEND_WAIT = 60;

// Enter the one-time code that Supabase emails for sign-up confirmation or password reset.
// A successful sign-up code signs the person in; a reset code opens "Choose a new password"
// through the PASSWORD_RECOVERY event the workspace already listens for.
export function CodeVerification({
  email,
  purpose,
  busy,
  onBusyChange,
  onVerified,
  onBack,
}: {
  email: string;
  purpose: "signup" | "recovery";
  busy: boolean;
  onBusyChange: (value: boolean) => void;
  onVerified: () => Promise<void>;
  onBack: () => void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [wait, setWait] = useState(RESEND_WAIT);
  const formRef = useRef<HTMLFormElement>(null);
  const complete = new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  const resend = async () => {
    setError("");
    setNotice("");
    onBusyChange(true);
    try {
      if (!supabase)
        throw new UserFacingError(
          "Account access is temporarily unavailable. Please try again later.",
        );
      const { error: failure } =
        purpose === "signup"
          ? await supabase.auth.resend({ type: "signup", email })
          : await supabase.auth.resetPasswordForEmail(email);
      if (failure) throw failure;
      setCode("");
      setWait(RESEND_WAIT);
      setNotice("A new code is on its way. Earlier codes no longer work.");
    } catch (failure) {
      setError(errorMessage(failure, "A new code could not be sent."));
    } finally {
      onBusyChange(false);
    }
  };

  return (
    <form
      ref={formRef}
      className="code-verification"
      onSubmit={async (event) => {
        event.preventDefault();
        setError("");
        setNotice("");
        if (!complete) {
          setError(`Enter the ${CODE_LENGTH}-digit code from the email.`);
          return;
        }
        onBusyChange(true);
        try {
          if (!supabase)
            throw new UserFacingError(
              "Account access is temporarily unavailable. Please try again later.",
            );
          const { error: failure } = await supabase.auth.verifyOtp({
            email,
            token: code,
            type: purpose,
          });
          if (failure)
            throw new UserFacingError(
              "That code is wrong or has expired. Check the latest email, or send a new code.",
            );
          await onVerified();
        } catch (failure) {
          setError(errorMessage(failure, "The code could not be checked."));
        } finally {
          onBusyChange(false);
        }
      }}
    >
      <div className="form-fields">
        <p className="code-sent-to">
          {purpose === "recovery"
            ? "If this email has an account, we sent a "
            : "We sent a "}
          {CODE_LENGTH}&#8209;digit code to <strong>{email}</strong>. It expires in
          one hour.
        </p>
        <CodeBoxes
          value={code}
          onChange={setCode}
          onComplete={() => formRef.current?.requestSubmit()}
          disabled={busy}
        />
        <FieldError message={error} />
        {notice && (
          <p className="success-message" role="status">
            {notice}
          </p>
        )}
        <SubmitButton
          busy={busy}
          label={purpose === "signup" ? "Confirm email" : "Continue"}
          busyLabel="Checking code…"
          disabled={!complete}
        />
        <p className="form-hint" id="code-help">
          No email? Check your spam folder.{" "}
          <button
            type="button"
            className="text-button"
            disabled={busy || wait > 0}
            onClick={() => void resend()}
          >
            {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
          </button>
        </p>
      </div>
      <button
        type="button"
        className="button secondary auth-back"
        disabled={busy}
        onClick={onBack}
      >
        <ChevronLeft size={16} />
        Use a different email
      </button>
    </form>
  );
}

// One box per digit. Typing moves forward, Backspace moves back, and a pasted or
// autofilled code fills every box at once.
function CodeBoxes({
  value,
  onChange,
  onComplete,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  onComplete: () => void;
  disabled: boolean;
}) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const focus = (index: number) => {
    const box = boxes.current[Math.max(0, Math.min(CODE_LENGTH - 1, index))];
    box?.focus();
    box?.select();
  };
  const fill = (from: number, digits: string) => {
    const next = value.padEnd(CODE_LENGTH, " ").split("");
    digits
      .slice(0, CODE_LENGTH - from)
      .split("")
      .forEach((digit, offset) => (next[from + offset] = digit));
    const joined = next.join("").replace(/\s+$/, "");
    onChange(joined);
    focus(from + digits.length);
    if (joined.length === CODE_LENGTH && !joined.includes(" "))
      window.setTimeout(onComplete, 0);
  };
  return (
    <fieldset className="code-boxes" disabled={disabled}>
      <legend>Verification code</legend>
      <div className="code-boxes-row">
        {Array.from({ length: CODE_LENGTH }, (_, index) => (
          <input
            key={index}
            ref={(element) => {
              boxes.current[index] = element;
            }}
            className="code-box"
            value={value[index]?.trim() || ""}
            inputMode="numeric"
            autoComplete={index === 0 ? "one-time-code" : "off"}
            aria-label={`Digit ${index + 1} of ${CODE_LENGTH}`}
            aria-describedby="code-help"
            autoFocus={index === 0}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, "");
              if (digits) fill(index, digits);
              else {
                const next = value.padEnd(CODE_LENGTH, " ").split("");
                next[index] = " ";
                onChange(next.join("").replace(/\s+$/, ""));
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Backspace" && !value[index]?.trim()) {
                event.preventDefault();
                const next = value.padEnd(CODE_LENGTH, " ").split("");
                next[index - 1] = " ";
                if (index > 0) {
                  onChange(next.join("").replace(/\s+$/, ""));
                  focus(index - 1);
                }
              } else if (event.key === "ArrowLeft") {
                event.preventDefault();
                focus(index - 1);
              } else if (event.key === "ArrowRight") {
                event.preventDefault();
                focus(index + 1);
              }
            }}
            onPaste={(event) => {
              const digits = event.clipboardData
                .getData("text")
                .replace(/\D/g, "");
              if (!digits) return;
              event.preventDefault();
              fill(digits.length >= CODE_LENGTH ? 0 : index, digits);
            }}
          />
        ))}
      </div>
    </fieldset>
  );
}
