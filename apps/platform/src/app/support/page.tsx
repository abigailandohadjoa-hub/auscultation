"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Empty, Status } from "@heartbeat/shared/components/ui";
import { FieldError } from "@heartbeat/shared/components/field-error";
import {
  PlatformHeading,
  RoleRequired,
  usePlatform,
  usePlatformData,
} from "../../components/platform-layout";
import { hasRole, loadQueue, timeAgo } from "../../lib/platform";

const views = ["Open", "Resolved", "All"] as const;

export default function SupportQueuePage() {
  const { access } = usePlatform();
  const allowed = hasRole(access, "support", "infrastructure", "analysis_governance");
  const { data, error } = usePlatformData(() =>
    allowed ? loadQueue() : Promise.resolve([]),
  );
  const [view, setView] = useState<(typeof views)[number]>("Open");
  const [team, setTeam] = useState("All teams");
  if (!allowed)
    return <RoleRequired roles={["support", "infrastructure", "analysis_governance"]} />;
  const tickets = (data ?? []).filter(
    (ticket) =>
      (view === "All" ||
        (view === "Open"
          ? ticket.escalation_status !== "Resolved"
          : ticket.escalation_status === "Resolved")) &&
      (team === "All teams" || ticket.responsible_team === team),
  );
  return (
    <>
      <PlatformHeading
        title="Escalated support"
        description="Tickets organizations have handed to the platform team. Organizations see every update you post."
      />
      <FieldError message={error} />
      <section className="panel">
        <div className="list-toolbar">
          <div className="tabs" role="tablist">
            {views.map((value) => (
              <button
                key={value}
                role="tab"
                aria-selected={view === value}
                className={view === value ? "active" : ""}
                onClick={() => setView(value)}
              >
                {value}
              </button>
            ))}
          </div>
          <select
            className="filter-select"
            aria-label="Filter by responsible team"
            value={team}
            onChange={(event) => setTeam(event.target.value)}
          >
            <option>All teams</option>
            <option>Platform support</option>
            <option>Infrastructure</option>
            <option>Clinical analysis</option>
          </select>
        </div>
        {!data ? null : !tickets.length ? (
          <Empty title={view === "Open" ? "Nothing waiting" : "No tickets here"}>
            Escalated tickets appear here as soon as an organization sends them.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Organization</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Escalated</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {tickets.map((ticket) => (
                  <tr key={ticket.id}>
                    <td>
                      <strong>{ticket.subject}</strong>
                      <small className="table-subline">{ticket.category}</small>
                    </td>
                    <td>{ticket.workspace_name}</td>
                    <td>
                      <Status value={ticket.priority} />
                    </td>
                    <td>
                      <Status value={ticket.escalation_status} />
                      <small className="table-subline">
                        {ticket.responsible_team}
                      </small>
                    </td>
                    <td>{timeAgo(ticket.escalated_at)}</td>
                    <td>
                      <Link className="text-button" href={`/support/${ticket.id}`}>
                        Open
                        <ChevronRight size={16} />
                      </Link>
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
