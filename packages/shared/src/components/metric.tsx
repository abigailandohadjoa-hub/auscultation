import type { LucideIcon } from "lucide-react";

export function Metric({
  label,
  value,
  detail,
  icon: Icon,
  tint = "sage",
}: {
  label: string;
  value: number | null;
  detail: string;
  icon: LucideIcon;
  tint?: string;
}) {
  return (
    <div className="metric">
      <div className="metric-top">
        <span>{label}</span>
        <div className={`metric-icon ${tint}`}>
          <Icon size={19} strokeWidth={1.7} />
        </div>
      </div>
      <strong>{value === null ? "—" : String(value)}</strong>
      <p>{detail}</p>
    </div>
  );
}
