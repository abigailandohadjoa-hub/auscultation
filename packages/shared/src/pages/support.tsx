"use client";
import { useState } from "react";
import {
  ChevronRight,
  CircleCheck,
  Clock3,
  LifeBuoy,
  Plus,
  Search,
} from "lucide-react";
import { useWorkspace } from "../components/workspace-context";
import { PageHeading } from "../components/page-heading";
import { Metric } from "../components/metric";
import { Dialog, Empty, Status } from "../components/ui";
import { SupportTicketForm } from "../components/forms/support-ticket-form";
import { TicketResolutionForm } from "../components/forms/ticket-resolution-form";
import { formatDate, type SupportTicket } from "../lib/model";

export function SupportPage() {
  const { tickets, area, snapshot, modalBusy } = useWorkspace();
  const [editing, setEditing] = useState<SupportTicket | "new" | null>(null);
  const [filter, setFilter] = useState("All");
  const [query, setQuery] = useState("");
  const accessible = tickets.filter(
    (ticket) =>
      area === "organization" || ticket.created_by === snapshot.user_id,
  );
  const visible = accessible.filter(
    (ticket) =>
      (filter === "All" || ticket.status === filter) &&
      `${ticket.subject} ${ticket.category}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <PageHeading
        title="Help & support"
        description="Report an issue, follow its progress and document what resolved it."
        action="none"
      >
        <button className="button primary" onClick={() => setEditing("new")}>
          <Plus size={17} />
          Create ticket
        </button>
      </PageHeading>
      <div className="metrics-grid">
        <Metric
          label="Open tickets"
          value={accessible.filter((ticket) => ticket.status === "Open").length}
          detail="Awaiting investigation"
          icon={LifeBuoy}
        />
        <Metric
          label="In progress"
          value={
            accessible.filter((ticket) => ticket.status === "In progress")
              .length
          }
          detail="Investigation or action under way"
          icon={Clock3}
          tint="peach"
        />
        <Metric
          label="Resolved"
          value={
            accessible.filter((ticket) => ticket.status === "Resolved").length
          }
          detail="Resolution recorded"
          icon={CircleCheck}
          tint="blue"
        />
      </div>
      <section className="panel">
        <div className="list-toolbar">
          <div className="tabs">
            {["All", "Open", "In progress", "Resolved"].map((value) => (
              <button
                key={value}
                className={value === filter ? "active" : ""}
                onClick={() => setFilter(value)}
              >
                {value}
              </button>
            ))}
          </div>
          <div className="search-field compact-search">
            <Search size={16} />
            <input
              aria-label="Search support tickets"
              placeholder="Search tickets…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        </div>
        {!visible.length ? (
          <Empty
            title={
              accessible.length
                ? "No tickets match this view"
                : "No support tickets yet"
            }
          >
            Create a ticket for device, recording, access or synchronization
            issues.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Category</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visible.map((ticket) => (
                  <tr key={ticket.id}>
                    <td>
                      <strong>{ticket.subject}</strong>
                      <small className="table-subline">
                        #{ticket.id.slice(0, 8).toUpperCase()}
                      </small>
                    </td>
                    <td>{ticket.category}</td>
                    <td>
                      <Status value={ticket.priority} />
                    </td>
                    <td>
                      <Status value={ticket.status} />
                      {ticket.escalation_status &&
                        ticket.escalation_status !== "Not escalated" && (
                          <small className="table-subline">
                            {ticket.escalation_status === "Resolved"
                              ? "Platform team resolved"
                              : `With ${ticket.responsible_team?.toLowerCase()}`}
                          </small>
                        )}
                    </td>
                    <td>{formatDate(ticket.created_at)}</td>
                    <td>
                      <button
                        className="text-button"
                        onClick={() => setEditing(ticket)}
                      >
                        Open
                        <ChevronRight size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <div className="context-note">
        <LifeBuoy size={18} />
        <p>
          {
            "Tickets are handled by your organization first. An administrator can escalate a ticket to the HeartBeat platform team, and their updates appear here."
          }
        </p>
      </div>
      {editing && (
        <Dialog
          busy={modalBusy}
          title={
            editing === "new" ? "Create a support ticket" : editing.subject
          }
          subtitle={
            editing === "new"
              ? "Provide the context your support team needs."
              : `Ticket #${editing.id.slice(0, 8).toUpperCase()}`
          }
          onClose={() => setEditing(null)}
        >
          {editing === "new" ? (
            <SupportTicketForm onClose={() => setEditing(null)} />
          ) : (
            <TicketResolutionForm
              ticket={editing}
              onClose={() => setEditing(null)}
            />
          )}
        </Dialog>
      )}
    </>
  );
}
