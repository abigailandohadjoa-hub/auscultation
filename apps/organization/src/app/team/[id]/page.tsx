"use client";
import { memberName } from "@heartbeat/shared/lib/identity";
import { errorMessage } from "@heartbeat/shared/lib/errors";

import { useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Building2, Check, Mail, ShieldCheck, UserRound } from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { Empty, Status } from "@heartbeat/shared/components/ui";
import { FieldError } from "@heartbeat/shared/components/field-error";
import {
  setDepartmentHead,
  updateMember,
} from "@heartbeat/shared/lib/operations";
import {
  initials,
  type ClinicalAccess,
  type Member,
} from "@heartbeat/shared/lib/model";
import { accessLevels, setMemberAccess } from "@heartbeat/shared/lib/patient-access";

// Which patients a clinician can open without asking. Saved on its own, at once.
function PatientAccess({ member }: { member: Member }) {
  const { workspace, reload, notify } = useWorkspace();
  const current = member.clinical_access ?? "organization";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (
    workspace.kind !== "hospital" ||
    member.role !== "clinician" ||
    member.status === "inactive"
  )
    return null;
  return (
    <section className="panel">
      <div className="section-title">
        <h2>Patient access</h2>
      </div>
      <div className="form-fields">
        <fieldset className="access-choice" disabled={busy}>
          <legend>Patients {memberName(member)} can open without asking</legend>
          {accessLevels.map((level) => (
            <label key={level.value} className="access-option">
              <input
                type="radio"
                name="member-access"
                value={level.value}
                checked={current === level.value}
                onChange={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await setMemberAccess(member.id, level.value as ClinicalAccess);
                    await reload();
                    notify(`Patient access set to ${level.label.toLowerCase()}.`);
                  } catch (failure) {
                    setError(errorMessage(failure, "Patient access could not be changed."));
                  } finally {
                    setBusy(false);
                  }
                }}
              />
              <span>
                <strong>{level.label}</strong>
                <small>
                  {level.value === "department" && member.department
                    ? `Patients registered in ${member.department}.`
                    : level.description}
                </small>
              </span>
            </label>
          ))}
        </fieldset>
        <small className="field-hint">
          Patients they register or examine are always open to them. For anyone
          else they send a request, which you or their head of department
          approve for a set time.
        </small>
        <FieldError message={error} />
      </div>
    </section>
  );
}

function MemberAccess({ member }: { member: Member }) {
  const { departments, membership, snapshot, reload, notify, workspace } =
    useWorkspace();
  const [role, setRole] = useState(member.role);
  const [department, setDepartment] = useState(member.department);
  const [status, setStatus] = useState(member.status || "active");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const protectedMember =
    member.role === "owner" ||
    member.user_id === snapshot.user_id ||
    (membership?.role === "admin" && member.role === "admin");
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        try {
          await updateMember({ ...member, role, department, status });
          await reload();
          notify("Member access updated.");
          setConfirmed(false);
        } catch (failure) {
          setError(errorMessage(failure, "Access could not be updated."));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="member-detail-grid">
        <section className="panel">
          <div className="section-title">
            <h2>Workspace access</h2>
          </div>
          <div className="form-fields">
            <label>
              Role
              <select
                value={role}
                disabled={protectedMember || busy}
                onChange={(event) =>
                  setRole(event.target.value as Member["role"])
                }
              >
                {member.role === "owner" && (
                  <option value="owner">Owner</option>
                )}
                <option value="clinician">Clinician</option>
                {(membership?.role === "owner" || member.role === "admin") && (
                  <option value="admin">Organization admin</option>
                )}
              </select>
            </label>
            <label>
              Department
              <select
                value={department}
                disabled={protectedMember || busy}
                onChange={(event) => setDepartment(event.target.value)}
              >
                <option value="">Unassigned</option>
                {!departments.some((item) => item.name === member.department) &&
                  member.department && <option>{member.department}</option>}
                {departments.map((item) => (
                  <option key={item.id}>{item.name}</option>
                ))}
              </select>
            </label>
            <label>
              Membership status
              <select
                value={status}
                disabled={protectedMember || busy}
                onChange={(event) => {
                  setStatus(event.target.value as "active" | "inactive");
                  setConfirmed(false);
                }}
              >
                <option value="active">Active</option>
                <option value="inactive">Deactivated</option>
              </select>
            </label>
            {protectedMember ? (
              <div className="form-note">
                <ShieldCheck size={17} />
                <span>
                  Ownership and self-access changes need a separate ownership
                  review. An administrator can update other eligible members.
                </span>
              </div>
            ) : (
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                />
                <span>
                  I have reviewed the access change.
                  {status === "inactive" && (
                    <small>
                      Deactivation removes access to this workspace. Open work
                      should be handed over to another authorized clinician.
                    </small>
                  )}
                </span>
              </label>
            )}
            <FieldError message={error} />
          </div>
        </section>
        <section className="panel role-explainer">
          <div className="feature-icon">
            <ShieldCheck size={24} />
          </div>
          <h3>
            {role === "admin"
              ? "Organization administrator"
              : role === "owner"
                ? "Workspace owner"
                : "Clinician"}
          </h3>
          <p>
            {role === "admin"
              ? "Manages the directory, invitations, departments, devices and workspace policies. Clinical records require a clinical role."
              : role === "owner"
                ? workspace.kind === "hospital"
                  ? "The organization’s own account. Manages the team, invitations, departments, devices and policies, and has no access to clinical records. Ownership cannot be reassigned through this form."
                  : "Oversees workspace management and clinical care. Ownership cannot be reassigned through this form."
                : "Can access clinical records within this organization, capture heart and lung recordings and complete their examinations."}
          </p>
          <ul>
            <li>Access is limited to this workspace.</li>
            <li>Existing signed examinations remain preserved.</li>
            <li>Changes are recorded in workspace activity.</li>
          </ul>
        </section>
      </div>
      {!protectedMember && (
        <div className="page-save-bar">
          <p>Changes apply when saved.</p>
          <button className="button primary" disabled={!confirmed || busy}>
            <Check size={16} />
            {busy ? "Saving…" : "Save access changes"}
          </button>
        </div>
      )}
    </form>
  );
}

function DepartmentHead({ member }: { member: Member }) {
  const { members, reload, notify } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (member.role === "owner" || member.status === "inactive") return null;
  const isHead = !!member.department_head;
  const otherHeads = members.filter(
    (item) =>
      item.id !== member.id &&
      item.department_head &&
      item.department === member.department,
  );
  return (
    <section className="panel department-head-panel">
      <div className="setting-row">
        <div>
          <strong>
            <Building2 size={16} aria-hidden="true" /> Head of department
          </strong>
          <p>
            {member.department
              ? `A head sees ${member.department}’s staff, devices and examination counts, and decides colleagues’ requests to open ${member.department} patients. It gives the head no extra access to patient records.`
              : "Assign this member to a department before making them its head."}
          </p>
          {otherHeads.length > 0 && (
            <p>
              Current {otherHeads.length === 1 ? "head" : "heads"}:{" "}
              {otherHeads.map((item) => memberName(item)).join(", ")}
            </p>
          )}
          <FieldError message={error} />
        </div>
        <button
          type="button"
          className={`button ${isHead ? "secondary" : "primary"}`}
          disabled={busy || (!member.department && !isHead)}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await setDepartmentHead(member, !isHead);
              await reload();
              notify(
                isHead
                  ? "Head of department removed."
                  : `${memberName(member)} is now head of ${member.department}.`,
              );
            } catch (failure) {
              setError(
                errorMessage(failure, "Head of department could not be changed."),
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Saving…" : isHead ? "Remove as head" : "Make head"}
        </button>
      </div>
    </section>
  );
}

export default function MemberPage() {
  const { id } = useParams<{ id: string }>();
  const { members } = useWorkspace();
  const member = members.find((item) => item.id === id);
  if (!member)
    return (
      <section className="panel">
        <Empty title="Member unavailable">
          Choose a member in the current workspace.
        </Empty>
      </section>
    );
  return (
    <>
      <PageHeading
        title={memberName(member)}
        description={member.email}
        action="none"
      />
      <div className="profile-summary">
        <div className="avatar sage large">{initials(memberName(member))}</div>
        <div>
          <strong>{member.department || "Unassigned department"}</strong>
          <span>
            <Mail size={13} />
            {member.email}
          </span>
        </div>
        <Status
          value={member.status === "inactive" ? "Deactivated" : "active"}
        />
      </div>
      <MemberAccess key={member.id} member={member} />
      <PatientAccess member={member} />
      <DepartmentHead member={member} />
    </>
  );
}
