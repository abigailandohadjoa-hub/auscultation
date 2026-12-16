"use client";

import Link from "next/link";
import { CloudUpload, Mail, LifeBuoy, Building2 } from "lucide-react";
import { Metric } from "@heartbeat/shared/components/metric";
import { FieldError } from "@heartbeat/shared/components/field-error";
import {
  PlatformHeading,
  usePlatformData,
} from "../../components/platform-layout";
import { dateTime, loadReliability, timeAgo } from "../../lib/platform";

export default function ReliabilityPage() {
  const { data, error } = usePlatformData(loadReliability);
  const stalled = data?.stalled_uploads.reduce((sum, row) => sum + row.count, 0);
  const failed = data?.email_failures.reduce((sum, row) => sum + row.count, 0);
  return (
    <>
      <PlatformHeading
        title="Reliability"
        description="Signals that something is going wrong for organizations, from counts only. Refreshes every 30 seconds."
      />
      <FieldError message={error} />
      <div className="metrics-grid">
        <Metric
          label="Stalled uploads"
          value={stalled ?? null}
          detail="Reserved over 30 minutes ago, never finished"
          icon={CloudUpload}
          tint="peach"
        />
        <Metric
          label="Failed invitation emails"
          value={failed ?? null}
          detail="In the last 7 days"
          icon={Mail}
          tint="blue"
        />
        <Metric
          label="Open escalations"
          value={data ? data.open_escalations : null}
          detail={
            data
              ? Object.entries(data.escalations_by_team)
                  .map(([team, count]) => `${team}: ${count}`)
                  .join(" · ") || "None"
              : "By responsible team"
          }
          icon={LifeBuoy}
        />
        <Metric
          label="Active organizations"
          value={data ? data.organizations_active : null}
          detail={data ? `${data.clinicians_active} active clinicians` : ""}
          icon={Building2}
        />
      </div>
      <div className="platform-columns">
        <section className="panel">
          <div className="section-title">
            <h2>Stalled uploads by organization</h2>
          </div>
          {data?.stalled_uploads.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Organization</th>
                    <th>Uploads</th>
                    <th>Oldest</th>
                  </tr>
                </thead>
                <tbody>
                  {data.stalled_uploads.map((row) => (
                    <tr key={row.workspace_id}>
                      <td>
                        <Link href={`/organizations/${row.workspace_id}`}>
                          {row.workspace_name}
                        </Link>
                      </td>
                      <td>{row.count}</td>
                      <td title={dateTime(row.oldest)}>{timeAgo(row.oldest)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="platform-quiet">
              Every reserved upload has finished or been cancelled.
            </p>
          )}
          <p className="helper">
            A stalled upload usually means a clinician lost connection while
            saving. The recording stays on their device until they retry from
            Saved uploads.
          </p>
        </section>
        <section className="panel">
          <div className="section-title">
            <h2>Invitation email failures</h2>
          </div>
          {data?.email_failures.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Organization</th>
                    <th>Failures</th>
                    <th>Latest</th>
                  </tr>
                </thead>
                <tbody>
                  {data.email_failures.map((row) => (
                    <tr key={row.workspace_id}>
                      <td>
                        <Link href={`/organizations/${row.workspace_id}`}>
                          {row.workspace_name}
                        </Link>
                      </td>
                      <td>{row.count}</td>
                      <td title={dateTime(row.latest)}>{timeAgo(row.latest)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="platform-quiet">No invitation emails failed this week.</p>
          )}
        </section>
        {data && (
          <section className="panel">
            <div className="section-title">
              <h2>Use this week</h2>
            </div>
            <dl className="platform-facts">
              <div>
                <dt>Examinations started</dt>
                <dd>{data.exams_7d}</dd>
              </div>
              <div>
                <dt>Recordings stored</dt>
                <dd>{data.recordings_7d}</dd>
              </div>
              <div>
                <dt>Awaiting review</dt>
                <dd>{data.organizations_awaiting_review} organizations</dd>
              </div>
              <div>
                <dt>Waiting on the organization</dt>
                <dd>{data.organizations_information_requested} organizations</dd>
              </div>
            </dl>
          </section>
        )}
      </div>
    </>
  );
}
