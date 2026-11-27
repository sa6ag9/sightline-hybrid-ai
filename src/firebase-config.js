/**
 * firebase-config.js — THE ONLY FILE YOU NEED TO EDIT TO GO LIVE.
 *
 * Every Firebase value for SightLine lives here. Until real values are pasted
 * in, the placeholders below make the app run in DEMO MODE (a local mock
 * provider exercises the exact same routing logic), and `assertConfigured()`
 * fails loudly the moment any code path tries to use Firebase for real.
 *
 * Where to get each value: see SETUP.md (Firebase console steps, ~5 minutes).
 * Do NOT commit real production values for a public deployment without
 * reviewing Firebase's guidance; note the rules for this hackathon also say
 * submissions must not contain production API keys / live project secrets —
 * use a dedicated hackathon Firebase project.
 */

export const firebaseConfig = {
  // Firebase console → Project settings → General → "Your apps" → Web app.
  apiKey: "REPLACE_WITH_API_KEY",
  authDomain: "REPLACE_WITH_PROJECT_ID.firebaseapp.com",
  projectId: "REPLACE_WITH_PROJECT_ID",
  storageBucket: "REPLACE_WITH_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "REPLACE_WITH_SENDER_ID",
  appId: "REPLACE_WITH_APP_ID",
};

export const appCheckSiteKey = "REPLACE_WITH_RECAPTCHA_ENTERPRISE_SITE_KEY";

/** Cloud model used when hybrid inference falls back to the cloud. */
export const CLOUD_FALLBACK_MODEL = "gemini-3.5-flash-lite";

const PLACEHOLDER = /^REPLACE_WITH_/;

export function isFirebaseConfigured() {
  return (
    !PLACEHOLDER.test(firebaseConfig.apiKey) &&
    !PLACEHOLDER.test(firebaseConfig.projectId) &&
    !PLACEHOLDER.test(firebaseConfig.appId)
  );
}

export function isAppCheckConfigured() {
  return !PLACEHOLDER.test(appCheckSiteKey);
}

/**
 * Fail loudly rather than silently calling Firebase with placeholder values.
 * Called by the real provider before any Firebase initialization happens.
 */
export function assertConfigured() {
  const missing = [];
  for (const [key, value] of Object.entries(firebaseConfig)) {
    if (typeof value === "string" && PLACEHOLDER.test(value)) missing.push(key);
  }
  if (missing.length > 0) {
    throw new Error(
      `SightLine: Firebase is not configured. Missing real values for: ${missing.join(
        ", "
      )}. Paste your Firebase web-app config into src/firebase-config.js — see SETUP.md.`
    );
  }
  if (!isAppCheckConfigured()) {
    throw new Error(
      "SightLine: Firebase App Check is not configured. Paste your reCAPTCHA Enterprise site key as appCheckSiteKey in src/firebase-config.js — see SETUP.md."
    );
  }
}
