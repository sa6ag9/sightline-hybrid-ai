/**
 * app-check.js — Firebase App Check for SightLine.
 *
 * Firebase AI Logic requires App Check. In production this uses the
 * reCAPTCHA Enterprise provider with the site key resolved by firebase-config.js
 * (environment or the owner-supplied config.local.json — never a committed value).
 * For local development and for the hackathon submission, debug tokens are
 * accepted by the rules: set `self.FIREBASE_APPCHECK_DEBUG_TOKEN = true`
 * before this module loads (main.js does this automatically on localhost)
 * and register the printed token in the Firebase console
 * (App Check → Apps → Manage debug tokens). See SETUP.md.
 */
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { appCheckSiteKey, isAppCheckConfigured } from "./firebase-config.js";

export function initAppCheck(app) {
  if (!isAppCheckConfigured()) {
    // Fail loudly: App Check is a hard requirement of Firebase AI Logic,
    // and silently skipping it would produce confusing backend errors later.
    throw new Error(
      "SightLine: App Check site key missing. Supply it via VITE_FIREBASE_APPCHECK_SITE_KEY or config.local.json — see SETUP.md."
    );
  }
  return initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
    isTokenAutoRefreshEnabled: true,
  });
}
