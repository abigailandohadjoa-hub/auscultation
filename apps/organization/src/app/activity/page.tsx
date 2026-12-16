"use client";
import { useState } from "react";
import { Download, History, Search, ShieldCheck } from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { Empty, Status } from "@heartbeat/shared/components/ui";
import { formatDate } from "@heartbeat/shared/lib/model";
import { downloadCsv } from "@heartbeat/shared/lib/download";
import { activityLabel } from "@heartbeat/shared/lib/activity-label";

export default function ActivityPage() {
  const { activities, workspace } = useWorkspace();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All activity");
  const visible = activities.filter(
    (item) =>
      (category === "All activity" || item.category === category) &&
      `${item.actor} ${activityLabel(item.action)}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <PageHeading
        title="Activity & access history"
        description="Follow the changes made across your organization."
        action="none"
      >
        <button
          className="button secondary"
          disabled={!visible.length}
          onClick={() =>
            downloadCsv(
              "organization-activity.csv",
              ["Date", "Actor", "Category", "Action"],
              visible.map((item) => [
                item.created_at,
                item.actor,
                item.category,
                activityLabel(item.action),
              ]),
            )
          }
        >
          <Download size={16} />
          Export activity
        </button>
      </PageHeading>
      <div className="context-note">
        <ShieldCheck size={18} />
        <p>
          This view records workspace changes without copying patient notes or
          recordings into the activity log.
        </p>
      </div>
      <section className="panel">
        <div className="list-toolbar">
          <div className="search-field">
            <Search size={16} />
            <input
              aria-label="Search workspace activity"
              placeholder="Search actor or action…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <select
            className="filter-select"
            aria-label="Filter activity category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            {[
              "All activity",
              "Team",
              "Patient",
              "Examination",
              "Referral",
              "Device",
              "Settings",
              "Support",
            ].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </div>
        {!visible.length ? (
          <Empty
            title={
              activities.length
                ? "No matching activity"
                : "Your workspace history begins here"
            }
          >
            Changes to the team, devices, policies, examinations and support
            tickets will appear as they happen.
          </Empty>
        ) : (
          <div className="audit-timeline">
            {visible.map((item) => (
              <div className="audit-event" key={item.id}>
                <div className="activity-symbol">
                  <History size={16} />
                </div>
                <div>
                  <strong>{activityLabel(item.action)}</strong>
                  <p>
                    {item.actor} <span>·</span> {formatDate(item.created_at)} at{" "}
                    {new Date(item.created_at).toLocaleTimeString("en-GB", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
                <Status value={item.category} />
              </div>
            ))}
          </div>
        )}
      </section>
      <p className="page-footnote">
        Showing activity for {workspace.name}. Access to this page follows
        organization administration permissions.
      </p>
    </>
  );
}
