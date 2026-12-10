import { addDoc, collection, doc, getDoc, onSnapshot, serverTimestamp, updateDoc } from "firebase/firestore";
import { ref, uploadBytesResumable } from "firebase/storage";
import { api } from "../../shared/api";
import { auth, db, PROJECT_ID, storage } from "../../shared/firebase";
import type { CaptureDoc, CaptureStatus } from "../../shared/types";

const project = doc(db, "projects", PROJECT_ID);

export function watchCapture(
  id: string,
  onStatus: (status: CaptureStatus) => void,
  onError: () => void,
) {
  return onSnapshot(doc(project, "captures", id), (snapshot) => {
    const capture = snapshot.data() as CaptureDoc | undefined;
    if (capture) onStatus(capture.status);
    else onError();
  }, onError);
}

type UploadEvents = {
  onCapture: (id: string) => void;
  onProgress: (percent: number) => void;
};

export async function uploadWalkthrough(zoneId: string, video: Blob, events: UploadEvents) {
  const supervisorUid = auth.currentUser?.uid;
  if (!supervisorUid) throw new Error("Sign in again before uploading.");
  if (!video.size) throw new Error("This clip is empty. Record or choose another clip.");
  if (video.size >= 300 * 1024 * 1024) throw new Error("Choose a clip smaller than 300 MB.");

  if (!zoneId || zoneId.includes("/")) throw new Error("Enter an existing site zone.");
  const zone = await getDoc(doc(project, "zones", zoneId));
  if (!zone.exists()) throw new Error("Enter an existing site zone.");

  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Colombo" }).format(new Date());
  const capture = await addDoc(collection(project, "captures"), {
    zoneId,
    supervisorUid,
    date,
    videoPath: "",
    status: "uploaded",
    error: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  events.onCapture(capture.id);

  const path = `${capture.path}/video.mp4`;
  const upload = uploadBytesResumable(ref(storage, path), video, { contentType: "video/mp4" });
  const unsubscribe = upload.on("state_changed", ({ bytesTransferred, totalBytes }) => {
    events.onProgress(Math.round(bytesTransferred / totalBytes * 100));
  });
  try {
    await upload;
  } finally {
    unsubscribe();
  }

  await updateDoc(capture, { videoPath: path, updatedAt: serverTimestamp() });
  const result = await api<{ status: "ready"; itemCount: number }>(
    "POST", `/captures/${PROJECT_ID}/${capture.id}/process`,
  );
  if (result.data?.status !== "ready" || !result.ok) {
    throw new Error("The clip uploaded, but analysis could not finish. Share the capture ID with your team.");
  }
  return result.data;
}
