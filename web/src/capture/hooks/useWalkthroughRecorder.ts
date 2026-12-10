import { useEffect, useRef, useState } from "react";

const recordingType = "video/mp4";

export type WalkthroughRecorder = ReturnType<typeof useWalkthroughRecorder>;

export function useWalkthroughRecorder() {
  const [state, setState] = useState<"idle" | "starting" | "recording">("idle");
  const [clip, setClip] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>();
  const [error, setError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const recorderRef = useRef<MediaRecorder>();
  const streamRef = useRef<MediaStream>();
  const activeRef = useRef(false);

  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
      const recorder = recorderRef.current;
      if (recorder) {
        recorder.onstop = null;
        recorder.onerror = null;
        if (recorder.state !== "inactive") recorder.stop();
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    const url = clip ? URL.createObjectURL(clip) : undefined;
    setPreviewUrl(url);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [clip]);

  async function start() {
    setError("");
    if (!navigator.mediaDevices || !globalThis.MediaRecorder?.isTypeSupported(recordingType)) {
      setError("This browser cannot record MP4. Choose an MP4 clip to continue.");
      return;
    }
    setState("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true,
      });
      if (!activeRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      const recorder = new MediaRecorder(stream, { mimeType: recordingType });
      recorderRef.current = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      recorder.onstop = () => {
        closeStream();
        if (chunks.length) setClip(new Blob(chunks, { type: recordingType }));
        else setError("The camera did not save a clip. Record again or choose an MP4.");
        setState("idle");
      };
      recorder.onerror = () => {
        recorder.onstop = null;
        closeStream();
        setError("Recording stopped unexpectedly. Record again or choose an MP4.");
        setState("idle");
      };
      recorder.start();
      setState("recording");
    } catch {
      closeStream();
      if (!activeRef.current) return;
      setError("Could not open the camera and microphone. Check permissions or choose an MP4.");
      setState("idle");
    }
  }

  function closeStream() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = undefined;
    if (videoRef.current) videoRef.current.srcObject = null;
    recorderRef.current = undefined;
  }

  function stop() {
    const recorder = recorderRef.current;
    if (recorder?.state === "recording") recorder.stop();
  }

  function selectClip(file: File) {
    if (!file.size || (file.type !== recordingType && (file.type || !/\.mp4$/i.test(file.name)))) {
      setError("Choose a playable MP4 clip.");
      return;
    }
    setError("");
    setClip(file);
  }

  function clear() {
    setError("");
    setClip(null);
  }

  return { state, clip, previewUrl, error, videoRef, start, stop, selectClip, clear };
}
