"use client";
import { errorMessage } from "@heartbeat/shared/lib/errors";

import { useState } from "react";
import {
  Check,
  Clock3,
  Download,
  LockKeyhole,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { FieldError } from "@heartbeat/shared/components/field-error";
import { savePolicy } from "@heartbeat/shared/lib/operations";
import { formatDate, type WorkspacePolicy } from "@heartbeat/shared/lib/model";
import {
  Enforcement,
  EnforcementKey,
} from "@heartbeat/shared/components/enforcement";

export default function PoliciesPage() {
  const { policy, workspace, reload, notify } = useWorkspace();
  const [draft, setDraft] = useState<WorkspacePolicy>(
    policy || {
      id: workspace.id,
      workspace_id: workspace.id,
      require_recording_authorization: true,
      allow_audio_download: true,
      allow_internal_referrals: true,
      offline_access: "Disabled",
      retention_days: 365,
      retention_hold: false,
      policy_notes: "",
      updated_at: new Date().toISOString(),
    },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <PageHeading
        title="Organization policies"
        description="Set expectations for recording, collaboration and record handling."
        action="none"
      />
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await savePolicy({
              ...draft,
              updated_at: new Date().toISOString(),
            });
            await reload();
            notify("Organization policy saved.");
          } catch (failure) {
            setError(errorMessage(failure, "Policy could not be saved."));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="settings-columns">
          <div className="settings-sections">
            <section className="panel policy-section">
              <div className="policy-heading">
                <div className="feature-icon">
                  <ShieldCheck size={21} />
                </div>
                <div>
                  <h2>Recording authorization</h2>
                  <p>Keep the patient’s choice visible in every examination.</p>
                </div>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Confirm authorization before capture</strong>
                  <Enforcement level="server" />
                  <p>
                    The clinician must confirm patient identity and permission
                    before recording begins.
                  </p>
                </div>
                <span className="status green">
                  <Check size={13} />
                  Always required
                </span>
              </div>
            </section>
            <section className="panel policy-section">
              <div className="policy-heading">
                <div className="feature-icon">
                  <Users size={21} />
                </div>
                <div>
                  <h2>Sharing and collaboration</h2>
                  <p>
                    Control the ways clinical information leaves an examination.
                  </p>
                </div>
              </div>
              <label className="setting-row">
                <div>
                  <strong>Internal clinical referrals</strong>
                  <Enforcement level="server" />
                  <p>
                    Allow clinicians to refer signed examinations to another
                    clinician in this workspace.
                  </p>
                </div>
                <input
                  className="switch"
                  type="checkbox"
                  checked={draft.allow_internal_referrals}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      allow_internal_referrals: event.target.checked,
                    })
                  }
                />
              </label>
              <label className="setting-row">
                <div>
                  <strong>Audio file downloads</strong>
                  <Enforcement level="app" />
                  <p>
                    Show the download action to clinicians with recording
                    access. Clinicians who can play audio can still capture
                    it, so this is not a security control.
                  </p>
                </div>
                <input
                  className="switch"
                  type="checkbox"
                  checked={draft.allow_audio_download}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      allow_audio_download: event.target.checked,
                    })
                  }
                />
              </label>
            </section>
            <section className="panel policy-section">
              <div className="policy-heading">
                <div className="feature-icon">
                  <LockKeyhole size={21} />
                </div>
                <div>
                  <h2>Offline access</h2>
                  <p>
                    Whether recordings may be kept on a stethoscope without a
                    connection.
                  </p>
                </div>
              </div>
              <div className="form-fields compact">
                <label>
                  <span>
                    Device offline policy <Enforcement level="recorded" />
                  </span>
                  <select
                    value={draft.offline_access}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        offline_access: event.target
                          .value as WorkspacePolicy["offline_access"],
                      })
                    }
                  >
                    <option>Disabled</option>
                    <option>Authorized device only</option>
                  </select>
                </label>
                <p className="helper">
                  This records your organization’s offline policy. Offline
                  recording is not available in this app.
                </p>
              </div>
            </section>
            <section className="panel policy-section">
              <div className="policy-heading">
                <div className="feature-icon">
                  <Clock3 size={21} />
                </div>
                <div>
                  <h2>Retention and preservation</h2>
                  <p>Document how long records should be kept.</p>
                </div>
              </div>
              <div className="form-fields compact">
                <label>
                  <span>
                    Retention target in days <Enforcement level="recorded" />
                  </span>
                  <input
                    type="number"
                    min={30}
                    max={3650}
                    required
                    value={draft.retention_days}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        retention_days: Number(event.target.value),
                      })
                    }
                  />
                </label>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={draft.retention_hold}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        retention_hold: event.target.checked,
                      })
                    }
                  />
                  <span>
                    Preservation hold in effect
                    <small>
                      A preservation hold means records must be kept until the
                      hold is lifted.
                    </small>
                  </span>
                </label>
                <label>
                  Policy notes
                  <textarea
                    rows={4}
                    maxLength={3000}
                    value={draft.policy_notes}
                    onChange={(event) =>
                      setDraft({ ...draft, policy_notes: event.target.value })
                    }
                    placeholder="Policy owner, review date, or approved handling instructions."
                  />
                </label>
                <p className="helper">
                  This records your retention policy. Saving it does not
                  automatically delete records.
                </p>
                <FieldError message={error} />
              </div>
            </section>
          </div>
          <aside className="panel policy-summary">
            <ShieldCheck size={27} />
            <h3>Policy summary</h3>
            <p>
              These policies belong to {workspace.name}. Changes apply to the
              current workspace.
            </p>
            <dl>
              <div>
                <dt>Recording authorization</dt>
                <dd>Required</dd>
              </div>
              <div>
                <dt>Internal referrals</dt>
                <dd>
                  {draft.allow_internal_referrals ? "Enabled" : "Disabled"}
                </dd>
              </div>
              <div>
                <dt>Audio downloads</dt>
                <dd>{draft.allow_audio_download ? "Enabled" : "Disabled"}</dd>
              </div>
              <div>
                <dt>Preservation hold</dt>
                <dd>{draft.retention_hold ? "Active" : "None recorded"}</dd>
              </div>
            </dl>
            <EnforcementKey />
            <span className="subtle">
              Last saved {policy ? formatDate(policy.updated_at) : "not yet"}
            </span>
          </aside>
        </div>
        <div className="page-save-bar">
          <p>Review changes before applying them to the organization.</p>
          <button className="button primary" disabled={busy}>
            <Check size={16} />
            {busy ? "Saving…" : "Save policy changes"}
          </button>
        </div>
      </form>
    </>
  );
}
