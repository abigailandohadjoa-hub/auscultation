"use client";

import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export function PasswordField({
  name = "password",
  label = "Password",
  autoComplete = "current-password",
  minLength = 1,
  disabled = false,
}: {
  name?: string;
  label?: string;
  autoComplete?: "current-password" | "new-password";
  minLength?: number;
  disabled?: boolean;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-control">
        <input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          required
          minLength={minLength}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          disabled={disabled}
          aria-describedby={
            [minLength > 1 ? `${id}-hint` : "", capsLock ? `${id}-caps` : ""]
              .filter(Boolean)
              .join(" ") || undefined
          }
          onKeyUp={(event) => setCapsLock(event.getModifierState("CapsLock"))}
          onKeyDown={(event) => setCapsLock(event.getModifierState("CapsLock"))}
          onBlur={() => setCapsLock(false)}
        />
        <button
          type="button"
          className="password-toggle"
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-pressed={visible}
          aria-controls={id}
          title={visible ? "Hide password" : "Show password"}
          disabled={disabled}
          onPointerDown={(event) => {
            if (event.button === 0) event.preventDefault();
          }}
          onClick={() => setVisible((value) => !value)}
        >
          {visible ? (
            <EyeOff size={19} aria-hidden="true" />
          ) : (
            <Eye size={19} aria-hidden="true" />
          )}
        </button>
      </div>
      {minLength > 1 && (
        <p className="form-hint" id={`${id}-hint`}>
          Use at least {minLength} characters.
        </p>
      )}
      {capsLock && (
        <p className="form-hint warning-text" id={`${id}-caps`} role="status">
          Caps Lock is on.
        </p>
      )}
    </div>
  );
}
