// Shared (M2, add-only after I0).
import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, initializeFirestore } from "firebase/firestore";
import { connectStorageEmulator, getStorage } from "firebase/storage";

export const app = initializeApp({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
});

/**
 * Free hosted demo (deploy/hf-space): the emulators sit behind the same origin as the app, through one proxy.
 * Works in production builds and over HTTPS. Off unless VITE_EMULATORS_SAME_ORIGIN=true at build time.
 */
const SAME_ORIGIN_EMULATORS = import.meta.env.VITE_EMULATORS_SAME_ORIGIN === "true";
const https = typeof location !== "undefined" && location.protocol === "https:";

export const auth = getAuth(app);
// Same-origin: talk to the Firestore emulator through the page's own host; long polling passes any proxy.
export const db = SAME_ORIGIN_EMULATORS
  ? initializeFirestore(app, { host: location.host, ssl: https, experimentalForceLongPolling: true })
  : getFirestore(app);
export const storage = getStorage(app);
export const PROJECT_ID: string = import.meta.env.VITE_PROJECT_ID ?? "demo";

/** Local development only: use the Firebase Emulator Suite (ports from firebase.json). */
const LOCAL_EMULATORS = import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === "true";
export const USE_EMULATORS = LOCAL_EMULATORS || SAME_ORIGIN_EMULATORS;

if (SAME_ORIGIN_EMULATORS) {
  connectAuthEmulator(auth, location.origin, { disableWarnings: true });
  connectStorageEmulator(storage, location.hostname, Number(location.port) || (https ? 443 : 80));
  // The SDK only uses HTTPS for emulators on Cloud Workstations; an HTTPS page would block plain-http calls.
  (storage as unknown as { _protocol: string })._protocol = https ? "https" : "http";
} else if (LOCAL_EMULATORS) {
  const host = import.meta.env.VITE_EMULATOR_HOST || "127.0.0.1";
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, 8081);
  connectStorageEmulator(storage, host, 9199);
}
