"use client";
import { useState } from "react";
import { AudioLines, Cloud, Database, FileText, RefreshCw } from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { Metric } from "@heartbeat/shared/components/metric";
import { Empty, ModeIcon, Status } from "@heartbeat/shared/components/ui";
import { discardRecordingUpload } from "@heartbeat/shared/lib/repository";
import { errorMessage } from "@heartbeat/shared/lib/errors";
import { formatDate } from "@heartbeat/shared/lib/model";

export default function SyncPage() {
  const {
    snapshot,
    workspace,
    exams,
    recordings,
    online,
    reload,
    notify,
    membership,
  } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const pending = snapshot.recordings.filter(
    (clip) =>
      clip.workspace_id === workspace.id && clip.upload_status === "pending",
  );
  return (
    <>
      <PageHeading
        title="Storage & synchronization"
        description="Track saved audio and resolve incomplete uploads."
        action="none"
      >
        <button
          className="button secondary"
          disabled={busy || !online}
          onClick={async () => {
            setBusy(true);
            try {
              await reload();
              notify("Storage status refreshed.");
            } catch (failure) {
              notify(errorMessage(failure));
            } finally {
              setBusy(false);
            }
          }}
        >
          <RefreshCw size={16} className={busy ? "spin" : ""} />
          Refresh status
        </button>
      </PageHeading>
      <div className="connection-summary">
        <div className="feature-icon">
          <Cloud size={24} />
        </div>
        <div>
          <h2>{online ? "Recording storage" : "Connection unavailable"}</h2>
          <p>
            An internet connection is required to save records and recordings.
            Unsaved work is not stored for later upload.
          </p>
        </div>
        <Status value={online ? "Online" : "Offline"} />
      </div>
      <div className="metrics-grid">
        <Metric
          label="Examination records"
          value={exams.length}
          detail="In this organization"
          icon={FileText}
        />
        <Metric
          label="Completed audio files"
          value={recordings.length}
          detail="Saved and available to review"
          icon={AudioLines}
          tint="blue"
        />
        <Metric
          label="Incomplete uploads"
          value={pending.length}
          detail="Complete or discard before signing"
          icon={Database}
          tint="peach"
        />
      </div>
      {pending.length > 0 && (
        <section className="panel">
          <div className="section-title">
            <h2>Uploads needing attention</h2>
          </div>
          <div className="help-content">
            <p className="helper">
              If the original recording page is still open, retry there. If the
              page was closed before the audio uploaded, discard the incomplete
              entry and capture a replacement.
            </p>
            {pending.map((clip) => (
              <div className="activity-entry" key={clip.id}>
                <ModeIcon mode={clip.mode} />
                <div>
                  <strong>{clip.site}</strong>
                  <p>
                    {formatDate(clip.created_at)} · {clip.duration}s
                  </p>
                </div>
                <button
                  className="text-button destructive"
                  disabled={
                    busy ||
                    !online ||
                    (clip.created_by !== snapshot.user_id &&
                      membership?.role !== "owner")
                  }
                  onClick={async () => {
                    if (
                      !window.confirm(
                        "Discard this incomplete upload? A completed recording cannot be discarded here.",
                      )
                    )
                      return;
                    setBusy(true);
                    try {
                      await discardRecordingUpload(clip);
                      await reload();
                      notify("Incomplete upload discarded.");
                    } catch (failure) {
                      notify(errorMessage(failure));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Discard incomplete upload
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="panel">
        <div className="section-title">
          <h2>Saved recordings</h2>
          <span className="subtle">{recordings.length} recordings</span>
        </div>
        {!recordings.length ? (
          <Empty title="No completed recordings yet">
            Saved recordings appear here once uploading is complete.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Recording</th>
                  <th>Captured</th>
                  <th>Storage</th>
                  <th>Quality</th>
                </tr>
              </thead>
              <tbody>
                {recordings.map((clip) => (
                  <tr key={clip.id}>
                    <td>
                      <span className="exam-mode">
                        <ModeIcon mode={clip.mode} />
                        {clip.site}
                      </span>
                      <small className="table-subline">
                        {clip.duration}s · {clip.source}
                      </small>
                    </td>
                    <td>{formatDate(clip.created_at)}</td>
                    <td>
                      <Status value="Saved" />
                    </td>
                    <td>
                      <Status value={clip.quality} />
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
