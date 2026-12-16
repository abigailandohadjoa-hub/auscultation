"use client";
import { useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  AudioLines,
  CalendarDays,
  ClipboardList,
  Plus,
  UserRound,
} from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { ExaminationTable } from "@heartbeat/shared/components/examination-table";
import { Empty, ModeIcon, Status } from "@heartbeat/shared/components/ui";
import { ageFromDate, formatDate, initials } from "@heartbeat/shared/lib/model";

export default function PatientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { patients, exams, recordings, workspace, openModal } = useWorkspace();
  const [tab, setTab] = useState("Examinations");
  const [mode, setMode] = useState("All");
  const patient = patients.find((item) => item.id === id);
  if (!patient)
    return (
      <section className="panel">
        <Empty title="Patient unavailable">
          This record is unavailable in your current workspace.
        </Empty>
        <Link className="button secondary" href="/patients">
          Return to patients
        </Link>
      </section>
    );
  const history = exams.filter((exam) => exam.patient_id === id);
  const clips = recordings.filter(
    (clip) =>
      !clip.superseded_by && history.some((exam) => exam.id === clip.exam_id),
  );
  const filtered = history.filter(
    (exam) =>
      mode === "All" || exam.mode === mode || exam.mode === "Heart & lungs",
  );
  return (
    <>
      <PageHeading
        title={patient.full_name}
        description={`${patient.reference} · ${workspace.name}`}
        action="none"
      >
        <button
          className="button primary"
          onClick={() => openModal({ type: "new-exam", patientId: patient.id })}
        >
          <Plus size={17} />
          New examination
        </button>
      </PageHeading>
      <section className="panel patient-summary">
        <div className="avatar sage large">{initials(patient.full_name)}</div>
        <div>
          <span className="eyebrow">PATIENT RECORD</span>
          <h2>{patient.full_name}</h2>
          <p>{patient.reference}</p>
        </div>
        <dl>
          <div>
            <dt>Date of birth</dt>
            <dd>{formatDate(patient.date_of_birth)}</dd>
          </div>
          <div>
            <dt>Age / sex</dt>
            <dd>
              {ageFromDate(patient.date_of_birth)} years · {patient.sex}
            </dd>
          </div>
          <div>
            <dt>Record added</dt>
            <dd>{formatDate(patient.created_at)}</dd>
          </div>
        </dl>
      </section>
      <div className="patient-content-grid">
        <section className="panel">
          <div className="list-toolbar">
            <div className="tabs">
              {["Examinations", "Recordings"].map((value) => (
                <button
                  key={value}
                  className={tab === value ? "active" : ""}
                  onClick={() => setTab(value)}
                >
                  {value}
                  <span className="tab-count">
                    {value === "Examinations" ? history.length : clips.length}
                  </span>
                </button>
              ))}
            </div>
            {tab === "Examinations" && (
              <select
                className="filter-select"
                aria-label="Filter examination mode"
                value={mode}
                onChange={(event) => setMode(event.target.value)}
              >
                <option>All</option>
                <option>Heart</option>
                <option>Lungs</option>
              </select>
            )}
          </div>
          {tab === "Examinations" ? (
            <ExaminationTable rows={filtered} />
          ) : clips.length ? (
            <div className="recording-library">
              {clips.map((clip) => (
                <div className="library-clip" key={clip.id}>
                  <div className="feature-icon">
                    <ModeIcon mode={clip.mode} size={22} />
                  </div>
                  <div>
                    <strong>{clip.site}</strong>
                    <span>
                      {clip.mode} · {clip.duration}s ·{" "}
                      {formatDate(clip.created_at)}
                    </span>
                    <small>
                      Source {clip.source} · Quality{" "}
                      {clip.quality.toLowerCase()}
                    </small>
                  </div>
                  <Link
                    className="text-button"
                    href={`/examinations/${clip.exam_id}`}
                  >
                    Review recording
                  </Link>
                </div>
              ))}
            </div>
          ) : (
            <Empty title="No audio in this record yet">
              Recordings from heart and lung examinations will appear here.
            </Empty>
          )}
        </section>
        <aside className="detail-aside">
          <section className="panel summary-card">
            <ClipboardList size={22} />
            <h3>Examination history</h3>
            <div>
              <span>Total examinations</span>
              <strong>{history.length}</strong>
            </div>
            <div>
              <span>Signed assessments</span>
              <strong>
                {history.filter((exam) => exam.status === "Signed").length}
              </strong>
            </div>
            <div>
              <span>Audio recordings</span>
              <strong>{clips.length}</strong>
            </div>
            {history[0] && (
              <p>Most recent examination {formatDate(history[0].created_at)}</p>
            )}
          </section>
          <section className="panel summary-card">
            <UserRound size={22} />
            <h3>Verify before capture</h3>
            <p>
              Confirm the patient’s identity and recording authorization at the
              start of each encounter.
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}
