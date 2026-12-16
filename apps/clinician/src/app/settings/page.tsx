"use client";
import { errorMessage } from "@heartbeat/shared/lib/errors";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Check,
  Headphones,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { FieldError } from "@heartbeat/shared/components/field-error";
import { Status } from "@heartbeat/shared/components/ui";
import { ReadonlyDetails } from "@heartbeat/shared/components/readonly-details";
import { personName } from "@heartbeat/shared/lib/identity";
import { updateProfile } from "@heartbeat/shared/lib/operations";
import {
  defaultPreferences,
  readPreferences,
  writePreferences,
  type RecordingPreferences,
} from "@heartbeat/shared/lib/preferences";

export default function ClinicianSettingsPage() {
  const { snapshot, workspace, membership, policy, reload, notify } =
    useWorkspace();
  const [tab, setTab] = useState("Profile");
  const [name, setName] = useState(personName(snapshot.display_name, ""));
  const [preferences, setPreferences] =
    useState<RecordingPreferences>(defaultPreferences);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setPreferences(readPreferences(snapshot.user_id));
  }, [snapshot.user_id]);
  return (
    <>
      <PageHeading
        title="Clinician settings"
        description="Manage your profile and recording preferences."
        action="none"
      />
      <div className="settings-tabs tabs">
        {["Profile", "Recording preferences", "Workspace & privacy"].map(
          (value) => (
            <button
              key={value}
              className={tab === value ? "active" : ""}
              onClick={() => {
                setTab(value);
                setError("");
              }}
            >
              {value}
            </button>
          ),
        )}
      </div>
      {tab === "Profile" && (
        <div className="settings-columns">
          <section className="panel">
            <div className="section-title">
              <h2>Your profile</h2>
              <UserRound size={19} />
            </div>
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                setBusy(true);
                setError("");
                try {
                  await updateProfile(name);
                  await reload();
                  notify("Profile updated.");
                } catch (failure) {
                  setError(
                    errorMessage(failure, "Profile could not be saved."),
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div className="form-fields">
                <label>
                  Full name
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    minLength={2}
                    maxLength={150}
                    required
                    autoComplete="name"
                  />
                </label>
                <ReadonlyDetails
                  items={[
                    {
                      label: "Account email",
                      value: membership?.email || "Not available",
                    },
                  ]}
                />
                <p className="helper">
                  Your name appears with clinical work and organization
                  membership.
                </p>
                <FieldError message={error} />
              </div>
              <div className="dialog-footer">
                <button className="button primary" disabled={busy}>
                  <Check size={16} />
                  {busy ? "Saving…" : "Save profile"}
                </button>
              </div>
            </form>
          </section>
          <aside className="panel summary-card">
            <ShieldCheck size={23} />
            <h3>Your access</h3>
            <p>
              Organization roles control which records and management tools are
              available. Ask your workspace owner to review your role if access
              needs to change.
            </p>
            <div>
              <span>Current role</span>
              <strong className="capitalize">{membership?.role}</strong>
            </div>
            <div>
              <span>Workspace</span>
              <strong>{workspace.name}</strong>
            </div>
          </aside>
        </div>
      )}
      {tab === "Recording preferences" && (
        <section className="panel preferences-panel">
          <div className="section-title">
            <h2>Recording preferences</h2>
            <Headphones size={19} />
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              try {
                writePreferences(snapshot.user_id, preferences);
                notify("Recording preferences saved for this browser.");
                setError("");
              } catch {
                setError(
                  "Browser storage is unavailable. Preferences could not be saved.",
                );
              }
            }}
          >
            <div className="form-fields">
              <label>
                Default examination mode
                <select
                  value={preferences.default_mode}
                  onChange={(event) =>
                    setPreferences({
                      ...preferences,
                      default_mode: event.target
                        .value as RecordingPreferences["default_mode"],
                    })
                  }
                >
                  <option>Heart & lungs</option>
                  <option>Heart</option>
                  <option>Lungs</option>
                </select>
              </label>
              <label>
                Automatic stop per clip
                <select
                  value={preferences.max_clip_seconds}
                  onChange={(event) =>
                    setPreferences({
                      ...preferences,
                      max_clip_seconds: Number(
                        event.target.value,
                      ) as RecordingPreferences["max_clip_seconds"],
                    })
                  }
                >
                  <option value={30}>30 seconds</option>
                  <option value={60}>60 seconds</option>
                  <option value={120}>2 minutes</option>
                </select>
              </label>
              <label className="setting-row">
                <div>
                  <strong>Live waveform</strong>
                  <p>Show the microphone signal while recording.</p>
                </div>
                <input
                  className="switch"
                  type="checkbox"
                  checked={preferences.show_waveform}
                  onChange={(event) =>
                    setPreferences({
                      ...preferences,
                      show_waveform: event.target.checked,
                    })
                  }
                />
              </label>
              <p className="helper">
                These preferences apply to new recordings in this browser.
              </p>
              <FieldError message={error} />
            </div>
            <div className="dialog-footer">
              <button className="button primary">
                <Check size={16} />
                Save recording preferences
              </button>
            </div>
          </form>
        </section>
      )}
      {tab === "Workspace & privacy" && (
        <div className="settings-grid">
          <section className="panel">
            <div className="section-title">
              <h2>Current workspace</h2>
              <Building2 size={19} />
            </div>
            <dl className="details">
              <div>
                <dt>Name</dt>
                <dd>{workspace.name}</dd>
              </div>
              <div>
                <dt>Workspace type</dt>
                <dd>
                  {workspace.kind === "independent"
                    ? "Independent practice"
                    : "Hospital or clinic"}
                </dd>
              </div>
              <div>
                <dt>Access status</dt>
                <dd>
                  <Status value={workspace.status} />
                </dd>
              </div>
              <div>
                <dt>Audio downloads</dt>
                <dd>
                  {policy?.allow_audio_download === false
                    ? "Disabled by policy"
                    : "Permitted for authorized clinicians"}
                </dd>
              </div>
              <div>
                <dt>Internal referrals</dt>
                <dd>
                  {policy?.allow_internal_referrals === false
                    ? "Disabled by policy"
                    : "Enabled"}
                </dd>
              </div>
            </dl>
          </section>
          <section className="panel summary-card">
            <ShieldCheck size={23} />
            <h3>{"Records and access"}</h3>
            <p>
              {
                "Your organization controls access to patient records and recordings. Ask an administrator if you need a change to your access."
              }
            </p>
            <Link className="text-button" href="/sync">
              View storage and sync status
            </Link>
            <Link className="text-button" href="/support">
              Report an access or privacy issue
            </Link>
          </section>
        </div>
      )}
    </>
  );
}
