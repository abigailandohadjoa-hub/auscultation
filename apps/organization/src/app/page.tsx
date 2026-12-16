"use client";
import { memberName } from "@heartbeat/shared/lib/identity";

import Link from "next/link";
import {
  ChevronRight,
  Building2,
  Mail,
  ShieldCheck,
  Stethoscope,
  Users,
} from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { isOrganizationAccount } from "@heartbeat/shared/lib/identity";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { Metric } from "@heartbeat/shared/components/metric";
import { SectionTitle, Status } from "@heartbeat/shared/components/ui";
import { initials } from "@heartbeat/shared/lib/model";

export default function OrganizationOverviewPage() {
  const { members, activeInvitations, workspace, openModal } = useWorkspace();
  // The organization's own account manages the team; it is not a member of it.
  const team = members.filter(
    (member) => !isOrganizationAccount(member, workspace),
  );
  return (
    <>
      <PageHeading
        title="Overview"
        description="Manage your team, devices and organization access."
        action="invite"
      />
      <div className="metrics-grid">
        <Metric
          label="Team members"
          value={
            team.filter((member) => member.status !== "inactive").length
          }
          detail="Active organization members"
          icon={Users}
        />
        <Metric
          label="Clinicians"
          value={
            members.filter(
              (member) =>
                member.status !== "inactive" &&
                (member.role === "clinician" ||
                  (member.role === "owner" && workspace.kind === "independent")),
            ).length
          }
          detail="With clinical workspace access"
          icon={Stethoscope}
          tint="blue"
        />
        <Metric
          label="Pending invitations"
          value={activeInvitations.length}
          detail="Awaiting acceptance"
          icon={Mail}
          tint="peach"
        />
      </div>
      <div className="organization-grid">
        <section className="panel team-panel">
          <div className="section-title">
            <h2>Your team</h2>
            <Link className="text-button" href="/team">
              View everyone
              <ChevronRight size={16} />
            </Link>
          </div>
          <div className="team-preview">
            {!team.length && (
              <p className="team-preview-empty">
                No one yet. Invite clinicians and administrators to get started.
              </p>
            )}
            {team.slice(0, 4).map((member) => (
              <div className="team-row" key={member.id}>
                <div className="person">
                  <div className="avatar sage">
                    {initials(memberName(member))}
                  </div>
                  <div>
                    <strong>{memberName(member)}</strong>
                    <span>{member.department}</span>
                  </div>
                </div>
                <Status value={member.role} />
              </div>
            ))}
          </div>
        </section>
        <section className="panel access-panel">
          <div className="feature-icon">
            <ShieldCheck size={25} />
          </div>
          <h2>Organization access</h2>
          <p>
            Manage team access with separate roles for clinical care and
            administration.
          </p>
          <Link className="text-button" href="/settings">
            Organization details
            <ChevronRight size={16} />
          </Link>
          <div className="access-detail">
            <Building2 size={16} />
            <span>{workspace.name}</span>
            <Status value={workspace.status} />
          </div>
        </section>
      </div>
      <div className="bottom-grid">
        <section className="panel quick-panel">
          <SectionTitle title="Team roles" />
          <div className="access-roles">
            <div>
              <strong>Owner</strong>
              <span>
                {workspace.kind === "hospital"
                  ? "Organization account: team, policies and access. No clinical records."
                  : "Clinical care and workspace management"}
              </span>
            </div>
            <div>
              <strong>Clinician</strong>
              <span>Patient records, capture and clinical review</span>
            </div>
            <div>
              <strong>Admin</strong>
              <span>Team and organization management</span>
            </div>
          </div>
        </section>
        <section className="panel activity-panel">
          <SectionTitle
            title="Organization activity"
            action="View activity"
            onAction={() => openModal({ type: "activity" })}
          />
          <div className="activity-entry">
            <div className="activity-symbol">
              <Building2 size={17} />
            </div>
            <div>
              <strong>{workspace.name}</strong>
              <p>
                {workspace.kind === "independent"
                  ? "Independent practice"
                  : "Hospital or clinic"}
              </p>
            </div>
            <Status value={workspace.status} />
          </div>
          <div className="activity-entry">
            <div className="activity-symbol">
              <ShieldCheck size={17} />
            </div>
            <div>
              <strong>{activeInvitations.length} invitations pending</strong>
              <p>Manage access from the invitations page</p>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
