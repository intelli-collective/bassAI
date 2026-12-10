// S2 (M2): record a narrated walkthrough in the browser, or take a clip from the
// phone's camera app / a file. Produces one MP4 Blob for upload.
import { useEffect, useRef, useState } from "react";
import {
  canRecordMp4, classifyMediaError, isMp4File, MAX_RECORDING_SECONDS, MAX_UPLOAD_BYTES,
  MEDIA_MESSAGES, pickRecordingType, type MediaProblem,
} from "../lib/recording";

export type RecorderState = "idle" | "starting" | "recording";

export function useWalkthroughRecorder() {
  const [state, setState] = useState<RecorderState>("idle");
  const [clip, setClip] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>();
  const [problem, setProblem] = useState<MediaProblem | null>(null);
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [noAudio, setNoAudio] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const recorderRef = useRef<MediaRecorder>();
  const streamRef = useRef<MediaStream>();
  const activeRef = useRef(false);
  const [canRecord] = useState(canRecordMp4);

  // Stop the camera when the page closes.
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

  // Elapsed timer and hard stop while recording.
  useEffect(() => {
    if (state !== "recording") return;
    const started = Date.now();
    setElapsed(0);
    const timer = window.setInterval(() => {
      const seconds = (Date.now() - started) / 1000;
      setElapsed(seconds);
      if (seconds >= MAX_RECORDING_SECONDS) stop();
    }, 250);
    return () => window.clearInterval(timer);
  }, [state]);

  function fail(kind: MediaProblem) {
    setProblem(kind);
    setError(MEDIA_MESSAGES[kind]);
  }

  async function start() {
    setError("");
    setProblem(null);
    if (!window.isSecureContext) return fail("insecure");
    const mimeType = canRecord ? pickRecordingType((t) => MediaRecorder.isTypeSupported(t)) : null;
    if (!mimeType) return fail("unsupported");

    setState("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (!activeRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setNoAudio(stream.getAudioTracks().length === 0);
      if (videoRef.current) videoRef.current.srcObject = stream;

      const recorder = new MediaRecorder(stream, { mimeType });
      recorderRef.current = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      recorder.onstop = () => {
        closeStream();
        if (chunks.length) setClip(new Blob(chunks, { type: "video/mp4" }));
        else setError("The camera did not save a clip. Record again or use the phone's camera app.");
        setState("idle");
      };
      recorder.onerror = () => {
        recorder.onstop = null;
        closeStream();
        fail("failed");
        setState("idle");
      };
      recorder.start(1000); // 1 s chunks: a crash keeps what was recorded so far
      setState("recording");
    } catch (cause) {
      closeStream();
      if (!activeRef.current) return;
      fail(classifyMediaError(cause));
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

  /** A clip from the phone's camera app or the file picker. */
  function selectClip(file: File) {
    if (!isMp4File(file)) {
      setError("Choose an MP4 video. On iPhone, set Camera > Formats to Most Compatible.");
      return;
    }
    if (file.size >= MAX_UPLOAD_BYTES) {
      setError("This video is larger than 300 MB. Record a shorter walkthrough.");
      return;
    }
    setError("");
    setProblem(null);
    setNoAudio(false);
    setElapsed(0);
    setClip(file);
  }

  function clear() {
    setError("");
    setProblem(null);
    setNoAudio(false);
    setElapsed(0);
    setClip(null);
  }

  return {
    state, clip, previewUrl, error, problem, elapsed, noAudio, canRecord, videoRef,
    start, stop, selectClip, clear,
  };
}

export type WalkthroughRecorder = ReturnType<typeof useWalkthroughRecorder>;
