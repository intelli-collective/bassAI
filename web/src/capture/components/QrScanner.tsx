// S2 (M2): camera QR scanner (html5-qrcode). Reports every decoded text and
// camera failures; the parent decides what a code means.
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { useEffect, useId, useRef } from "react";

export type ScannerProblem = "denied" | "no-camera" | "insecure" | "unavailable";

export const SCANNER_MESSAGES: Record<ScannerProblem, string> = {
  denied: "Camera access is blocked. Allow the camera for this site in your browser settings, then scan again.",
  "no-camera": "No camera was found on this device. Choose the zone from the list instead.",
  insecure: "The camera needs a secure (https) connection. Open the app from its https address.",
  unavailable: "The camera could not start. Close other apps using it and scan again.",
};

function classify(cause: unknown): ScannerProblem {
  const text = String(cause instanceof Error ? `${cause.name} ${cause.message}` : cause);
  if (/NotAllowed|Permission|denied/i.test(text)) return "denied";
  if (/NotFound|no camera|Requested device not found/i.test(text)) return "no-camera";
  return "unavailable";
}

interface Props {
  onScan: (text: string) => void;
  onProblem: (problem: ScannerProblem) => void;
}

export function QrScanner({ onScan, onProblem }: Props) {
  const elementId = `qr-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const callbacks = useRef({ onScan, onProblem });
  callbacks.current = { onScan, onProblem };

  useEffect(() => {
    if (!window.isSecureContext || !navigator.mediaDevices) {
      callbacks.current.onProblem("insecure");
      return;
    }
    const scanner = new Html5Qrcode(elementId, {
      verbose: false,
      formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
    });
    const started = scanner.start(
      { facingMode: "environment" },
      {
        fps: 10,
        qrbox: (width, height) => {
          const side = Math.floor(Math.min(width, height) * 0.7);
          return { width: side, height: side };
        },
      },
      (text) => callbacks.current.onScan(text),
      () => undefined, // no code in this frame
    );
    let running = true;
    started.catch((cause) => {
      running = false;
      callbacks.current.onProblem(classify(cause));
    });
    // Stop only after start settles: stopping a starting scanner throws.
    return () => {
      void started
        .then(() => (running ? scanner.stop() : undefined))
        .then(() => scanner.clear())
        .catch(() => undefined);
    };
  }, [elementId]);

  return <div id={elementId} className="capture-scanner" aria-label="QR scanner camera view" />;
}
