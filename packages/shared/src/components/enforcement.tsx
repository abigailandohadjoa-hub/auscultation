import { ShieldCheck, Smartphone, FileText } from "lucide-react";

// Every organization policy says how it takes effect, so administrators never
// mistake a recorded intention for a security control.
const levels = {
  server: { label: "Enforced by the server", Icon: ShieldCheck },
  app: { label: "Applied in the app", Icon: Smartphone },
  recorded: { label: "Recorded for review", Icon: FileText },
} as const;

export type EnforcementLevel = keyof typeof levels;

export function Enforcement({ level }: { level: EnforcementLevel }) {
  const { label, Icon } = levels[level];
  return (
    <small className={`enforcement ${level}`}>
      <Icon size={13} aria-hidden="true" />
      {label}
    </small>
  );
}

export function EnforcementKey() {
  return (
    <dl className="enforcement-key">
      <div>
        <dt>
          <Enforcement level="server" />
        </dt>
        <dd>The database refuses anything that breaks the rule.</dd>
      </div>
      <div>
        <dt>
          <Enforcement level="app" />
        </dt>
        <dd>The apps follow the rule, but it is not a security control.</dd>
      </div>
      <div>
        <dt>
          <Enforcement level="recorded" />
        </dt>
        <dd>Kept as your organization’s policy. Nothing acts on it yet.</dd>
      </div>
    </dl>
  );
}
