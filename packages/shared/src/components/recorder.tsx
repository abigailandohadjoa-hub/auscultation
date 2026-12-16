"use client";
import { errorMessage } from "../lib/errors";

import { useEffect, useRef, useState } from "react";
import {
  Mic,
  Square,
  LoaderCircle,
  Headphones,
  AlertCircle,
  Heart,
  Wind,
  RotateCcw,
  X,
} from "lucide-react";
import type { Examination, Recording } from "../lib/model";
import {
  discardRecordingUpload,
  getAudio,
  saveRecording,
} from "../lib/repository";
import { ClipQuality, QualityBadge } from "./clip-quality";
import { readPreferences } from "../lib/preferences";
import { useWorkspace } from "./workspace-context";

const sites = {
  Heart: ["Aortic", "Pulmonic", "Erb’s point", "Tricuspid", "Mitral"],
  Lungs: [
    "Right upper anterior",
    "Left upper anterior",
    "Right lower anterior",
    "Left lower anterior",
    "Right upper posterior",
    "Left upper posterior",
    "Right lower posterior",
    "Left lower posterior",
  ],
};

export function Recorder({
  exam,
  readOnly = false,
  recordings,
  onSaved,
  onBusyChange,
}: {
  exam: Examination;
  readOnly?: boolean;
  recordings: Recording[];
  onSaved: () => Promise<void>;
  onBusyChange: (busy: boolean) => void;
}) {
  const { snapshot, policy, devices } = useWorkspace();
  const [preferences] = useState(() => readPreferences(snapshot.user_id));
  const usableDevices = devices.filter((item) => item.status !== "Retired");
  // The stethoscope this clinician last recorded with, remembered on this browser.
  const deviceKey = `heartbeat-device:${snapshot.user_id}:${exam.workspace_id}`;
  const [deviceId, setDeviceId] = useState("");
  useEffect(() => {
    const saved = localStorage.getItem(deviceKey) || "";
    if (usableDevices.some((item) => item.id === saved)) setDeviceId(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceKey]);
  const [replacing, setReplacing] = useState<Recording | null>(null);
  const [showReplaced, setShowReplaced] = useState(false);
  const [mode, setMode] = useState<"Heart" | "Lungs">(
    exam.mode === "Lungs" ? "Lungs" : "Heart",
  );
  const [site, setSite] = useState(sites[mode][0]);
  const [state, setState] = useState<"idle" | "recording" | "saving">("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  const [playingId, setPlayingId] = useState("");
  const [retryClip, setRetryClip] = useState<{
    recording: Recording;
    blob: Blob;
  } | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const audioContext = useRef<AudioContext | null>(null);
  const animation = useRef(0);
  const alive = useRef(true);
  const startedAt = useRef(0);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (recorder.current && recorder.current.state !== "inactive") {
        recorder.current.onstop = null;
        recorder.current.stop();
      }
      stream.current?.getTracks().forEach((track) => track.stop());
      cancelAnimationFrame(animation.current);
      void audioContext.current?.close();
    };
  }, []);

  useEffect(
    () => () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    },
    [audioUrl],
  );

  useEffect(() => {
    onBusyChange(state !== "idle" || !!retryClip);
    if (state !== "recording") return;
    const interval = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt.current) / 1000);
      setSeconds(elapsed);
      if (
        elapsed >= preferences.max_clip_seconds &&
        recorder.current?.state === "recording"
      )
        recorder.current.stop();
    }, 250);
    return () => window.clearInterval(interval);
  }, [state, onBusyChange, preferences.max_clip_seconds, retryClip]);

  useEffect(() => () => onBusyChange(false), [onBusyChange]);

  function visualize(input: MediaStream) {
    const context = new AudioContext();
    audioContext.current = context;
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    context.createMediaStreamSource(input).connect(analyser);
    const values = new Uint8Array(analyser.frequencyBinCount);
    const draw = () => {
      const target = canvas.current;
      const pen = target?.getContext("2d");
      if (target && pen) {
        analyser.getByteTimeDomainData(values);
        pen.clearRect(0, 0, target.width, target.height);
        pen.strokeStyle = "#37796c";
        pen.lineWidth = 2;
        pen.beginPath();
        values.forEach((value, index) => {
          const x = (index / values.length) * target.width;
          const y = (value / 255) * target.height;
          if (index === 0) pen.moveTo(x, y);
          else pen.lineTo(x, y);
        });
        pen.stroke();
      }
      animation.current = requestAnimationFrame(draw);
    };
    draw();
  }

  async function persist(clip: { recording: Recording; blob: Blob }) {
    setState("saving");
    setError("");
    try {
      await saveRecording(clip.recording, clip.blob);
      setRetryClip(null);
      setReplacing(null);
      await onSaved();
    } catch (failure) {
      setRetryClip(clip);
      setError(
        errorMessage(
          failure,
          "The recording could not be saved. Retry while this window stays open.",
        ),
      );
    } finally {
      if (alive.current) setState("idle");
    }
  }

  async function start() {
    setError("");
    if (!exam.recording_authorized) {
      setError("Save recording authorization before starting a recording.");
      return;
    }
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError(
        "Recording needs a secure (https) connection in a supported browser.",
      );
      return;
    }
    setState("saving");
    try {
      const input = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      if (!alive.current) {
        input.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = input;
      const mimeType = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
      ].find((type) => MediaRecorder.isTypeSupported(type));
      const capture = new MediaRecorder(
        input,
        mimeType ? { mimeType } : undefined,
      );
      recorder.current = capture;
      const chunks: Blob[] = [];
      capture.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      capture.onstop = () => {
        input.getTracks().forEach((track) => track.stop());
        cancelAnimationFrame(animation.current);
        void audioContext.current?.close();
        const blob = new Blob(chunks, { type: capture.mimeType });
        const duration = Math.max(
          1,
          Math.round((Date.now() - startedAt.current) / 1000),
        );
        if (!blob.size) {
          setState("idle");
          setError("No audio was captured. Check the input and try again.");
          return;
        }
        void persist({
          blob,
          recording: {
            id: crypto.randomUUID(),
            workspace_id: exam.workspace_id,
            exam_id: exam.id,
            mode,
            site,
            duration,
            mime_type: capture.mimeType,
            quality: "Unassessed",
            source: "Browser microphone",
            replaces_recording_id: replacing?.id ?? null,
            device_id: deviceId || null,
            storage_path: null,
            created_at: new Date().toISOString(),
          },
        });
      };
      capture.onerror = () => {
        setError(
          "Audio capture was interrupted. Review any saved clip before continuing.",
        );
        if (capture.state !== "inactive") capture.stop();
      };
      input.getTracks().forEach((track) => {
        track.onended = () => {
          if (capture.state === "recording") {
            setError(
              "The audio input disconnected. Review the interrupted clip.",
            );
            capture.stop();
          }
        };
      });
      if (preferences.show_waveform) visualize(input);
      startedAt.current = Date.now();
      setSeconds(0);
      capture.start(250);
      setState("recording");
    } catch (failure) {
      stream.current?.getTracks().forEach((track) => track.stop());
      setState("idle");
      setError(errorMessage(failure, "Microphone access was unavailable."));
    }
  }

  async function play(clip: Recording) {
    setError("");
    try {
      const blob = await getAudio(clip);
      setAudioUrl(URL.createObjectURL(blob));
      setPlayingId(clip.id);
    } catch (failure) {
      setError(errorMessage(failure, "Audio could not be loaded."));
    }
  }

  const locked =
    exam.status === "Signed" || readOnly || state !== "idle" || !!retryClip;
  const current = recordings.filter((clip) => !clip.superseded_by);
  const replaced = recordings.filter((clip) => clip.superseded_by);
  const deviceName = (clip: Recording) =>
    devices.find((item) => item.id === clip.device_id)?.name;
  return (
    <div className="recording-panel">
      <div className="panel-caption">
        <span>
          <Mic size={16} /> Audio capture
        </span>
        <span className="subtle">Browser microphone</span>
      </div>
      <p className="helper">
        Audio comes from the input selected in your browser. Confirm it before
        recording. Choosing the stethoscope used records which device it was;
        it does not pair the device.
      </p>
      {exam.status !== "Signed" && !readOnly && (
        <>
          <div className="recording-options">
            <div className="segmented">
              {(["Heart", "Lungs"] as const)
                .filter(
                  (value) =>
                    exam.mode === "Heart & lungs" || value === exam.mode,
                )
                .map((value) => (
                  <button
                    type="button"
                    key={value}
                    disabled={locked || !!replacing}
                    className={mode === value ? "selected" : ""}
                    onClick={() => {
                      setMode(value);
                      setSite(sites[value][0]);
                    }}
                  >
                    {value === "Heart" ? (
                      <Heart size={15} />
                    ) : (
                      <Wind size={15} />
                    )}
                    {value}
                  </button>
                ))}
            </div>
            <label className="site-label">
              Examination site
              <select
                value={site}
                onChange={(event) => setSite(event.target.value)}
                disabled={locked || !!replacing}
              >
                {sites[mode].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            {usableDevices.length > 0 && (
              <label className="site-label">
                Stethoscope used
                <select
                  value={deviceId}
                  disabled={locked}
                  onChange={(event) => {
                    setDeviceId(event.target.value);
                    localStorage.setItem(deviceKey, event.target.value);
                  }}
                >
                  <option value="">Not recorded</option>
                  {usableDevices.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} · {item.serial_number}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {replacing && (
            <div className="replacing-banner" role="status">
              <RotateCcw size={16} aria-hidden="true" />
              <span>
                Recording again at <strong>{replacing.site}</strong>. The
                earlier clip is kept and marked as replaced.
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label="Cancel replacement"
                disabled={state !== "idle"}
                onClick={() => setReplacing(null)}
              >
                <X size={16} />
              </button>
            </div>
          )}
          <div
            className={`capture-preview ${state === "recording" ? "is-recording" : ""}`}
          >
            <canvas
              ref={canvas}
              width="600"
              height="110"
              aria-label="Live microphone waveform"
            />
            <span>
              {state === "recording"
                ? `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`
                : "Ready when you are"}
            </span>
          </div>
          <div className="recording-actions">
            {state === "recording" ? (
              <button
                className="button danger"
                onClick={() => recorder.current?.stop()}
              >
                <Square size={15} fill="currentColor" /> Stop & save
              </button>
            ) : (
              <button
                className="button primary"
                onClick={start}
                disabled={locked || !exam.recording_authorized}
              >
                {state === "saving" ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <Mic size={16} />
                )}{" "}
                {state === "saving"
                  ? "Preparing or saving…"
                  : "Start recording"}
              </button>
            )}
            <span className="helper">
              Up to {preferences.max_clip_seconds} seconds per clip
            </span>
          </div>
        </>
      )}
      {error && (
        <div className="inline-error" role="alert">
          <AlertCircle size={16} />
          {error}
        </div>
      )}
      {retryClip && (
        <div className="unsaved-recording">
          <p className="helper">
            This clip is still in memory. Keep this page open until it saves, or
            discard it to continue.
          </p>
          <div className="row-actions">
            <button
              className="button secondary"
              onClick={() => persist(retryClip)}
              disabled={state !== "idle"}
            >
              Retry saving recording
            </button>
            {policy?.allow_audio_download !== false && (
              <button
                className="text-button"
                disabled={state !== "idle"}
                onClick={() => {
                  const url = URL.createObjectURL(retryClip.blob);
                  const anchor = document.createElement("a");
                  anchor.href = url;
                  anchor.download = `unsaved-recording.${retryClip.recording.mime_type.includes("mp4") ? "m4a" : "webm"}`;
                  anchor.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
              >
                Download unsaved clip
              </button>
            )}
            <button
              className="text-button destructive"
              disabled={state !== "idle"}
              onClick={() => {
                if (
                  window.confirm(
                    "Discard this unsaved recording? It cannot be recovered after you leave this page.",
                  )
                ) {
                  setState("saving");
                  void discardRecordingUpload(retryClip.recording)
                    .then(async () => {
                      setRetryClip(null);
                      setError("");
                      await onSaved();
                    })
                    .catch((failure) => setError(errorMessage(failure)))
                    .finally(() => setState("idle"));
                }
              }}
            >
              Discard clip
            </button>
          </div>
        </div>
      )}
      {current.length > 0 && (
        <div className="clip-list">
          {current.map((clip) => (
            <div className="clip" key={clip.id}>
              <div className="clip-icon">
                <Headphones size={18} />
              </div>
              <div>
                <strong>{clip.site}</strong>
                <span>
                  {clip.mode} · {clip.duration}s
                  {deviceName(clip) ? ` · ${deviceName(clip)}` : ""}
                  {clip.replaces_recording_id ? " · Replacement" : ""}
                </span>
                <QualityBadge clip={clip} />
              </div>
              <button className="text-button" onClick={() => play(clip)}>
                Listen
              </button>
              {playingId === clip.id && audioUrl && (
                <audio
                  aria-label={`${clip.site} recording`}
                  src={audioUrl}
                  controls
                  autoPlay
                />
              )}
              {!readOnly && exam.status !== "Signed" && (
                <ClipQuality
                  clip={clip}
                  disabled={state !== "idle" || !!retryClip}
                  onSaved={onSaved}
                  onRecordAgain={() => {
                    setMode(clip.mode);
                    setSite(clip.site);
                    setReplacing(clip);
                    setError("");
                  }}
                />
              )}
            </div>
          ))}
        </div>
      )}
      {replaced.length > 0 && (
        <div className="replaced-clips">
          <button
            type="button"
            className="text-button"
            aria-expanded={showReplaced}
            onClick={() => setShowReplaced(!showReplaced)}
          >
            {showReplaced ? "Hide" : "Show"} replaced recordings (
            {replaced.length})
          </button>
          {showReplaced && (
            <div className="clip-list">
              {replaced.map((clip) => (
                <div className="clip replaced" key={clip.id}>
                  <div className="clip-icon">
                    <Headphones size={18} />
                  </div>
                  <div>
                    <strong>{clip.site}</strong>
                    <span>
                      Replaced · {clip.duration}s ·{" "}
                      {new Date(clip.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <QualityBadge clip={clip} />
                  </div>
                  <button className="text-button" onClick={() => play(clip)}>
                    Listen
                  </button>
                  {playingId === clip.id && audioUrl && (
                    <audio
                      aria-label={`Replaced ${clip.site} recording`}
                      src={audioUrl}
                      controls
                      autoPlay
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
