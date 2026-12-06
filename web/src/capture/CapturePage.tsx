// S2 (M2): QR scan → record → upload → /process → live status.
import { addDoc, collection, doc, onSnapshot, serverTimestamp } from "firebase/firestore";
import { ref, uploadBytesResumable } from "firebase/storage";
import { useEffect, useRef, useState } from "react";
import { api } from "../shared/api";
import { auth, db, PROJECT_ID, storage } from "../shared/firebase";
import type { CaptureDoc } from "../shared/types";

export default function CapturePage() {
  const [zoneId, setZoneId] = useState("Z-01"); // TODO(M2): set from QR scan (html5-qrcode), value "baas:{pid}:{zoneId}"
  const [recording, setRecording] = useState(false);
  const [progress, setProgress] = useState(0);
  const [captureId, setCaptureId] = useState<string | null>(null);
  const [status, setStatus] = useState<CaptureDoc["status"] | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const preview = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!captureId) return;
    return onSnapshot(doc(db, "projects", PROJECT_ID, "captures", captureId), (s) => setStatus((s.data() as CaptureDoc)?.status ?? null));
  }, [captureId]);

  async function start() {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment", width: 1280, height: 720 }, audio: true,
    });
    if (preview.current) preview.current.srcObject = stream;
    chunks.current = [];
    const r = new MediaRecorder(stream);
    r.ondataavailable = (e) => chunks.current.push(e.data);
    r.onstop = () => { stream.getTracks().forEach((t) => t.stop()); upload(new Blob(chunks.current, { type: r.mimeType })); };
    r.start();
    recorder.current = r;
    setRecording(true);
  }

  async function upload(blob: Blob) {
    setRecording(false);
    const today = new Date().toISOString().slice(0, 10);
    const cap = await addDoc(collection(db, "projects", PROJECT_ID, "captures"), {
      zoneId, supervisorUid: auth.currentUser?.uid, date: today, videoPath: "", status: "uploaded", error: null, createdAt: serverTimestamp(),
    });
    // TODO(M2): the path in C4 says video.mp4; browsers often record webm. Convert server-side or store the real extension.
    const path = `projects/${PROJECT_ID}/captures/${cap.id}/video.mp4`;
    const task = uploadBytesResumable(ref(storage, path), blob, { contentType: blob.type });
    task.on("state_changed", (s) => setProgress(Math.round((s.bytesTransferred / s.totalBytes) * 100)));
    await task;
    // TODO(M2): update capture doc videoPath = path (needs a rule allowing the supervisor to set it, or do it server-side).
    setCaptureId(cap.id);
    await api("POST", `/captures/${PROJECT_ID}/${cap.id}/process`);
  }

  return (
    <section className="flex max-w-md flex-col gap-3">
      <h1 className="text-lg font-semibold">Site walk</h1>
      <label className="text-sm">Zone <input className="ml-2 rounded border p-1" value={zoneId} onChange={(e) => setZoneId(e.target.value)} /></label>
      <video ref={preview} autoPlay muted playsInline className="aspect-video w-full rounded bg-black" />
      {!recording ? (
        <button className="rounded bg-red-600 p-3 text-white" onClick={start}>Start walk-and-talk</button>
      ) : (
        <button className="rounded bg-gray-800 p-3 text-white" onClick={() => recorder.current?.stop()}>Stop and upload</button>
      )}
      {progress > 0 && <p className="text-sm">Upload {progress}%</p>}
      {status && <p className="text-sm">Status: {status}</p>}
    </section>
  );
}
