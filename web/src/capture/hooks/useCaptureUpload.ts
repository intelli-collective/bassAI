// S2 (M2): upload a walkthrough, run analysis, follow and recover the capture.
//
// Firestore (`captures/{cid}`) is the source of truth; local state only covers
// work in flight (creating, uploading, saving, asking for analysis).
// Recovery never makes a second capture: retries reuse the same capture ID,
// and a refreshed page reopens it from `?captureId=`.
import { useEffect, useRef, useState } from "react";
import {
  checkClip, createCapture, requestAnalysis, saveVideoPath, uploadVideo, watchCapture, type LiveCapture,
} from "../services/captureService";

export type Stage = "idle" | "creating" | "uploading" | "saving" | "analyzing";

/** What the upload step shows, derived from live and local state. */
export type CapturePhase =
  | "working"          // a local step is running
  | "loading"          // reopened capture, waiting for Firestore
  | "missing"          // reopened capture cannot be read
  | "upload-failed"    // no video on the capture yet
  | "analyzing"        // server is processing
  | "stuck"            // processing for too long: instance lost
  | "analysis-failed"  // video saved, analysis failed or never started
  | "ready";           // items ready for review (or already confirmed)

/** Matches the server's STALE_PROCESSING (process.py). */
const STUCK_AFTER_MS = 6 * 60 * 1000;

interface State {
  captureId?: string;
  capture?: LiveCapture | null;  // undefined = not loaded yet, null = not found
  stage: Stage;
  progress: number;
  error: string;
  watchError: boolean;
  itemCount?: number;
}

const initial: State = { stage: "idle", progress: 0, error: "", watchError: false };

export function useCaptureUpload(initialCaptureId?: string) {
  const [state, setState] = useState<State>({ ...initial, captureId: initialCaptureId });
  const [now, setNow] = useState(() => Date.now());
  const [online, setOnline] = useState(() => navigator.onLine);
  const busy = useRef(false);
  const cancelUpload = useRef<() => void>();
  const patch = (next: Partial<State>) => setState((s) => ({ ...s, ...next }));

  // Live capture status.
  useEffect(() => {
    if (!state.captureId) return;
    patch({ capture: undefined, watchError: false });
    return watchCapture(state.captureId, (capture) => patch({ capture }), () => patch({ watchError: true }));
  }, [state.captureId]);

  // Connection changes: the SDK resumes uploads by itself; tell the supervisor.
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);

  // Re-check "stuck" while the server is processing.
  const processing = state.capture?.status === "processing";
  useEffect(() => {
    if (!processing) return;
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [processing]);

  // An upload in flight keeps going if the supervisor opens another screen; the
  // capture finishes in the background and "My walks" shows it.

  /** Runs one action at a time: repeat taps while it runs are ignored. */
  async function exclusive(action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    patch({ error: "" });
    try {
      await action();
    } catch (cause) {
      patch({ error: cause instanceof Error ? cause.message : "Something went wrong. Try again." });
    } finally {
      busy.current = false;
      cancelUpload.current = undefined;
      patch({ stage: "idle" });
    }
  }

  async function analyze(cid: string) {
    patch({ stage: "analyzing" });
    const outcome = await requestAnalysis(cid);
    if (outcome.kind === "ready") patch({ itemCount: outcome.itemCount });
    if (outcome.kind === "failed") throw new Error(outcome.message);
    // "pending": the Firestore listener reports the result.
  }

  /** Upload a clip (new capture, or the pending one when retrying) and analyze it. */
  function upload(zoneId: string, clip: Blob) {
    return exclusive(async () => {
      checkClip(clip);
      let cid = state.captureId;
      if (!cid) {
        patch({ stage: "creating" });
        cid = await createCapture(zoneId);
        patch({ captureId: cid });
      }
      patch({ stage: "uploading", progress: 0 });
      const task = uploadVideo(cid, clip, (progress) => patch({ progress }));
      cancelUpload.current = task.cancel;
      await task.done;
      patch({ stage: "saving" });
      await saveVideoPath(cid);
      await analyze(cid);
    });
  }

  /** Retry analysis on the same capture; the video is already stored. */
  function retryAnalysis() {
    const cid = state.captureId;
    if (!cid) return Promise.resolve();
    return exclusive(() => analyze(cid));
  }

  function reset() {
    cancelUpload.current?.();
    busy.current = false;
    setState(initial);
  }

  const { capture, stage } = state;
  const phase: CapturePhase = (() => {
    if (capture?.status === "ready" || capture?.status === "confirmed") return "ready";
    if (stage !== "idle") return stage === "analyzing" ? "analyzing" : "working";
    if (capture === undefined) return state.captureId ? (state.watchError ? "missing" : "loading") : "working";
    if (capture === null) return "missing";
    if (capture.status === "processing") {
      return capture.updatedAtMs !== null && now - capture.updatedAtMs > STUCK_AFTER_MS ? "stuck" : "analyzing";
    }
    if (!capture.videoPath) return "upload-failed";
    return "analysis-failed";
  })();

  return {
    ...state,
    phase,
    online,
    /** Analysis or capture error to show: the client's own, else the server's. */
    message: state.error || (phase === "analysis-failed" ? capture?.error ?? "" : ""),
    /** Upload step is in use (anything started or reopened). */
    started: stage !== "idle" || Boolean(state.captureId),
    upload, retryAnalysis, reset,
  };
}

export type CaptureUpload = ReturnType<typeof useCaptureUpload>;
