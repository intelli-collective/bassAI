// S2 (M2): browser recording helpers. Pure functions, no React.
// C4 stores the walkthrough as `video.mp4`, so only MP4 recordings are accepted
// (see DECISIONS 2026-12-07). Browsers without MP4 recording use the phone's
// camera app through the file input instead.

/** MP4 types in order of preference: H.264 + AAC plays everywhere and ffmpeg reads it. */
export const MP4_TYPES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4;codecs=avc1,mp4a",
  "video/mp4;codecs=avc1,opus",
  "video/mp4",
] as const;

/** First MP4 type this browser can record, or null. */
export function pickRecordingType(isSupported: (type: string) => boolean): string | null {
  return MP4_TYPES.find((type) => isSupported(type)) ?? null;
}

export function canRecordMp4(): boolean {
  return Boolean(
    typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function"
    && typeof MediaRecorder !== "undefined"
    && pickRecordingType((t) => MediaRecorder.isTypeSupported(t)),
  );
}

export type MediaProblem = "denied" | "missing" | "busy" | "insecure" | "unsupported" | "failed";

export const MEDIA_MESSAGES: Record<MediaProblem, string> = {
  denied: "Camera or microphone access is blocked. Allow both for this site in your browser settings, then try again. You can also record with the phone's camera app.",
  missing: "No camera or microphone was found. Record with the phone's camera app or choose a video file.",
  busy: "Another app is using the camera. Close it and try again.",
  insecure: "Recording needs a secure (https) connection. Open the app from its https address.",
  unsupported: "This browser cannot record MP4 video. Record with the phone's camera app instead.",
  failed: "The camera could not start. Try again, or record with the phone's camera app.",
};

/** getUserMedia / MediaRecorder error -> what the supervisor can do about it. */
export function classifyMediaError(cause: unknown): MediaProblem {
  const name = cause instanceof DOMException || cause instanceof Error ? cause.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "denied";
    case "NotFoundError":
    case "OverconstrainedError":
      return "missing";
    case "NotReadableError":
    case "AbortError":
      return "busy";
    default:
      return "failed";
  }
}

/** Seconds -> `M:SS`. */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** A file the C4 MP4 path accepts: non-empty and MP4 by type or, when the type is blank, by name. */
export function isMp4File(file: File): boolean {
  if (!file.size) return false;
  if (file.type) return file.type === "video/mp4";
  return /\.mp4$/i.test(file.name);
}

export const RECOMMENDED_MAX_SECONDS = 180;
/** Hard stop: analysis runs inside one Cloud Run request (300 s), so keep clips short. */
export const MAX_RECORDING_SECONDS = 300;
export const MAX_UPLOAD_BYTES = 300 * 1024 * 1024; // storage.rules limit
