// src/lib/firebase.ts
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { getStorage, connectStorageEmulator } from "firebase/storage";
import { getFunctions, connectFunctionsEmulator } from "firebase/functions";
import { getAnalytics, isSupported, type Analytics } from "firebase/analytics";
import { lasSamtycke } from "../utils/samtycke";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "demo-key",
  // authDomain styr VAR popup-inloggningen (Google) slutförs och vilken domän
  // Google visar i "Fortsätt till …"-raden. vadkul.se serverar samma hostings
  // /__/auth/handler, så vi använder vår egen domän i stället för firebaseapp-
  // defaulten (kräver vadkul.se som origin + redirect URI i OAuth-klienten,
  // tillagt 13/9). Remappningen är medveten: prod-env:en (WEB_ENV-secreten på
  // GitHub) bär fortfarande firebaseapp-domänen och en secret kan inte läsas
  // och patchas säkert härifrån — ett env-värde ANNAT än defaulten vinner
  // dock, så specialfall går fortfarande att styra via .env.
  authDomain: (process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
      && process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN !== 'vadkul-f2cb2.firebaseapp.com')
      ? process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
      : 'vadkul.se',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "demo-vadkul-local",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID
};

const app = initializeApp(firebaseConfig);
export { app };

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app, 'europe-west1'); // Matchar serverns region

// Kika om vi ska ansluta till lokala emulatorer.
// Kräver explicit opt-in — ansluter ALDRIG automatiskt bara för att du är på localhost.
const useEmulator =
  typeof window !== 'undefined' && (
    process.env.NEXT_PUBLIC_USE_EMULATOR === 'true' ||
    !!process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST ||
    firebaseConfig.projectId?.startsWith('demo-')
  );

if (useEmulator) {
  let firestorePort = 8080;
  let firestoreHost = 'localhost';

  if (process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST) {
    const parts = process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST.split(':');
    firestoreHost = parts[0];
    if (parts[1]) firestorePort = parseInt(parts[1], 10);
  } else if (firebaseConfig.projectId === 'demo-vadkul-test') {
    firestorePort = 8081;
  }

  try {
    connectFirestoreEmulator(db, firestoreHost, firestorePort);
    console.log(`🔥 Connected to Firestore Emulator on ${firestoreHost}:${firestorePort}`);
    
    connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
    console.log(`🔥 Connected to Auth Emulator on port 9099`);

    connectStorageEmulator(storage, 'localhost', 9199);
    console.log(`🔥 Connected to Storage Emulator on port 9199`);

    connectFunctionsEmulator(functions, 'localhost', 5001);
    console.log(`🔥 Connected to Functions Emulator on port 5001`);
  } catch (e) {
    console.warn("⚠️ Firebase emulators already connected or failed to connect:", e);
  }
}

// Initialize Analytics only in the browser and not in emulator/local dev.
// Inte heller på localhost (#256): webbens API-nyckel är låst till
// produktionsdomänen, så Firebase Installations svarar 403 PERMISSION_DENIED
// och felet syns i dev-overlayn. Dev-besök hör ändå inte hemma i GA4.
const isLocalhost = typeof window !== 'undefined'
  && /^(localhost|127\.0\.0\.1|\[::1\])$|\.localhost$/.test(window.location.hostname);
const useAnalytics = typeof window !== 'undefined' && !isLocalhost && !useEmulator && !firebaseConfig.projectId?.startsWith('demo-');
let analyticsStart: Promise<Analytics | null> | null = null;
/**
 * Google Analytics, eller null när det inte får eller kan köras. Startas
 * FÖRST när besökaren sagt ja till statistik (#474, utils/samtycke): redan
 * getAnalytics() sätter kakor. Händelser före ett ja kastas, de köas aldrig.
 */
export function hamtaAnalytics(): Promise<Analytics | null> {
  if (!useAnalytics || lasSamtycke() !== 'ja') return Promise.resolve(null);
  analyticsStart ??= isSupported().then(yes => yes ? getAnalytics(app) : null);
  return analyticsStart;
}
