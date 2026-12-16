"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import { Empty } from "@heartbeat/shared/components/ui";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { ageFromDate, formatDate, initials } from "@heartbeat/shared/lib/model";
import { PageHeading } from "@heartbeat/shared/components/page-heading";

export default function PatientsPage() {
  const { patients, exams } = useWorkspace();
  const [query, setQuery] = useState("");
  return (
    <>
      <PageHeading
        title="Patients"
        description="Find a patient, review their history and continue their care."
        action="patient"
      />
      <section className="panel">
        <div className="list-toolbar">
          <div className="search-field">
            <Search size={18} />
            <input
              aria-label="Search patients"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name or patient ID…"
            />
          </div>
          <span className="subtle">{patients.length} patients</span>
        </div>
        {!patients.length ? (
          <Empty title="No patients yet">
            Add a patient to create their first examination.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Patient ID</th>
                  <th>Age / sex</th>
                  <th>Examinations</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {patients
                  .filter((patient) =>
                    `${patient.full_name} ${patient.reference}`
                      .toLowerCase()
                      .includes(query.toLowerCase()),
                  )
                  .map((patient) => (
                    <tr key={patient.id}>
                      <td>
                        <div className="person">
                          <div className="avatar sage">
                            {initials(patient.full_name)}
                          </div>
                          <div>
                            <strong>{patient.full_name}</strong>
                            <span>Added {formatDate(patient.created_at)}</span>
                          </div>
                        </div>
                      </td>
                      <td className="date-cell">{patient.reference}</td>
                      <td>
                        {ageFromDate(patient.date_of_birth)} years ·{" "}
                        {patient.sex}
                      </td>
                      <td>
                        {
                          exams.filter((exam) => exam.patient_id === patient.id)
                            .length
                        }
                      </td>
                      <td>
                        <Link
                          className="text-button"
                          href={`/patients/${patient.id}`}
                        >
                          Open record
                          <ChevronRight size={16} />
                        </Link>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {patients.filter((patient) =>
              `${patient.full_name} ${patient.reference}`
                .toLowerCase()
                .includes(query.toLowerCase()),
            ).length === 0 && (
              <Empty title="No matching patients">
                Try another name or patient ID.
              </Empty>
            )}
          </div>
        )}
      </section>
    </>
  );
}
