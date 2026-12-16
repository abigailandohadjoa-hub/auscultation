"use client";

import Link from "next/link";
import {
  ChevronRight,
  Building2,
  ClipboardList,
  HeartPulse,
  ShieldCheck,
  Stethoscope,
  Users,
} from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { ExaminationTable } from "@heartbeat/shared/components/examination-table";
import { Metric } from "@heartbeat/shared/components/metric";
import {
  ModeIcon,
  SectionTitle,
  Status,
} from "@heartbeat/shared/components/ui";

export default function ClinicianOverviewPage() {
  const { snapshot, patients, exams, workspace, openModal } = useWorkspace();
  const draft = exams.find((exam) => exam.status === "Draft");
  const draftPatient = patients.find(
    (patient) => patient.id === draft?.patient_id,
  );
  const signed = exams.filter((exam) => exam.status === "Signed").length;

  return (
    <>
      <PageHeading
        title="Clinical overview"
        description="Review patients, continue examinations and review signed assessments."
      />
      <div className="metrics-grid">
        <Metric
          label="Patients"
          value={patients.length}
          detail="In this organization"
          icon={Users}
        />
        <Metric
          label="Examinations to complete"
          value={exams.length - signed}
          detail="Drafts and examinations for review"
          icon={Stethoscope}
          tint="blue"
        />
        <Metric
          label="Signed examinations"
          value={signed}
          detail="Finalized clinical assessments"
          icon={ClipboardList}
          tint="peach"
        />
      </div>
      <div className="clinical-grid">
        <section className="continue-card">
          <div>
            <span className="eyebrow">EXAMINATIONS</span>
            <h2>
              {draftPatient
                ? "Continue a draft examination"
                : "Start a new examination"}
            </h2>
            <p>
              {draftPatient
                ? `${draftPatient.full_name} · ${draft?.mode} examination`
                : "Start a heart or lung examination in your workspace."}
            </p>
            <button
              className="button primary"
              onClick={() =>
                openModal(
                  draft ? { type: "exam", id: draft.id } : { type: "new-exam" },
                )
              }
            >
              {draft ? "Continue examination" : "Start an examination"}
              <ChevronRight size={16} />
            </button>
          </div>
        </section>
        <section className="panel device-card">
          <div className="device-card-top">
            <div className="feature-icon">
              <Stethoscope size={23} />
            </div>
            <span className="status neutral">
              <span />
              Pairing unavailable
            </span>
          </div>
          <h3>Your stethoscope</h3>
          <p>
            Stethoscope pairing is not available yet. You can check your
            microphone input.
          </p>
          <Link className="text-button" href="/devices">
            Check audio input
            <ChevronRight size={16} />
          </Link>
        </section>
      </div>
      <section className="panel examinations-panel">
        <div className="section-title">
          <h2>Recent examinations</h2>
          <Link className="text-button" href="/examinations">
            View all examinations
            <ChevronRight size={16} />
          </Link>
        </div>
        <ExaminationTable rows={exams.slice(0, 5)} />
      </section>
      <div className="bottom-grid">
        <section className="panel quick-panel">
          <SectionTitle title="Examinations by type" />
          <div className="mix-list">
            {(["Heart", "Lungs", "Heart & lungs"] as const).map((mode) => (
              <div key={mode}>
                <span>
                  <ModeIcon mode={mode} />
                  {mode}
                </span>
                <div className="mix-track">
                  <i
                    style={{
                      width: `${exams.length ? (exams.filter((exam) => exam.mode === mode).length / exams.length) * 100 : 0}%`,
                    }}
                  />
                </div>
                <strong>
                  {exams.filter((exam) => exam.mode === mode).length}
                </strong>
              </div>
            ))}
          </div>
        </section>
        <section className="panel activity-panel">
          <SectionTitle
            title="Workspace activity"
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
                  ? "Independent practice workspace"
                  : "Hospital and clinic workspace"}
              </p>
            </div>
            <Status value={workspace.status} />
          </div>
          <div className="activity-entry">
            <div className="activity-symbol">
              <ShieldCheck size={17} />
            </div>
            <div>
              <strong>{signed} examinations signed</strong>
              <p>Clinical assessments finalized in this workspace</p>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
