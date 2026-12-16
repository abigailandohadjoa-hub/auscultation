"use client";

import { useState } from "react";
import { Check, CircleAlert, RotateCcw } from "lucide-react";
import {
  qualityIssues,
  type QualityIssue,
  type Recording,
  type RecordingQuality,
} from "../lib/model";
import { assessRecordingQuality } from "../lib/repository";
import { errorMessage } from "../lib/errors";
import { FieldError } from "./field-error";

// Recording quality is a check that the audio can be reviewed: noise, interruptions,
// clipping or too little sound. It is not a clinical finding. Until someone assesses
// a recording, it says so plainly.

export function qualityLabel(clip: Recording) {
  if (clip.quality === "Usable") return "Usable for review";
  if (clip.quality === "Not usable") return "Not usable";
  return "Quality not assessed";
}

export function QualityBadge({ clip }: { clip: Recording }) {
  const tone =
    clip.quality === "Usable"
      ? "green"
      : clip.quality === "Not usable"
        ? "amber"
        : "neutral";
  return (
    <small className={`quality-badge ${tone}`}>
      {clip.quality === "Usable" ? (
        <Check size={13} aria-hidden="true" />
      ) : clip.quality === "Not usable" ? (
        <CircleAlert size={13} aria-hidden="true" />
      ) : null}
      {qualityLabel(clip)}
      {clip.quality === "Not usable" && clip.quality_issues?.length
        ? `: ${clip.quality_issues.join(", ").toLowerCase()}`
        : ""}
    </small>
  );
}

export function ClipQuality({
  clip,
  disabled,
  onSaved,
  onRecordAgain,
}: {
  clip: Recording;
  disabled: boolean;
  onSaved: () => Promise<void>;
  onRecordAgain: () => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const [issues, setIssues] = useState<QualityIssue[]>(
    clip.quality_issues ?? [],
  );
  const [note, setNote] = useState(clip.quality_note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(quality: RecordingQuality) {
    setBusy(true);
    setError("");
    try {
      await assessRecordingQuality(clip, quality, issues, note);
      await onSaved();
      setChoosing(false);
    } catch (failure) {
      setError(errorMessage(failure, "Quality could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  const locked = disabled || busy;
  return (
    <div className="clip-quality">
      <div className="clip-quality-actions">
        <button
          type="button"
          className={`chip ${clip.quality === "Usable" ? "selected" : ""}`}
          disabled={locked}
          aria-pressed={clip.quality === "Usable"}
          onClick={() => void save("Usable")}
        >
          Usable
        </button>
        <button
          type="button"
          className={`chip ${clip.quality === "Not usable" || choosing ? "selected" : ""}`}
          disabled={locked}
          aria-pressed={clip.quality === "Not usable"}
          aria-expanded={choosing}
          onClick={() => setChoosing(!choosing)}
        >
          Not usable
        </button>
        {clip.quality === "Not usable" && !choosing && (
          <button
            type="button"
            className="text-button"
            disabled={locked}
            onClick={onRecordAgain}
          >
            <RotateCcw size={15} aria-hidden="true" />
            Record again
          </button>
        )}
      </div>
      {choosing && (
        <fieldset className="quality-issues">
          <legend>What is wrong with the recording?</legend>
          {qualityIssues.map((issue) => (
            <label className="checkbox-label" key={issue}>
              <input
                type="checkbox"
                checked={issues.includes(issue)}
                disabled={locked}
                onChange={(event) =>
                  setIssues(
                    event.target.checked
                      ? [...issues, issue]
                      : issues.filter((item) => item !== issue),
                  )
                }
              />
              <span>{issue}</span>
            </label>
          ))}
          <label className="quality-note">
            Note (optional)
            <input
              value={note}
              maxLength={500}
              disabled={locked}
              placeholder="What made the recording hard to use"
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <div className="row-actions">
            <button
              type="button"
              className="button secondary"
              disabled={locked || !issues.length}
              onClick={() => void save("Not usable")}
            >
              Save
            </button>
            <button
              type="button"
              className="text-button"
              disabled={locked}
              onClick={() => setChoosing(false)}
            >
              Cancel
            </button>
          </div>
        </fieldset>
      )}
      <FieldError message={error} />
    </div>
  );
}
