"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { ExaminationTable } from "@heartbeat/shared/components/examination-table";
import { PageHeading } from "@heartbeat/shared/components/page-heading";

export default function ExaminationsPage() {
  const { exams, patientForExam } = useWorkspace();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  return (
    <>
      <PageHeading
        title="Examinations"
        description="Record, review and sign heart and lung examinations."
        action="new-exam"
      />
      <section className="panel">
        <div className="list-toolbar">
          <div className="tabs">
            {["All", "Draft", "Ready for review", "Signed"].map((value) => (
              <button
                className={filter === value ? "active" : ""}
                key={value}
                onClick={() => setFilter(value)}
              >
                {value}
              </button>
            ))}
          </div>
          <div className="search-field compact-search">
            <Search size={17} />
            <input
              aria-label="Search examinations"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search patients…"
            />
          </div>
        </div>
        <ExaminationTable
          rows={exams.filter(
            (exam) =>
              (filter === "All" || exam.status === filter) &&
              `${patientForExam(exam)?.full_name} ${exam.indication}`
                .toLowerCase()
                .includes(query.toLowerCase()),
          )}
        />
      </section>
    </>
  );
}
