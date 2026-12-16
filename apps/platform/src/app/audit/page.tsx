"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { Empty } from "@heartbeat/shared/components/ui";
import { FieldError } from "@heartbeat/shared/components/field-error";
import {
  PlatformHeading,
  RoleRequired,
  usePlatform,
  usePlatformData,
} from "../../components/platform-layout";
import { dateTime, hasRole, loadAudit } from "../../lib/platform";

const targetLabels: Record<string, string> = {
  workspace: "Organization",
  support_ticket: "Support ticket",
  incident: "Incident",
  release: "Release",
  staff: "Platform team",
};

export default function AuditPage() {
  const { access } = usePlatform();
  const allowed = hasRole(access, "platform_admin");
  const { data, error } = usePlatformData(() =>
    allowed ? loadAudit(500) : Promise.resolve([]),
  );
  const [query, setQuery] = useState("");
  if (!allowed) return <RoleRequired roles={["platform_admin"]} />;
  const term = query.trim().toLowerCase();
  const entries = (data ?? []).filter(
    (entry) =>
      !term ||
      `${entry.actor_name} ${entry.action} ${entry.detail} ${targetLabels[entry.target_type] ?? ""}`
        .toLowerCase()
        .includes(term),
  );
  return (
    <>
      <PlatformHeading
        title="Audit log"
        description="Every action the platform team takes, including who opened which organization. Entries cannot be edited or deleted from any app."
      />
      <FieldError message={error} />
      <section className="panel">
        <div className="list-toolbar">
          <div className="search-field compact-search">
            <Search size={16} />
            <input
              aria-label="Search the audit log"
              placeholder="Search person or action…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        </div>
        {data && !entries.length ? (
          <Empty title="No entries">Nothing matches this search.</Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Who</th>
                  <th>Action</th>
                  <th>About</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td className="date-cell">{dateTime(entry.created_at)}</td>
                    <td>{entry.actor_name}</td>
                    <td>{entry.action}</td>
                    <td>
                      {targetLabels[entry.target_type] ?? entry.target_type}
                      {entry.detail && (
                        <small className="table-subline">{entry.detail}</small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
