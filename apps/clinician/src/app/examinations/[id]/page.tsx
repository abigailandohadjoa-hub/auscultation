"use client";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarDays, FileCheck2, ShieldCheck } from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { Empty, Status } from "@heartbeat/shared/components/ui";
import { ExamEditor } from "@heartbeat/shared/components/forms/exam-editor";
import {
  ExamRelationNotices,
  SignedRecordActions,
} from "@heartbeat/shared/components/exam-relations";
import { formatDate } from "@heartbeat/shared/lib/model";

export default function ExaminationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const {
    snapshot,
    exams,
    recordings,
    members,
    patientForExam,
    reload,
    setModalBusy,
  } = useWorkspace();
  const exam = exams.find((item) => item.id === id);
  if (!exam)
    return (
      <section className="panel">
        <Empty title="Examination unavailable">
          Choose an examination from the current workspace.
        </Empty>
      </section>
    );
  const patient = patientForExam(exam);
  const clinician = members.find(
    (member) => member.user_id === exam.created_by,
  );
  return (
    <>
      <PageHeading
        title={patient?.full_name || "Examination"}
        description={`${exam.mode} examination · ${patient?.reference || ""}`}
        action="none"
      >
        <Status value={exam.status} />
      </PageHeading>
      <ExamRelationNotices exam={exam} />
      <div className="examination-detail-grid">
        <section className="panel examination-workbench">
          <ExamEditor
            key={exam.id}
            snapshot={snapshot}
            exam={exam}
            onSaved={reload}
            onBusyChange={setModalBusy}
            onClose={() => router.push("/examinations")}
          />
        </section>
        <aside className="detail-aside">
          <section className="panel summary-card">
            <CalendarDays size={22} />
            <h3>Encounter details</h3>
            <dl>
              <div>
                <dt>Created</dt>
                <dd>{formatDate(exam.created_at)}</dd>
              </div>
              <div>
                <dt>Clinician</dt>
                <dd>{clinician?.display_name || "Authorized clinician"}</dd>
              </div>
              <div>
                <dt>Audio clips</dt>
                <dd>
                  {
                    recordings.filter(
                      (clip) => clip.exam_id === exam.id && !clip.superseded_by,
                    ).length
                  }
                </dd>
              </div>
              <div>
                <dt>Quality checked</dt>
                <dd>
                  {(() => {
                    const clips = recordings.filter(
                      (clip) => clip.exam_id === exam.id && !clip.superseded_by,
                    );
                    const checked = clips.filter(
                      (clip) => clip.quality !== "Unassessed",
                    ).length;
                    return clips.length
                      ? `${checked} of ${clips.length}`
                      : "No clips yet";
                  })()}
                </dd>
              </div>
              <div>
                <dt>Recording permission</dt>
                <dd>
                  {exam.recording_authorized
                    ? "Confirmed"
                    : "Awaiting confirmation"}
                </dd>
              </div>
              {exam.signed_at && (
                <div>
                  <dt>Signed</dt>
                  <dd>{formatDate(exam.signed_at)}</dd>
                </div>
              )}
            </dl>
          </section>
          <section className="panel summary-card">
            <ShieldCheck size={22} />
            <h3>Your clinical judgment</h3>
            <p>
              Automated analysis is not available. The clinical assessment must
              be documented by the reviewing clinician.
            </p>
          </section>
          {exam.status === "Signed" && (
            <section className="panel summary-card">
              <FileCheck2 size={22} />
              <h3>Signed record</h3>
              <p>
                This assessment is preserved. Amend it to correct the record, or
                start a follow-up for a later encounter.
              </p>
              <SignedRecordActions exam={exam} />
              <Link
                className="button secondary"
                href={`/examinations/${exam.id}/report`}
              >
                View examination report
              </Link>
              <Link
                className="text-button"
                href={`/patients/${exam.patient_id}`}
              >
                Open patient history
              </Link>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
