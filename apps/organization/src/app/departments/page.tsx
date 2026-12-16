"use client";
import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Building2, Plus, Search, Users } from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { Dialog, Empty } from "@heartbeat/shared/components/ui";
import { DepartmentForm } from "@heartbeat/shared/components/forms/department-form";
import type { Department } from "@heartbeat/shared/lib/model";

export default function DepartmentsPage() {
  const { departments, members, modalBusy } = useWorkspace();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Department | "new" | null>(null);
  const filtered = departments.filter((item) =>
    `${item.name} ${item.description}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <>
      <PageHeading
        title="Departments"
        description="Give every team a clear home within your organization."
        action="none"
      >
        <button className="button primary" onClick={() => setEditing("new")}>
          <Plus size={17} />
          Add department
        </button>
      </PageHeading>
      <div className="inline-toolbar">
        <div className="search-field">
          <Search size={17} />
          <input
            aria-label="Search departments"
            placeholder="Find a department…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <span className="subtle">{departments.length} departments</span>
      </div>
      {!filtered.length ? (
        <section className="panel">
          <Empty
            title={
              departments.length
                ? "No matching departments"
                : "Make room for your teams"
            }
          >
            Add a department, then assign people from their member profile.
          </Empty>
        </section>
      ) : (
        <div className="department-grid">
          {filtered.map((department) => {
            const team = members.filter(
              (member) =>
                member.department === department.name &&
                member.status !== "inactive",
            );
            return (
              <section key={department.id} className="panel department-card">
                <div className="department-card-header">
                  <div className="feature-icon">
                    <Building2 size={22} />
                  </div>
                  <button
                    className="text-button"
                    onClick={() => setEditing(department)}
                  >
                    Edit
                    <ChevronRight size={15} />
                  </button>
                </div>
                <h2>{department.name}</h2>
                <p>
                  {department.description ||
                    "Add a description to help your team understand this department."}
                </p>
                <div className="department-members">
                  <span>
                    <Users size={15} />
                    {team.length} active members
                  </span>
                  <Link className="text-button" href="/team">
                    View people
                    <ChevronRight size={15} />
                  </Link>
                </div>
              </section>
            );
          })}
        </div>
      )}
      <div className="context-note">
        <Building2 size={18} />
        <p>
          Departments organize the team. Clinical record access follows
          workspace roles.
        </p>
      </div>
      {editing && (
        <Dialog
          busy={modalBusy}
          title={editing === "new" ? "Create a department" : "Edit department"}
          subtitle="Give your team a name and a clear purpose."
          onClose={() => setEditing(null)}
        >
          <DepartmentForm
            department={editing === "new" ? undefined : editing}
            onClose={() => setEditing(null)}
          />
        </Dialog>
      )}
    </>
  );
}
