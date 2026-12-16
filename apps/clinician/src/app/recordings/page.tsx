"use client";

import { useState } from "react";
import { Search, ShieldCheck } from "lucide-react";
import { Empty } from "@heartbeat/shared/components/ui";
import { RecordingCard } from "@heartbeat/shared/components/recording-card";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";

export default function RecordingsPage() {
  const { patients, exams, recordings, policy } = useWorkspace();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState("All");
  function patientName(examId: string) {
    const exam = exams.find((item) => item.id === examId);
    return (
      patients.find((item) => item.id === exam?.patient_id)?.full_name ||
      "Patient record"
    );
  }
  const filtered = recordings.filter(
    (clip) =>
      !clip.superseded_by &&
      (mode === "All" || clip.mode === mode) &&
      `${clip.site} ${patientName(clip.exam_id)}`
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
  );
  return (
    <>
      <PageHeading
        title="Recordings"
        description="Listen back to site-labeled heart and lung audio from your examinations."
        action="new-exam"
      />
      <div className="inline-toolbar">
        <label className="search-field">
          <Search size={17} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search patient or examination site"
            aria-label="Search recordings"
          />
        </label>
        <select
          className="filter-select"
          aria-label="Filter recordings by mode"
          value={mode}
          onChange={(event) => setMode(event.target.value)}
        >
          <option value="All">All recordings</option>
          <option>Heart</option>
          <option>Lungs</option>
        </select>
      </div>
      <section className="panel">
        <div className="list-toolbar">
          <strong>
            {filtered.length}{" "}
            {filtered.length === 1 ? "recording" : "recordings"}
          </strong>
          <span className="subtle">{"Saved recordings"}</span>
        </div>
        {!filtered.length ? (
          <Empty
            title={
              recordings.length
                ? "No recordings match your search"
                : "Your recordings will appear here"
            }
          >
            {recordings.length
              ? "Try a different patient, site or examination mode."
              : "Open an examination, confirm recording authorization and capture a clip."}
          </Empty>
        ) : (
          <div className="recording-library">
            {filtered.map((clip) => (
              <RecordingCard
                key={clip.id}
                clip={clip}
                patientName={patientName(clip.exam_id)}
                allowDownload={policy?.allow_audio_download !== false}
              />
            ))}
          </div>
        )}
      </section>
      <div className="context-note">
        <ShieldCheck size={20} />
        <p>
          Audio supports clinical review. All clips currently remain unassessed
          by an automated quality service.{" "}
          {policy?.allow_audio_download === false
            ? "Your organization has disabled the download controls."
            : "Follow your organization’s handling policy when downloading a recording."}
        </p>
      </div>
    </>
  );
}
