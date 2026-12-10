// S2 (M2): upload a walkthrough, run analysis and follow the capture status.
// Firestore (`captures/{cid}.status`) is the source of truth for progress.
import { useEffect, useRef, useState } from "react";
import type { CaptureStatus } from "../../shared/types";
import { uploadWalkthrough, watchCapture } from "../services/captureService";

export interface CaptureUploadState {
  captureId?: string;
  status?: CaptureStatus;
  progress: number;
  itemCount?: number;
  error: string;
  watchError: boolean;
  busy: boolean;
}

const initial: CaptureUploadState = { progress: 0, error: "", watchError: false, busy: false };

export function useCaptureUpload() {
  const [state, setState] = useState<CaptureUploadState>(initial);
  const submitting = useRef(false);
  const patch = (next: Partial<CaptureUploadState>) => setState((s) => ({ ...s, ...next }));

  useEffect(() => {
    if (!state.captureId) return;
    return watchCapture(state.captureId, (status) => patch({ status }), () => patch({ watchError: true }));
  }, [state.captureId]);

  async function upload(zoneId: string, clip: Blob) {
    if (submitting.current) return; // guard double taps while a request runs
    submitting.current = true;
    patch({ busy: true, error: "" });
    try {
      const result = await uploadWalkthrough(zoneId, clip, {
        onCapture: (captureId) => patch({ captureId }),
        onProgress: (progress) => patch({ progress }),
      });
      patch({ status: result.status, itemCount: result.itemCount });
    } catch (cause) {
      patch({ error: cause instanceof Error ? cause.message : "Could not upload the walkthrough." });
    } finally {
      submitting.current = false;
      patch({ busy: false });
    }
  }

  const reset = () => setState(initial);
  const ready = state.itemCount !== undefined || state.status === "ready" || state.status === "confirmed";

  return { ...state, ready, started: state.busy || Boolean(state.captureId), upload, reset };
}

export type CaptureUpload = ReturnType<typeof useCaptureUpload>;
