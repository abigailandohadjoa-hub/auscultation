"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import { Empty, Status } from "@heartbeat/shared/components/ui";
import { FieldError } from "@heartbeat/shared/components/field-error";
import { formatDate } from "@heartbeat/shared/lib/model";
import {
  PlatformHeading,
  usePlatformData,
} from "../../components/platform-layout";
import { loadOrganizations, type OrganizationStatus } from "../../lib/platform";

const filters: { value: "all" | OrganizationStatus; label: string }[] = [
  { value: "pending", label: "Awaiting review" },
  { value: "information_requested", label: "Information requested" },
  { value: "active", label: "Active" },
  { value: "suspended", label: "Suspended" },
  { value: "rejected", label: "Declined" },
  { value: "all", label: "All" },
];

export default function OrganizationsPage() {
  const { data, error } = usePlatformData(loadOrganizations);
  const [filter, setFilter] = useState<"all" | OrganizationStatus>("pending");
  const [query, setQuery] = useState("");
  const organizations = data ?? [];
  const term = query.trim().toLowerCase();
  const visible = organizations.filter(
    (item) =>
      (filter === "all" || item.status === filter) &&
      (!term ||
        `${item.name} ${item.owner_email ?? ""} ${item.owner_name ?? ""}`
          .toLowerCase()
          .includes(term)),
  );
  const count = (status: OrganizationStatus) =>
    organizations.filter((item) => item.status === status).length;
  return (
    <>
      <PlatformHeading
        title="Organizations"
        description="Verify new registrations and manage each organization’s access. You see organization details and counts, never patient records."
      />
      <FieldError message={error} />
      <section className="panel">
        <div className="list-toolbar">
          <div className="tabs" role="tablist">
            {filters.map((item) => (
              <button
                key={item.value}
                role="tab"
                aria-selected={filter === item.value}
                className={filter === item.value ? "active" : ""}
                onClick={() => setFilter(item.value)}
              >
                {item.label}
                {item.value !== "all" && item.value !== "active" && count(item.value) > 0
                  ? ` (${count(item.value)})`
                  : ""}
              </button>
            ))}
          </div>
          <div className="search-field compact-search">
            <Search size={16} />
            <input
              aria-label="Search organizations"
              placeholder="Search name or owner…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        </div>
        {!data ? null : !visible.length ? (
          <Empty title="No organizations in this view">
            {filter === "pending"
              ? "New registrations appear here for review."
              : "Try another status or search."}
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Organization</th>
                  <th>Owner</th>
                  <th>Members</th>
                  <th>Status</th>
                  <th>Registered</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.name}</strong>
                      <small className="table-subline">
                        {item.kind === "hospital"
                          ? "Hospital or clinic"
                          : "Independent practice"}
                      </small>
                    </td>
                    <td>
                      {item.owner_name || "—"}
                      <small className="table-subline">
                        {item.owner_email}
                        {item.owner_email && !item.owner_verified
                          ? " · email not verified"
                          : ""}
                      </small>
                    </td>
                    <td>
                      {item.active_members}
                      <small className="table-subline">
                        {item.clinicians} clinicians
                      </small>
                    </td>
                    <td>
                      <Status value={item.status} />
                      {item.open_escalations > 0 && (
                        <small className="table-subline">
                          {item.open_escalations} escalated
                        </small>
                      )}
                    </td>
                    <td>{formatDate(item.created_at)}</td>
                    <td>
                      <Link
                        className="text-button"
                        href={`/organizations/${item.id}`}
                      >
                        Review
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
