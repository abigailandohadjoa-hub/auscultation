"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { Dialog, Empty, Status } from "@heartbeat/shared/components/ui";
import { FieldError } from "@heartbeat/shared/components/field-error";
import { errorMessage } from "@heartbeat/shared/lib/errors";
import {
  PlatformHeading,
  RoleRequired,
  usePlatform,
  usePlatformData,
} from "../../components/platform-layout";
import {
  hasRole,
  loadStaff,
  platformRoles,
  roleDescriptions,
  roleLabels,
  saveStaff,
  type PlatformRole,
  type StaffMember,
} from "../../lib/platform";

export default function StaffPage() {
  const { access } = usePlatform();
  const allowed = hasRole(access, "platform_admin");
  const { data, error } = usePlatformData(() =>
    allowed ? loadStaff() : Promise.resolve([]),
  );
  const [editing, setEditing] = useState<StaffMember | "new" | null>(null);
  if (!allowed) return <RoleRequired roles={["platform_admin"]} />;
  return (
    <>
      <PlatformHeading
        title="Platform team"
        description="Each person gets only the roles they need. No platform role can open patient records."
      >
        <button className="button primary" onClick={() => setEditing("new")}>
          <UserPlus size={17} />
          Add person
        </button>
      </PlatformHeading>
      <FieldError message={error} />
      <section className="panel">
        {data && !data.length ? (
          <Empty title="No one yet">Add the first member of the platform team.</Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Roles</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(data ?? []).map((member) => (
                  <tr key={member.user_id}>
                    <td>
                      <strong>{member.display_name}</strong>
                      <small className="table-subline">{member.email}</small>
                    </td>
                    <td>{member.roles.map((role) => roleLabels[role]).join(", ")}</td>
                    <td>
                      <Status value={member.status} />
                    </td>
                    <td>
                      <button
                        className="text-button"
                        onClick={() => setEditing(member)}
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="panel">
        <div className="section-title">
          <h2>What each role can do</h2>
        </div>
        <dl className="platform-facts single">
          {platformRoles.map((role) => (
            <div key={role}>
              <dt>{roleLabels[role]}</dt>
              <dd>{roleDescriptions[role]}</dd>
            </div>
          ))}
        </dl>
      </section>
      {editing && (
        <StaffDialog
          member={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function StaffDialog({
  member,
  onClose,
}: {
  member: StaffMember | null;
  onClose: () => void;
}) {
  const { refresh, notify, setBusy: setShellBusy } = usePlatform();
  const [email, setEmail] = useState(member?.email ?? "");
  const [name, setName] = useState(member?.display_name ?? "");
  const [roles, setRoles] = useState<PlatformRole[]>(member?.roles ?? []);
  const [status, setStatus] = useState(member?.status ?? "active");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog
      busy={busy}
      title={member ? `Edit ${member.display_name}` : "Add to the platform team"}
      subtitle={
        member
          ? member.email
          : "The person needs a HeartBeat account with a verified email first."
      }
      onClose={onClose}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setShellBusy(true);
          setError("");
          try {
            await saveStaff(email, name, roles, status);
            notify(member ? "Platform access updated." : "Added to the platform team.");
            refresh();
            onClose();
          } catch (failure) {
            setError(errorMessage(failure, "Platform access could not be saved."));
          } finally {
            setBusy(false);
            setShellBusy(false);
          }
        }}
      >
        <div className="form-fields">
          {!member && (
            <label>
              Account email
              <input
                type="email"
                required
                value={email}
                disabled={busy}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
          )}
          <label>
            Name
            <input
              required
              minLength={2}
              maxLength={150}
              value={name}
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <fieldset className="role-choices">
            <legend>Roles</legend>
            {platformRoles.map((role) => (
              <label className="checkbox-label" key={role}>
                <input
                  type="checkbox"
                  checked={roles.includes(role)}
                  disabled={busy}
                  onChange={(event) =>
                    setRoles(
                      event.target.checked
                        ? [...roles, role]
                        : roles.filter((item) => item !== role),
                    )
                  }
                />
                <span>
                  {roleLabels[role]}
                  <small>{roleDescriptions[role]}</small>
                </span>
              </label>
            ))}
          </fieldset>
          {member && (
            <label>
              Status
              <select
                value={status}
                disabled={busy}
                onChange={(event) =>
                  setStatus(event.target.value as "active" | "inactive")
                }
              >
                <option value="active">Active</option>
                <option value="inactive">Removed from the team</option>
              </select>
            </label>
          )}
          <FieldError message={error} />
        </div>
        <div className="dialog-footer">
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button className="button primary" disabled={busy || !roles.length}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
