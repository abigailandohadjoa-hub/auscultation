"use client";

import { useState } from "react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { Empty } from "@heartbeat/shared/components/ui";
import { FieldError } from "@heartbeat/shared/components/field-error";
import { AccessRequestList } from "@heartbeat/shared/components/access-requests";
import { useAccessRequests } from "@heartbeat/shared/lib/use-access-requests";

const tabs = ["Waiting", "Emergency reviews", "Open access", "History"] as const;

// Administrators decide clinicians' requests to open patients outside their access
// level, and review every emergency access. Patients appear by number and initials.
export default function AccessRequestsPage() {
  const { workspace } = useWorkspace();
  const { requests, error, reload, loading } = useAccessRequests();
  const [tab, setTab] = useState<(typeof tabs)[number]>("Waiting");

  if (workspace.kind !== "hospital")
    return (
      <section className="panel">
        <Empty title="Not needed for a practice">
          Patient access requests are for organizations with more than one clinician.
        </Empty>
      </section>
    );

  const all = requests ?? [];
  const groups: Record<(typeof tabs)[number], typeof all> = {
    Waiting: all.filter((request) => request.status === "requested"),
    "Emergency reviews": all.filter((request) => request.emergency && !request.reviewed_at),
    "Open access": all.filter((request) => request.status === "approved"),
    History: all.filter(
      (request) =>
        request.status !== "requested" && !(request.emergency && !request.reviewed_at),
    ),
  };
  const empty: Record<(typeof tabs)[number], string> = {
    Waiting: "No requests are waiting. New requests from clinicians appear here.",
    "Emergency reviews": "No emergency access is waiting for review.",
    "Open access": "No one has temporary access to a patient right now.",
    History: "Decided, ended and expired requests appear here.",
  };

  return (
    <>
      <PageHeading
        title="Patient access requests"
        description="Clinicians ask to open patients outside their access level. Approve for a set time, decline, or end access early. Heads of department can decide for their own department."
        action="none"
      />
      <FieldError message={error} />
      {requests === null ? (
        <section className="panel">
          <Empty title="Not available yet">
            The database needs the latest update before access requests can be used.
          </Empty>
        </section>
      ) : (
        <section className="panel">
          <div className="segmented" role="tablist" aria-label="Request groups">
            {tabs.map((name) => (
              <button
                key={name}
                type="button"
                role="tab"
                aria-selected={tab === name}
                className={tab === name ? "selected" : ""}
                onClick={() => setTab(name)}
              >
                {name}
                {groups[name].length > 0 && name !== "History" && ` (${groups[name].length})`}
              </button>
            ))}
          </div>
          {loading ? null : groups[tab].length ? (
            <AccessRequestList requests={groups[tab]} onChanged={reload} />
          ) : (
            <Empty title="Nothing here">{empty[tab]}</Empty>
          )}
        </section>
      )}
    </>
  );
}
