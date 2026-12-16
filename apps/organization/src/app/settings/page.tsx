"use client";
import { useState } from "react";
import Link from "next/link";
import { Building2, ShieldCheck, UserRound } from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { FieldError } from "@heartbeat/shared/components/field-error";
import { ReadonlyDetails } from "@heartbeat/shared/components/readonly-details";
import { SubmitButton } from "@heartbeat/shared/components/forms/submit-button";
import { Status } from "@heartbeat/shared/components/ui";
import { renameWorkspace } from "@heartbeat/shared/lib/operations";
import { errorMessage } from "@heartbeat/shared/lib/errors";
import { personName } from "@heartbeat/shared/lib/identity";

export default function OrganizationSettingsPage() {
  const { workspace, membership, members, reload, notify } = useWorkspace();
  const [name, setName] = useState(workspace.name);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const changed = name.trim() !== workspace.name;
  return (
    <>
      <PageHeading
        title="Organization settings"
        description="Update your organization’s name and review account access."
        action="none"
      />
      <div className="settings-columns">
        <div className="settings-sections">
          <section className="panel">
            <div className="section-title">
              <h2>Organization details</h2>
              <Building2 size={20} aria-hidden="true" />
            </div>
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                if (!changed) return;
                setBusy(true);
                setError("");
                try {
                  await renameWorkspace(workspace.id, name);
                  await reload();
                  setName(name.trim());
                  notify("Organization name updated.");
                } catch (failure) {
                  setError(
                    errorMessage(
                      failure,
                      "Couldn’t update the organization name. Try again.",
                    ),
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div className="form-fields">
                <label>
                  Organization name
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    required
                    minLength={2}
                    maxLength={120}
                    autoComplete="organization"
                    disabled={busy}
                  />
                </label>
                <ReadonlyDetails
                  items={[
                    {
                      label: "Organization type",
                      value:
                        workspace.kind === "independent"
                          ? "Independent practice"
                          : "Hospital or clinic",
                    },
                    {
                      label: "Verification",
                      value: <Status value={workspace.status} />,
                    },
                  ]}
                />
                <FieldError message={error} />
              </div>
              <div className="dialog-footer">
                {changed && (
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() => {
                      setName(workspace.name);
                      setError("");
                    }}
                  >
                    Discard changes
                  </button>
                )}
                <SubmitButton
                  busy={busy}
                  disabled={!changed}
                  label="Save changes"
                  busyLabel="Saving changes…"
                  intent="save"
                />
              </div>
            </form>
          </section>
          <section className="panel">
            <div className="section-title">
              <h2>Your account</h2>
              <UserRound size={20} aria-hidden="true" />
            </div>
            <div className="settings-content">
              <ReadonlyDetails
                items={[
                  {
                    label: "Signed-in email",
                    value: membership?.email || "Not available",
                  },
                  {
                    label: "Your role",
                    value: membership ? (
                      <Status value={membership.role} />
                    ) : (
                      "Not available"
                    ),
                  },
                ]}
              />
            </div>
          </section>
        </div>
        <aside className="detail-aside">
          <section className="panel summary-card">
            <ShieldCheck size={23} aria-hidden="true" />
            <h3>Organization owner</h3>
            {members
              .filter((member) => member.role === "owner")
              .map((owner) => (
                <div className="owner-row" key={owner.id}>
                  {personName(owner.display_name, "") && (
                    <strong>{personName(owner.display_name, "")}</strong>
                  )}
                  <span>{owner.email}</span>
                </div>
              ))}
            <p>
              Contact support if your organization needs to transfer ownership.
            </p>
            <Link className="text-button" href="/support">
              Contact support
            </Link>
          </section>
          <section className="panel summary-card">
            <Building2 size={23} aria-hidden="true" />
            <h3>Manage your organization</h3>
            <Link className="text-button" href="/team">
              People and roles
            </Link>
            <Link className="text-button" href="/departments">
              Departments
            </Link>
            <Link className="text-button" href="/policies">
              Recording and sharing policies
            </Link>
            <Link className="text-button" href="/activity">
              Activity history
            </Link>
          </section>
        </aside>
      </div>
    </>
  );
}
