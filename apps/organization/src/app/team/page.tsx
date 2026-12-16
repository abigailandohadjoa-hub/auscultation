"use client";
import { isOrganizationAccount, memberName } from "@heartbeat/shared/lib/identity";
import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import { Status, Empty } from "@heartbeat/shared/components/ui";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { initials } from "@heartbeat/shared/lib/model";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { accessLabel } from "@heartbeat/shared/lib/patient-access";

export default function TeamPage() {
  const { members, snapshot, workspace } = useWorkspace();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All members");
  // The organization's own account manages the team; it is not listed in it.
  const team = members.filter(
    (member) => !isOrganizationAccount(member, workspace),
  );
  const visible = team.filter(
    (member) =>
      `${memberName(member)} ${member.email} ${member.department}`
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (filter === "All members" ||
        (filter === "Deactivated"
          ? member.status === "inactive"
          : member.status !== "inactive")),
  );
  return (
    <>
      <PageHeading
        title="People & roles"
        description="Invite people and manage their roles and access."
        action="invite"
      />
      <section className="panel">
        <div className="list-toolbar">
          <div className="search-field">
            <Search size={18} />
            <input
              aria-label="Search team"
              placeholder="Search name, email or department…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <select
            className="filter-select"
            aria-label="Filter membership status"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option>All members</option>
            <option>Active</option>
            <option>Deactivated</option>
          </select>
        </div>
        {!team.length ? (
          <Empty title="No one on your team yet">
            Invite clinicians and administrators to give them access.
          </Empty>
        ) : !visible.length ? (
          <Empty title="No matching members">
            Try a different name, department or membership status.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Team member</th>
                  <th>Department</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visible.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <div className="person">
                        <div className="avatar sage">
                          {initials(memberName(member))}
                        </div>
                        <div>
                          <strong>
                            {memberName(member)}
                            {member.user_id === snapshot.user_id && (
                              <span className="you-label">You</span>
                            )}
                          </strong>
                          <span>{member.email}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      {member.department || "Unassigned"}
                      {member.department_head && (
                        <span className="relation-tag">Head</span>
                      )}
                    </td>
                    <td>
                      <Status value={member.role} />
                      {member.role === "clinician" && workspace.kind === "hospital" && (
                        <small className="table-subline">
                          {accessLabel(member.clinical_access)}
                        </small>
                      )}
                    </td>
                    <td>
                      <Status
                        value={
                          member.status === "inactive"
                            ? "Deactivated"
                            : "active"
                        }
                      />
                    </td>
                    <td>
                      <Link className="text-button" href={`/team/${member.id}`}>
                        Manage access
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
