import type { ExamMode } from "./model";

export interface RecordingPreferences {
  default_mode: ExamMode;
  max_clip_seconds: 30 | 60 | 120;
  show_waveform: boolean;
}

export const defaultPreferences: RecordingPreferences = {
  default_mode: "Heart & lungs",
  max_clip_seconds: 120,
  show_waveform: true,
};

export function readPreferences(userId: string): RecordingPreferences {
  try {
    const value = JSON.parse(
      localStorage.getItem(`heartbeat-preferences:${userId}`) || "null",
    );
    if (!value) return defaultPreferences;
    return {
      default_mode: ["Heart", "Lungs", "Heart & lungs"].includes(
        value.default_mode,
      )
        ? value.default_mode
        : defaultPreferences.default_mode,
      max_clip_seconds: [30, 60, 120].includes(value.max_clip_seconds)
        ? value.max_clip_seconds
        : defaultPreferences.max_clip_seconds,
      show_waveform:
        typeof value.show_waveform === "boolean" ? value.show_waveform : true,
    };
  } catch {
    return defaultPreferences;
  }
}

export function writePreferences(userId: string, value: RecordingPreferences) {
  localStorage.setItem(
    `heartbeat-preferences:${userId}`,
    JSON.stringify(value),
  );
}
