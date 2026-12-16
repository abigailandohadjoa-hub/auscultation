"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Examination } from "../lib/model";
import { formatDate, initials } from "../lib/model";
import { useWorkspace } from "./workspace-context";
import { Empty, ModeIcon, Status } from "./ui";

export function ExaminationTable({ rows }: { rows: Examination[] }) {
  const { patientForExam, closeModal } = useWorkspace();
  if (!rows.length)
    return (
      <Empty title="No examinations to show">
        Create a heart or lung examination, or try another filter.
      </Empty>
    );
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Patient</th>
            <th>Examination</th>
            <th>Status</th>
            <th>Created</th>
            <th>
              <span className="sr-only">Open examination</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((exam) => {
            const patient = patientForExam(exam);
            return (
              <tr key={exam.id}>
                <td>
                  <div className="person">
                    <div
                      className={`avatar ${exam.mode === "Lungs" ? "lavender" : "sage"}`}
                    >
                      {initials(patient?.full_name || "Patient")}
                    </div>
                    <div>
                      <strong>{patient?.full_name || "Patient"}</strong>
                      <span>{patient?.reference}</span>
                    </div>
                  </div>
                </td>
                <td>
                  <span className="exam-mode">
                    <ModeIcon mode={exam.mode} />
                    {exam.mode}
                  </span>
                </td>
                <td>
                  <Status value={exam.status} />
                  {exam.relation && (
                    <span className="relation-tag">{exam.relation}</span>
                  )}
                </td>
                <td className="date-cell">{formatDate(exam.created_at)}</td>
                <td>
                  <Link
                    className="icon-button row-arrow"
                    aria-label={`Open ${patient?.full_name || "patient"} examination`}
                    href={`/examinations/${exam.id}`}
                    onClick={closeModal}
                  >
                    <ChevronRight size={19} />
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
