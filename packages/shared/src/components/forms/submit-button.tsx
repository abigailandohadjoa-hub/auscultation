import { ChevronRight, Check, LoaderCircle, Plus } from "lucide-react";

export function SubmitButton({
  busy,
  label,
  busyLabel,
  disabled = false,
  intent = "continue",
}: {
  busy: boolean;
  label: string;
  busyLabel: string;
  disabled?: boolean;
  intent?: "continue" | "save" | "create";
}) {
  const Icon =
    intent === "save" ? Check : intent === "create" ? Plus : ChevronRight;
  return (
    <button
      type="submit"
      className="button primary"
      disabled={busy || disabled}
      aria-busy={busy}
    >
      {busy && <LoaderCircle size={18} className="spin" aria-hidden="true" />}
      <span>{busy ? busyLabel : label}</span>
      {!busy && <Icon size={18} aria-hidden="true" />}
    </button>
  );
}
