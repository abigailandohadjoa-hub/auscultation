import type { ReactNode } from "react";

export function ReadonlyDetails({
  items,
}: {
  items: { label: string; value: ReactNode }[];
}) {
  return (
    <dl className="readonly-details">
      {items.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
