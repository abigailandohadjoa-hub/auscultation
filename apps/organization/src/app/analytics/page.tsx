"use client";
import { errorMessage } from "@heartbeat/shared/lib/errors";
import { useEffect, useMemo, useState } from "react";
import {
  AudioLines,
  ClipboardList,
  Download,
  FileCheck2,
  Heart,
  Wind,
} from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { Metric } from "@heartbeat/shared/components/metric";
import { SectionTitle } from "@heartbeat/shared/components/ui";
import { FieldError } from "@heartbeat/shared/components/field-error";
import { downloadCsv } from "@heartbeat/shared/lib/download";
import { supabase } from "@heartbeat/shared/lib/supabase";

type Summary = {
  exams_total: number;
  signed_total: number;
  draft_total: number;
  heart_total: number;
  lungs_total: number;
  combined_total: number;
  recordings_total: number;
  daily: { day: string; count: number }[];
};

export default function AnalyticsPage() {
  const { workspace, activities } = useWorkspace();
  const [days, setDays] = useState(30);
  const [cloud, setCloud] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const start = useMemo(() => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - days + 1);
    return date.toISOString();
  }, [days]);
  useEffect(() => {
    if (!supabase) return;
    let current = true;
    setLoading(true);
    setError("");
    supabase
      .rpc("organization_activity_summary", {
        target_workspace: workspace.id,
        period_start: start,
      })
      .then(({ data, error: failure }) => {
        if (!current) return;
        if (failure) {
          setError(
            errorMessage(
              failure,
              "Couldn’t load activity. Try refreshing the page.",
            ),
          );
          setCloud(null);
        } else setCloud(data as Summary);
        setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [workspace.id, start, activities[0]?.id]);
  const summary: Summary = cloud || {
    exams_total: 0,
    signed_total: 0,
    draft_total: 0,
    heart_total: 0,
    lungs_total: 0,
    combined_total: 0,
    recordings_total: 0,
    daily: [],
  };
  const daily = Array.from({ length: days }, (_, index) => {
    const date = new Date(start);
    date.setDate(date.getDate() + index);
    const day = date.toLocaleDateString("en-CA");
    const count = summary.daily.find((item) => item.day === day)?.count || 0;
    return {
      day,
      count,
      label: date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
      }),
    };
  });
  const max = Math.max(1, ...daily.map((day) => day.count));
  return (
    <>
      <PageHeading
        title="Clinical activity"
        description="Understand how your organization is using heart and lung examinations."
        action="none"
      >
        <div className="heading-actions">
          <select
            className="filter-select"
            aria-label="Reporting period"
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
          <button
            className="button secondary"
            disabled={loading || !!error}
            onClick={() =>
              downloadCsv(
                "clinical-activity.csv",
                ["Date", "Examinations"],
                daily.map((item) => [item.day, item.count]),
              )
            }
          >
            <Download size={16} />
            Export report
          </button>
        </div>
      </PageHeading>
      <FieldError message={error} />
      <div className="metrics-grid" aria-busy={loading}>
        <Metric
          label="Examinations"
          value={cloud ? summary.exams_total : null}
          detail={`Created in the last ${days} days`}
          icon={ClipboardList}
        />
        <Metric
          label="Signed assessments"
          value={cloud ? summary.signed_total : null}
          detail={
            summary.exams_total
              ? `${Math.round((summary.signed_total / summary.exams_total) * 100)}% of examinations finalized`
              : "No examinations in this period"
          }
          icon={FileCheck2}
          tint="blue"
        />
        <Metric
          label="Audio recordings"
          value={cloud ? summary.recordings_total : null}
          detail="Saved clips in this period"
          icon={AudioLines}
          tint="peach"
        />
      </div>
      <section className="panel report-chart">
        <SectionTitle title="Examinations over time" />
        <div
          className="bar-chart"
          role="img"
          aria-label={`${summary.exams_total} examinations over the last ${days} days`}
        >
          {daily.map((day, index) => (
            <div className="bar-column" key={day.day}>
              <span className="bar-value">
                {day.count > 0 ? day.count : ""}
              </span>
              <div className="bar-track">
                <i
                  title={`${day.label}: ${day.count} examinations`}
                  style={{
                    height: `${(day.count / max) * 100}%`,
                    minHeight: day.count ? 4 : 0,
                  }}
                />
              </div>
              <small>
                {index === 0 || index === daily.length - 1 || days <= 7
                  ? day.label
                  : ""}
              </small>
            </div>
          ))}
        </div>
        {loading && (
          <p className="helper card-padding" role="status">
            Loading organization totals…
          </p>
        )}
      </section>
      <div className="bottom-grid report-bottom">
        <section className="panel">
          <SectionTitle title="Examination modes" />
          <div className="report-mode-list">
            {[
              { label: "Heart", count: summary.heart_total, Icon: Heart },
              { label: "Lungs", count: summary.lungs_total, Icon: Wind },
              {
                label: "Heart & lungs",
                count: summary.combined_total,
                Icon: AudioLines,
              },
            ].map(({ label, count, Icon }) => (
              <div key={label}>
                <span>
                  <Icon size={18} />
                  {label}
                </span>
                <div className="mix-track">
                  <i
                    style={{
                      width: `${summary.exams_total ? (count / summary.exams_total) * 100 : 0}%`,
                    }}
                  />
                </div>
                <strong>{count}</strong>
              </div>
            ))}
          </div>
        </section>
        <section className="panel summary-card">
          <FileCheck2 size={23} />
          <h3>Completion and signal quality</h3>
          <div>
            <span>Awaiting clinical completion</span>
            <strong>{summary.draft_total}</strong>
          </div>
          <div>
            <span>Recordings awaiting quality assessment</span>
            <strong>{summary.recordings_total}</strong>
          </div>
          <p>
            Automated signal-quality scoring will be added with validated audio
            processing. Saved recordings currently remain unassessed.
          </p>
        </section>
      </div>
      <p className="page-footnote">
        Aggregate activity for {workspace.name}. This report contains counts and
        workflow status.
      </p>
    </>
  );
}
