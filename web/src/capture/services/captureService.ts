// S2 (M2): Firebase and C5 calls for one walkthrough capture. No React.
// Each step is separate so a failed or refreshed capture can resume where it
// stopped: create -> upload video -> save videoPath -> request analysis.
import { addDoc, collection, doc, getDoc, onSnapshot, serverTimestamp, updateDoc, type Timestamp } from "firebase/firestore";
import { ref, uploadBytesResumable, type StorageError } from "firebase/storage";
import { api } from "../../shared/api";
import { auth, db, PROJECT_ID, storage } from "../../shared/firebase";
import type { CaptureStatus } from "../../shared/types";
import { MAX_UPLOAD_BYTES } from "../lib/recording";

const project = doc(db, "projects", PROJECT_ID);
const captureRef = (cid: string) => doc(project, "captures", cid);
export const videoPathFor = (cid: string) => `projects/${PROJECT_ID}/captures/${cid}/video.mp4`; // C4

/** The capture fields the screen follows (C3 `captures/{cid}`). */
export interface LiveCapture {
  zoneId: string;
  status: CaptureStatus;
  videoPath: string;
  error: string | null;
  updatedAtMs: number | null;
}

export function watchCapture(cid: string, onChange: (capture: LiveCapture | null) => void, onError: () => void) {
  return onSnapshot(captureRef(cid), (snapshot) => {
    const d = snapshot.data();
    onChange(d ? {
      zoneId: String(d.zoneId ?? ""),
      status: d.status as CaptureStatus,
      videoPath: String(d.videoPath ?? ""),
      error: (d.error as string | null) ?? null,
      updatedAtMs: (d.updatedAt as Timestamp | null)?.toMillis?.() ?? null,
    } : null);
  }, onError);
}

/** Creates the capture doc (status `uploaded`, no video yet) and returns its ID. */
export async function createCapture(zoneId: string): Promise<string> {
  const supervisorUid = auth.currentUser?.uid;
  if (!supervisorUid) throw new Error("Your session has expired. Sign in again before uploading.");
  if (!zoneId || zoneId.includes("/")) throw new Error("Choose an existing site zone.");
  const zone = await getDoc(doc(project, "zones", zoneId));
  if (!zone.exists()) throw new Error("This zone is not set up on the project. Choose another zone.");

  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Colombo" }).format(new Date());
  const capture = await addDoc(collection(project, "captures"), {
    zoneId, supervisorUid, date, videoPath: "", status: "uploaded", error: null,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  return capture.id;
}

export function checkClip(video: Blob) {
  if (!video.size) throw new Error("This clip is empty. Record or choose another clip.");
  if (video.size >= MAX_UPLOAD_BYTES) throw new Error("Choose a clip smaller than 300 MB.");
}

const STORAGE_MESSAGES: Record<string, string> = {
  "storage/unauthorized": "The upload was refused. This capture may already be in review, or your role cannot upload. Start a new walkthrough.",
  "storage/unauthenticated": "Your session has expired. Sign in again, then retry the upload.",
  "storage/retry-limit-exceeded": "The connection dropped for too long. Check your signal and retry the upload.",
  "storage/quota-exceeded": "Storage is full. Tell the project admin.",
};

/** Resumable upload to C4. The SDK retries short network drops on its own. */
export function uploadVideo(cid: string, video: Blob, onProgress: (percent: number) => void) {
  const task = uploadBytesResumable(ref(storage, videoPathFor(cid)), video, { contentType: "video/mp4" });
  const done = new Promise<void>((resolve, reject) => {
    task.on(
      "state_changed",
      ({ bytesTransferred, totalBytes }) => onProgress(totalBytes ? Math.round(bytesTransferred / totalBytes * 100) : 0),
      (error: StorageError) => reject(new Error(STORAGE_MESSAGES[error.code]
        ?? (error.code === "storage/canceled" ? "Upload cancelled." : "The upload stopped. Check your signal and retry the upload."))),
      () => resolve(),
    );
  });
  return { done, cancel: () => task.cancel() };
}

/** Records the uploaded path; /process refuses captures whose videoPath does not match C4. */
export async function saveVideoPath(cid: string) {
  await updateDoc(captureRef(cid), { videoPath: videoPathFor(cid), updatedAt: serverTimestamp() });
}

export type AnalysisOutcome =
  | { kind: "ready"; itemCount: number }
  | { kind: "pending" }            // still running or the answer was lost: follow Firestore
  | { kind: "failed"; message: string };

/** POST /captures/{pid}/{cid}/process. Network loss is not a failure: the run may still finish. */
export async function requestAnalysis(cid: string): Promise<AnalysisOutcome> {
  try {
    const result = await api<{ status: "ready"; itemCount: number }>("POST", `/captures/${PROJECT_ID}/${cid}/process`);
    if (result.ok && result.data?.status === "ready") return { kind: "ready", itemCount: result.data.itemCount };
    const code = result.error?.code ?? "";
    if (code === "network" || code === "conflict" || code === "http_409" || /^http_50[234]$/.test(code)) return { kind: "pending" };
    return { kind: "failed", message: result.error?.message ?? "Analysis could not finish. Retry the analysis." };
  } catch {
    return { kind: "pending" };
  }
}
