"use client";
import { errorMessage, UserFacingError } from "../lib/errors";

import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { FieldError } from "./field-error";

export function MicrophoneCheck() {
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [level, setLevel] = useState(0);
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  const input = useRef<MediaStream | null>(null);
  const context = useRef<AudioContext | null>(null);
  const frame = useRef(0);
  const mounted = useRef(true);

  function release() {
    cancelAnimationFrame(frame.current);
    input.current?.getTracks().forEach((track) => track.stop());
    input.current = null;
    void context.current?.close();
    context.current = null;
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      release();
    };
  }, []);

  async function start() {
    setError("");
    setStarting(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw new UserFacingError(
          "Microphone access is unavailable in this browser. Open the app using a secure connection in a supported browser.",
        );
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      input.current = stream;
      const audio = new AudioContext();
      context.current = audio;
      const analyser = audio.createAnalyser();
      analyser.fftSize = 512;
      audio.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      setLabel(stream.getAudioTracks()[0]?.label || "Browser audio input");
      setRunning(true);
      const draw = () => {
        analyser.getByteTimeDomainData(samples);
        const rms = Math.sqrt(
          samples.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) /
            samples.length,
        );
        setLevel(Math.min(100, Math.round(rms * 250)));
        frame.current = requestAnimationFrame(draw);
      };
      draw();
      stream.getTracks().forEach((track) => {
        track.onended = () => {
          release();
          setRunning(false);
          setLevel(0);
          setError(
            "The audio input disconnected. Reconnect it and check again.",
          );
        };
      });
    } catch (failure) {
      release();
      setError(errorMessage(failure, "Microphone access was unavailable."));
      setRunning(false);
    } finally {
      if (mounted.current) setStarting(false);
    }
  }
  return (
    <section className="panel microphone-check">
      <div className="section-title">
        <h2>Check your browser audio input</h2>
        <span className="status neutral">
          {running ? "Microphone in use" : "Not recording"}
        </span>
      </div>
      <div className="microphone-check-content">
        <p>
          This check displays the input level on this device. Audio is never
          recorded, played through the speaker or saved.
        </p>
        <div
          className="input-meter"
          role="meter"
          aria-label="Microphone input level"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={level}
        >
          <span style={{ width: `${level}%` }} />
        </div>
        <span className="helper">
          {running ? label : "Start the check to grant microphone access."}
        </span>
        <div className="recording-actions">
          <button
            className={`button ${running ? "secondary" : "primary"}`}
            disabled={starting}
            onClick={() =>
              running
                ? (release(), setRunning(false), setLevel(0))
                : void start()
            }
          >
            {running ? <Square size={15} /> : <Mic size={16} />}
            {starting
              ? "Requesting access…"
              : running
                ? "Stop check"
                : "Check microphone"}
          </button>
          <span className="helper">
            Input level is not a clinical signal-quality score.
          </span>
        </div>
        <FieldError message={error} />
      </div>
    </section>
  );
}
