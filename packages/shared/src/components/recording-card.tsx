"use client";
import { errorMessage } from "../lib/errors";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowDownToLine,
  ChevronRight,
  Headphones,
  LoaderCircle,
} from "lucide-react";
import type { Recording } from "../lib/model";
import { formatDate } from "../lib/model";
import { getAudio } from "../lib/repository";
import { ModeIcon } from "./ui";
import { FieldError } from "./field-error";
import { qualityLabel } from "./clip-quality";

export function RecordingCard({
  clip,
  patientName,
  allowDownload,
}: {
  clip: Recording;
  patientName: string;
  allowDownload: boolean;
}) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  async function load(download = false) {
    setBusy(true);
    setError("");
    try {
      const blob = await getAudio(clip);
      const objectUrl = URL.createObjectURL(blob);
      if (download) {
        const anchor = document.createElement("a");
        anchor.href = objectUrl;
        anchor.download = `${clip.mode.toLowerCase()}-${clip.site.replace(/[^a-z0-9]/gi, "-")}.${clip.mime_type.includes("mp4") ? "m4a" : "webm"}`;
        anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      } else setUrl(objectUrl);
    } catch (failure) {
      setError(
        errorMessage(
          failure,
          "Audio could not be loaded. Try again when connected.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="recording-card">
      <div className="library-clip">
        <div className="feature-icon">
          <ModeIcon mode={clip.mode} size={23} />
        </div>
        <div>
          <strong>{clip.site}</strong>
          <span>
            {patientName} · {clip.mode} · {clip.duration}s
          </span>
          <small>
            {formatDate(clip.created_at)} · {qualityLabel(clip)}
          </small>
        </div>
        <div className="row-actions">
          <button
            className="text-button"
            disabled={busy}
            onClick={() => void load()}
          >
            {busy ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <Headphones size={16} />
            )}
            Listen
          </button>
          <Link className="text-button" href={`/examinations/${clip.exam_id}`}>
            Examination
            <ChevronRight size={16} />
          </Link>
          <button
            className="icon-button"
            disabled={!allowDownload || busy}
            aria-label={`Download ${clip.site} recording`}
            title={
              allowDownload
                ? "Download recording"
                : "Downloads disabled by organization policy"
            }
            onClick={() => void load(true)}
          >
            <ArrowDownToLine size={18} />
          </button>
        </div>
      </div>
      {url && (
        <audio
          className="library-player"
          controls
          autoPlay
          src={url}
          aria-label={`${patientName}, ${clip.site} recording`}
          controlsList={allowDownload ? undefined : "nodownload"}
        />
      )}
      <FieldError message={error} />
    </article>
  );
}
