/**
 * verify-live-fallback.mjs — the verification artifact for the live
 * wiring, built 2026-12-09 (Wave 3, finding #86).
 *
 * TEST-LOG §4b cited a script by this name in the hosted copy; it was
 * never in this repo. This is that script, in this tree, runnable
 * from a clean checkout:
 *
 *   node scripts/verify-live-fallback.mjs [--config <file>] [--live]
 *
 * What it does, in order:
 *
 *  1. CONFIG — resolves the live config through the app's own
 *     resolver (src/firebase-config.js) from the process environment
 *     (FIREBASE_* / VITE_FIREBASE_*) and/or an owner-supplied JSON
 *     file (--config, or SIGHTLINE_CONFIG_FILE, or
 *     ./config.local.json when present) and reports, per field,
 *     which source supplied it. Values themselves are never printed.
 *  2. WIRING (always run) — exercises the hybrid tier END TO END
 *     against the local stand-in backend (src/stand-in-backend.js),
 *     which implements the exact model interface the Firebase
 *     adapter binds to (src/hybrid-core.js): config applied →
 *     assertConfigured passes → cloud tier answers through the real
 *     cascade → verdict names the cloud path → receipt issued.
 *  3. FALLBACK (always run) — the stand-in is made to throw a 403,
 *     reproducing the recorded live behaviour: the cascade must fall
 *     back to the built-in reader with an honest reason, and in
 *     private mode the cloud must never be attempted at all.
 *  4. LIVE (only with --live AND a complete config) — dynamically
 *     imports the real Firebase adapter (src/hybrid-provider.js)
 *     and attempts one real cloud call. Without --live this step is
 *     reported as NOT RUN, in those words — the stand-in results are
 *     never dressed up as a live run.
 *
 * Exit code 0 only if every run scenario passes.
 */
import { readFile } from "node:fs/promises";
import {
  resolveFirebaseConfig,
  setActiveFirebaseConfig,
  assertConfigured,
  getConfigStatus,
} from "../src/firebase-config.js";
import { createCloudTier } from "../src/hybrid-core.js";
import { createStandInModelFactory } from "../src/stand-in-backend.js";
import { runCascade } from "../src/router.js";
import { answerLocally } from "../src/local-reader.js";
import { buildReceipt } from "../src/receipt.js";

const args = process.argv.slice(2);
const live = args.includes("--live");
const configFlag = args.indexOf("--config");
const configPath =
  (configFlag >= 0 ? args[configFlag + 1] : null) ??
  process.env.SIGHTLINE_CONFIG_FILE ??
  "config.local.json";

const failures = [];
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures.push(label);
};

// ---- 1. Config resolution -------------------------------------------
let file = {};
try {
  file = JSON.parse(await readFile(configPath, "utf8"));
  console.log(`config file: ${configPath} (loaded; values not printed)`);
} catch {
  console.log(`config file: ${configPath} (not present — environment/placeholder only)`);
}
const resolved = resolveFirebaseConfig({ env: process.env, file });
setActiveFirebaseConfig(resolved);
const status = getConfigStatus();
for (const [field, source] of Object.entries(status.sources)) {
  console.log(`  config ${field}: ${source}`);
}
console.log(
  status.missing.length === 0
    ? "config: COMPLETE (all fields supplied by environment/file)"
    : `config: incomplete — missing ${status.missing.join(", ")} (demo mode until supplied)`
);

// ---- 2 + 3. Wiring and fallback against the stand-in ----------------
const PASSAGE =
  "The City Library will close its Main Street branch for renovations from Monday, December 7, through Friday, December 18, 2026. The Elm Street branch, located at 418 Elm Street, will extend its hours during the closure. The library's phone line, 555-0142, will be staffed during Elm Street hours.";
const local = async ({ actionId, passage, question }) => ({
  text: answerLocally(actionId, passage, question),
});

// A complete stand-in config proves the loader path end to end: with
// every field supplied (dummy values, local file only), the provider
// gate must open. The real owner's values change nothing downstream.
setActiveFirebaseConfig(
  resolveFirebaseConfig({
    env: {},
    file: {
      apiKey: "stand-in-api-key",
      authDomain: "stand-in.firebaseapp.com",
      projectId: "stand-in-project",
      storageBucket: "stand-in.firebasestorage.app",
      messagingSenderId: "000000000000",
      appId: "1:000000000000:web:standin",
      appCheckSiteKey: "stand-in-site-key",
    },
  })
);
let gateOpen = true;
try {
  assertConfigured();
} catch {
  gateOpen = false;
}
check("config gate opens when every field is supplied", gateOpen);

// Cloud success through the real cascade.
let cloudCalls = 0;
const cloudOk = createCloudTier({
  createModel: createStandInModelFactory({ onCall: () => cloudCalls++ }),
});
const okRun = await runCascade(
  { actionId: "summarize", passage: PASSAGE, question: "" },
  { availability: "unavailable", cloudModel: "gemini-3.5-flash-lite", engines: { cloud: cloudOk, local } }
);
check("stand-in cloud tier answers through the cascade", cloudCalls === 1 && /cloud/i.test(okRun.verdict.badge), okRun.verdict.badge);
const receipt = buildReceipt({
  answerText: okRun.text,
  passage: PASSAGE,
  pathPhrase: okRun.verdict.pathPhrase,
  engineLabel: okRun.verdict.engineLabel,
  latencyMs: 1,
});
check("receipt issued for the stand-in cloud answer", receipt.grounding.unverified.length === 0, receipt.summary);

// Cloud 403 → built-in reader fallback (the recorded live behaviour).
const cloud403 = createCloudTier({
  createModel: createStandInModelFactory({
    failWith: Object.assign(new Error("403 free-tier billing"), { code: 403 }),
  }),
});
const fallbackRun = await runCascade(
  { actionId: "summarize", passage: PASSAGE, question: "" },
  { availability: "unavailable", cloudModel: "gemini-3.5-flash-lite", engines: { cloud: cloud403, local } }
);
check(
  "cloud failure falls back to the built-in reader",
  /built-in reader/.test(fallbackRun.verdict.badge),
  fallbackRun.verdict.badge
);

// Private mode: the cloud is never attempted.
let privateCloudCalls = 0;
const cloudSpy = createCloudTier({
  createModel: createStandInModelFactory({ onCall: () => privateCloudCalls++ }),
});
await runCascade(
  { actionId: "summarize", passage: PASSAGE, question: "" },
  { availability: "unavailable", privateMode: true, cloudModel: "gemini-3.5-flash-lite", engines: { cloud: cloudSpy, local } }
);
check("private mode never attempts the cloud", privateCloudCalls === 0);

// ---- 4. Optional real live call --------------------------------------
if (live && status.missing.length === 0) {
  setActiveFirebaseConfig(resolved);
  try {
    const { answerCloud } = await import("../src/hybrid-provider.js");
    const answer = await answerCloud({
      actionId: "summarize",
      passage: PASSAGE,
      question: undefined,
    });
    check("LIVE cloud call answered", Boolean(answer.text), `inferenceSource=${answer.inferenceSource}`);
  } catch (err) {
    check("LIVE cloud call answered", false, err?.message ?? String(err));
  }
} else {
  console.log(
    "LIVE cloud call: NOT RUN (needs --live and a complete owner-supplied config) — stand-in results above are wiring proof, not a live run."
  );
}

if (failures.length) {
  console.error(`VERIFY FAIL: ${failures.join("; ")}`);
  process.exit(1);
}
console.log("VERIFY PASS: config resolution, hybrid wiring, 403 fallback, and private-mode isolation all reproduce from this tree.");
