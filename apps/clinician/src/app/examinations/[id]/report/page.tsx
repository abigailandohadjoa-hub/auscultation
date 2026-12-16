"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { HeartPulse, Printer } from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { Empty, Status } from "@heartbeat/shared/components/ui";
import { ageFromDate, formatDate } from "@heartbeat/shared/lib/model";

export default function ExaminationReportPage() {
  const { id } = useParams<{ id: string }>();
  const { workspace, exams, recordings, members, devices, patientForExam } =
    useWorkspace();
  const exam = exams.find((item) => item.id === id);
  if (!exam || exam.status !== "Signed")
    return (
      <section className="panel">
        <Empty title="A signed examination is required">
          Complete the clinical review and sign the examination before opening
          its report.
        </Empty>
        <Link className="button secondary" href="/examinations">
          Return to examinations
        </Link>
      </section>
    );
  const patient = patientForExam(exam);
  const clinician = members.find(
    (member) => member.user_id === exam.created_by,
  );
  const signer = exam.signed_by
    ? members.find((member) => member.user_id === exam.signed_by)
    : undefined;
  const clips = recordings.filter(
    (clip) => clip.exam_id === exam.id && !clip.superseded_by,
  );
  const replacedCount = recordings.filter(
    (clip) => clip.exam_id === exam.id && clip.superseded_by,
  ).length;
  const original = exam.related_exam_id
    ? exams.find((item) => item.id === exam.related_exam_id)
    : undefined;
  const amendedBy = exams.find(
    (item) =>
      item.related_exam_id === exam.id &&
      item.relation === "Amendment" &&
      item.status === "Signed",
  );
  return (
    <>
      <div className="no-print">
        <PageHeading
          title="Examination report"
          description="Review the signed assessment and print a copy when needed."
          action="none"
        >
          <button className="button primary" onClick={() => window.print()}>
            <Printer size={17} />
            Print report
          </button>
        </PageHeading>
      </div>
      <article className="panel clinical-report">
        <header className="report-heading">
          <div>
            <HeartPulse size={26} />
            <strong>HeartBeat Listener</strong>
          </div>
          <span>{workspace.name}</span>
        </header>
        <div className="report-title">
          <div>
            <p className="eyebrow">HEART & LUNG AUSCULTATION</p>
            <h1>{exam.mode} examination</h1>
            <p>Exam #{exam.id.slice(0, 8).toUpperCase()}</p>
          </div>
          <Status value="Signed" />
        </div>
        {amendedBy && (
          <p className="report-amended">
            This record was amended on{" "}
            {formatDate(amendedBy.signed_at || amendedBy.created_at)}:{" "}
            {amendedBy.relation_reason}. See the amendment for the corrected
            assessment.
          </p>
        )}
        {exam.relation && (
          <p className="report-relation">
            {exam.relation} of the examination from{" "}
            {original ? formatDate(original.created_at) : "an earlier date"}
            {exam.relation_reason ? `: ${exam.relation_reason}` : "."}
          </p>
        )}
        <dl className="report-demographics">
          <div>
            <dt>Patient</dt>
            <dd>{patient?.full_name}</dd>
          </div>
          <div>
            <dt>Patient reference</dt>
            <dd>{patient?.reference}</dd>
          </div>
          <div>
            <dt>Date of birth</dt>
            <dd>
              {patient
                ? `${formatDate(patient.date_of_birth)} · ${ageFromDate(patient.date_of_birth)} years`
                : "Unavailable"}
            </dd>
          </div>
          <div>
            <dt>Encounter date</dt>
            <dd>{formatDate(exam.created_at)}</dd>
          </div>
          <div>
            <dt>Encounter clinician</dt>
            <dd>{clinician?.display_name || "Authorized clinician"}</dd>
          </div>
          <div>
            <dt>Recording authorization</dt>
            <dd>{exam.recording_authorized ? "Confirmed" : "Not recorded"}</dd>
          </div>
        </dl>
        <section>
          <h2>Reason for examination</h2>
          <p>{exam.indication || "No indication documented."}</p>
        </section>
        <section>
          <h2>Clinical notes and assessment</h2>
          <p className="report-narrative">
            {exam.notes || "No clinical notes recorded."}
          </p>
        </section>
        <section>
          <h2>Recorded audio</h2>
          {clips.length ? (
            <table>
              <thead>
                <tr>
                  <th>Site</th>
                  <th>Mode</th>
                  <th>Duration</th>
                  <th>Source</th>
                  <th>Quality</th>
                </tr>
              </thead>
              <tbody>
                {clips.map((clip) => (
                  <tr key={clip.id}>
                    <td>{clip.site}</td>
                    <td>{clip.mode}</td>
                    <td>{clip.duration}s</td>
                    <td>
                      {clip.source}
                      {devices.find((item) => item.id === clip.device_id)
                        ? ` · ${devices.find((item) => item.id === clip.device_id)!.name}`
                        : ""}
                    </td>
                    <td>
                      {clip.quality === "Unassessed"
                        ? "Not assessed"
                        : clip.quality === "Not usable"
                          ? `Not usable (${(clip.quality_issues || []).join(", ").toLowerCase()})`
                          : "Usable"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>No audio clips are attached to this examination.</p>
          )}
          {replacedCount > 0 && (
            <p className="report-footnote">
              {replacedCount} earlier{" "}
              {replacedCount === 1 ? "recording was" : "recordings were"}{" "}
              replaced and {replacedCount === 1 ? "is" : "are"} kept with the
              record.
            </p>
          )}
        </section>
        <section>
          <h2>Decision support</h2>
          <p>
            No automated diagnostic or signal-quality analysis was used.
            Recording quality, where shown, was checked by the clinician. The
            clinical assessment above was documented by the reviewing
            clinician.
          </p>
        </section>
        <footer className="report-signature">
          <div>
            <span>Signed on</span>
            <strong>
              {exam.signed_at
                ? new Date(exam.signed_at).toLocaleString("en-GB")
                : "Unavailable"}
            </strong>
          </div>
          <div>
            <span>Signing clinician</span>
            <strong>{signer?.display_name || "Signer unavailable"}</strong>
          </div>
          <p>
            This is a copy of the signed examination. The original record is
            preserved in {workspace.name}.
          </p>
        </footer>
      </article>
    </>
  );
}
