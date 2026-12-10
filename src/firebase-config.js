/**
 * firebase-config.js — live-config LOADING for SightLine.
 *
 * The wiring is real code, not a paste-in file: this module resolves
 * the Firebase web-app config and the App Check site key from the
 * owner's supplied sources, in this order, per field:
 *
 *   1. Environment — build-time variables (Vite):
 *        VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN,
 *        VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_STORAGE_BUCKET,
 *        VITE_FIREBASE_MESSAGING_SENDER_ID, VITE_FIREBASE_APP_ID,
 *        VITE_FIREBASE_APPCHECK_SITE_KEY
 *      (the unprefixed FIREBASE_* spellings are also accepted, for
 *      Node tooling such as scripts/verify-live-fallback.mjs)
 *   2. Owner-supplied file — `config.local.json`, fetched at startup
 *      from the site root (the owner drops it in `public/`, or in
 *      `dist/` after a build; see config.local.example.json for the
 *      shape). This file is GITIGNORED and must never be committed.
 *   3. Built-in REPLACE_WITH_… placeholders — the fallback that keeps
 *      the app in demo mode until a real source lands.
 *
 * NO real values live in this repository, ever. Supplying the values
 * is the owner's secret-supply act (SETUP.md); everything downstream
 * of them — resolution, validation, provider init, the cascade — is
 * built and tested here. Until a complete config resolves,
 * `assertConfigured()` fails loudly, naming every missing field and
 * where to supply it.
 */

export const CONFIG_FILE_NAME = "config.local.json";

/** Field name -> accepted environment variable names, in priority order. */
export const ENV_NAMES = {
  apiKey: ["VITE_FIREBASE_API_KEY", "FIREBASE_API_KEY"],
  authDomain: ["VITE_FIREBASE_AUTH_DOMAIN", "FIREBASE_AUTH_DOMAIN"],
  projectId: ["VITE_FIREBASE_PROJECT_ID", "FIREBASE_PROJECT_ID"],
  storageBucket: ["VITE_FIREBASE_STORAGE_BUCKET", "FIREBASE_STORAGE_BUCKET"],
  messagingSenderId: [
    "VITE_FIREBASE_MESSAGING_SENDER_ID",
    "FIREBASE_MESSAGING_SENDER_ID",
  ],
  appId: ["VITE_FIREBASE_APP_ID", "FIREBASE_APP_ID"],
  appCheckSiteKey: [
    "VITE_FIREBASE_APPCHECK_SITE_KEY",
    "FIREBASE_APPCHECK_SITE_KEY",
  ],
};

const FIREBASE_FIELDS = [
  "apiKey",
  "authDomain",
  "projectId",
  "storageBucket",
  "messagingSenderId",
  "appId",
];

const PLACEHOLDERS = {
  apiKey: "REPLACE_WITH_API_KEY",
  authDomain: "REPLACE_WITH_PROJECT_ID.firebaseapp.com",
  projectId: "REPLACE_WITH_PROJECT_ID",
  storageBucket: "REPLACE_WITH_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "REPLACE_WITH_SENDER_ID",
  appId: "REPLACE_WITH_APP_ID",
  appCheckSiteKey: "REPLACE_WITH_RECAPTCHA_ENTERPRISE_SITE_KEY",
};

const PLACEHOLDER = /^REPLACE_WITH_/;

function usable(value) {
  return typeof value === "string" && value.trim() !== "" && !PLACEHOLDER.test(value);
}

/** The owner file may be flat ({apiKey, …}) or nested ({firebaseConfig: {…}, appCheckSiteKey}). */
export function normalizeFileConfig(file) {
  if (!file || typeof file !== "object") return {};
  const nested =
    file.firebaseConfig && typeof file.firebaseConfig === "object"
      ? file.firebaseConfig
      : {};
  const out = { ...nested };
  for (const field of [...FIREBASE_FIELDS, "appCheckSiteKey"]) {
    if (file[field] !== undefined && out[field] === undefined) out[field] = file[field];
  }
  if (file.appCheckSiteKey !== undefined && out.appCheckSiteKey === undefined) {
    out.appCheckSiteKey = file.appCheckSiteKey;
  }
  return out;
}

/**
 * Resolve the effective config from the given sources. Pure and
 * unit-tested (tests/hybrid-wiring.test.mjs).
 *
 * @param {object} [sources]
 * @param {object} [sources.env]  environment map (e.g. import.meta.env or process.env)
 * @param {object} [sources.file] parsed owner-supplied config file contents
 * @returns {{firebaseConfig: object, appCheckSiteKey: string,
 *            missing: string[], sources: Record<string, string>}}
 *   `sources[field]` is "environment", "file", or "placeholder".
 */
export function resolveFirebaseConfig({ env = {}, file = {} } = {}) {
  const fileConfig = normalizeFileConfig(file);
  const values = {};
  const sources = {};
  const missing = [];
  for (const field of [...FIREBASE_FIELDS, "appCheckSiteKey"]) {
    let value = PLACEHOLDERS[field];
    let source = "placeholder";
    if (usable(fileConfig[field])) {
      value = fileConfig[field];
      source = "file";
    }
    for (const name of ENV_NAMES[field] ?? []) {
      if (usable(env?.[name])) {
        value = env[name];
        source = "environment";
        break;
      }
    }
    values[field] = value;
    sources[field] = source;
    if (source === "placeholder") missing.push(field);
  }
  const firebaseConfig = {};
  for (const field of FIREBASE_FIELDS) firebaseConfig[field] = values[field];
  return {
    firebaseConfig,
    appCheckSiteKey: values.appCheckSiteKey,
    missing,
    sources,
  };
}

function viteEnv() {
  try {
    return import.meta.env ?? {};
  } catch {
    return {};
  }
}

let active = resolveFirebaseConfig({ env: viteEnv() });

export let firebaseConfig = active.firebaseConfig;
export let appCheckSiteKey = active.appCheckSiteKey;

/** Install a resolved config as the active one (used by the loader and by tests). */
export function setActiveFirebaseConfig(resolved) {
  active = resolved;
  firebaseConfig = resolved.firebaseConfig;
  appCheckSiteKey = resolved.appCheckSiteKey;
  return active;
}

/** Status of the active config: what is set, from where, what is missing. */
export function getConfigStatus() {
  return {
    configured: isFirebaseConfigured(),
    appCheckConfigured: isAppCheckConfigured(),
    missing: [...active.missing],
    sources: { ...active.sources },
  };
}

/**
 * Load the live config: environment first, then the owner-supplied
 * `config.local.json` file (fetched from the site root) for any field
 * the environment did not supply. A missing/unreadable file is not an
 * error — the app simply stays in demo mode. Resolves with the
 * config status; never throws.
 *
 * @param {object} [options]
 * @param {Function} [options.fetchImpl]  fetch implementation (injected by tests/tools)
 * @param {string}   [options.url]        config file URL (default: site-root config.local.json)
 * @param {object}   [options.env]        environment map (default: the Vite env)
 */
export async function loadFirebaseConfig({ fetchImpl, url, env } = {}) {
  const envMap = env ?? viteEnv();
  let file = {};
  const doFetch =
    fetchImpl ?? (typeof fetch === "function" ? fetch : null);
  if (doFetch) {
    try {
      const res = await doFetch(url ?? CONFIG_FILE_NAME);
      if (res && res.ok) file = await res.json();
    } catch {
      file = {}; // no owner file present — demo mode, not an error
    }
  }
  return setActiveFirebaseConfig(resolveFirebaseConfig({ env: envMap, file }));
}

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
 * Fail loudly rather than silently calling Firebase with placeholder
 * values. Called by the real provider before any Firebase
 * initialization happens.
 */
export function assertConfigured() {
  const missing = active.missing;
  if (missing.length > 0) {
    throw new Error(
      `SightLine: Firebase is not configured. Missing real values for: ${missing.join(
        ", "
      )}. Supply them via the VITE_FIREBASE_* environment variables or an owner-supplied ${CONFIG_FILE_NAME} — see SETUP.md.`
    );
  }
}

/** Cloud model used when hybrid inference falls back to the cloud. */
export const CLOUD_FALLBACK_MODEL = "gemini-3.5-flash-lite";
