"use client";

import Link from "next/link";
import {
  Activity,
  Building2,
  ChevronRight,
  CircleAlert,
  LifeBuoy,
  Stethoscope,
} from "lucide-react";
import { Metric } from "@heartbeat/shared/components/metric";
import { Status } from "@heartbeat/shared/components/ui";
import { FieldError } from "@heartbeat/shared/components/field-error";
import { usePlatform, usePlatformData } from "../components/platform-layout";
import {
  hasRole,
  loadOrganizations,
  loadQueue,
  loadReliability,
  roleLabels,
  timeAgo,
} from "../lib/platform";

export default function OverviewPage() {
  const { access } = usePlatform();
  const canSupport = hasRole(access, "support", "infrastructure", "analysis_governance");
  const reliability = usePlatformData(loadReliability);
  const organizations = usePlatformData(loadOrganizations);
  const queue = usePlatformData(() =>
    canSupport ? loadQueue() : Promise.resolve([]),
  );
  const r = reliability.data;
  const awaiting = (organizations.data ?? []).filter(
    (item) => item.status === "pending",
  );
  const openTickets = (queue.data ?? []).filter(
    (ticket) => ticket.escalation_status !== "Resolved",
  );
  return (
    <>
      <section className="profile-header platform-hello">
        <p className="eyebrow">Platform team</p>
        <h2>{access.display_name}</h2>
        <p>{access.roles.map((role) => roleLabels[role]).join(" · ")}</p>
      </section>
      <FieldError message={reliability.error || organizations.error || queue.error} />
      <div className="metrics-grid">
        <Metric
          label="Awaiting review"
          value={r ? r.organizations_awaiting_review : null}
          detail={
            r?.organizations_information_requested
              ? `${r.organizations_information_requested} waiting on the organization`
              : "Organizations to verify"
          }
          icon={Building2}
          tint="peach"
        />
        <Metric
          label="Open escalations"
          value={r ? r.open_escalations : null}
          detail="Tickets with the platform team"
          icon={LifeBuoy}
          tint="blue"
        />
        <Metric
          label="Active incidents"
          value={r ? r.active_incidents : null}
          detail="Shown to every user"
          icon={CircleAlert}
        />
        <Metric
          label="Recordings this week"
          value={r ? r.recordings_7d : null}
          detail={r ? `${r.exams_7d} examinations · ${r.clinicians_active} clinicians` : "Stored safely"}
          icon={Stethoscope}
        />
      </div>
      <div className="platform-columns">
        <section className="panel">
          <div className="section-title">
            <h2>Organizations awaiting review</h2>
            <Link className="text-button" href="/organizations">
              All organizations
              <ChevronRight size={16} />
            </Link>
          </div>
          {awaiting.length ? (
            <ul className="platform-list">
              {awaiting.slice(0, 6).map((item) => (
                <li key={item.id}>
                  <Link href={`/organizations/${item.id}`}>
                    <div>
                      <strong>{item.name}</strong>
                      <small>
                        {item.kind === "hospital" ? "Hospital or clinic" : "Independent practice"} ·
                        registered {timeAgo(item.created_at)}
                      </small>
                    </div>
                    <ChevronRight size={16} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="platform-quiet">No organizations are waiting for review.</p>
          )}
        </section>
        {canSupport && (
          <section className="panel">
            <div className="section-title">
              <h2>Escalated tickets</h2>
              <Link className="text-button" href="/support">
                Support queue
                <ChevronRight size={16} />
              </Link>
            </div>
            {openTickets.length ? (
              <ul className="platform-list">
                {openTickets.slice(0, 6).map((ticket) => (
                  <li key={ticket.id}>
                    <Link href={`/support/${ticket.id}`}>
                      <div>
                        <strong>{ticket.subject}</strong>
                        <small>
                          {ticket.workspace_name} · {ticket.responsible_team} ·{" "}
                          {timeAgo(ticket.escalated_at)}
                        </small>
                      </div>
                      <Status value={ticket.escalation_status} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="platform-quiet">No tickets are with the platform team.</p>
            )}
          </section>
        )}
        <section className="panel">
          <div className="section-title">
            <h2>Reliability</h2>
            <Link className="text-button" href="/reliability">
              Details
              <ChevronRight size={16} />
            </Link>
          </div>
          {r && (
            <ul className="platform-list">
              <li>
                <div className="platform-check">
                  <Activity size={16} aria-hidden="true" />
                  <span>Uploads stalled over 30 minutes</span>
                  <strong>
                    {r.stalled_uploads.reduce((sum, row) => sum + row.count, 0)}
                  </strong>
                </div>
              </li>
              <li>
                <div className="platform-check">
                  <Activity size={16} aria-hidden="true" />
                  <span>Invitation emails failed this week</span>
                  <strong>
                    {r.email_failures.reduce((sum, row) => sum + row.count, 0)}
                  </strong>
                </div>
              </li>
              <li>
                <div className="platform-check">
                  <Activity size={16} aria-hidden="true" />
                  <span>Active organizations</span>
                  <strong>{r.organizations_active}</strong>
                </div>
              </li>
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

