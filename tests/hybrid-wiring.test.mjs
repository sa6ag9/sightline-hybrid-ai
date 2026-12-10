import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertConfigured,
  getConfigStatus,
  isFirebaseConfigured,
  loadFirebaseConfig,
  resolveFirebaseConfig,
  setActiveFirebaseConfig,
} from "../src/firebase-config.js";
import { createCloudTier } from "../src/hybrid-core.js";
import { createStandInModelFactory } from "../src/stand-in-backend.js";
import { runCascade, OnDeviceAvailability } from "../src/router.js";
import { answerLocally } from "../src/local-reader.js";

const FULL_FILE = {
  apiKey: "file-api-key",
  authDomain: "demo.firebaseapp.com",
  projectId: "demo-project",
  storageBucket: "demo.firebasestorage.app",
  messagingSenderId: "1234567890",
  appId: "1:1234567890:web:abc",
  appCheckSiteKey: "file-site-key",
};

const PASSAGE =
  "The City Library will close its Main Street branch for renovations from Monday, December 7, through Friday, December 18, 2026. The Elm Street branch, located at 418 Elm Street, will extend its hours during the closure.";
const REQ = { actionId: "summarize", passage: PASSAGE, question: "" };
const local = async ({ actionId, passage, question }) => ({
  text: answerLocally(actionId, passage, question),
});

// Every test that mutates the active config restores the placeholder
// state afterwards, so test order cannot leak a "configured" app.
function restorePlaceholders() {
  setActiveFirebaseConfig(resolveFirebaseConfig({}));
}

test("config resolution: placeholders when nothing is supplied", () => {
  const r = resolveFirebaseConfig({});
  assert.equal(r.missing.length, 7);
  assert.ok(r.firebaseConfig.apiKey.startsWith("REPLACE_WITH_"));
  assert.equal(r.sources.apiKey, "placeholder");
});

test("config resolution: owner file supplies every field (flat and nested shapes)", () => {
  const flat = resolveFirebaseConfig({ file: FULL_FILE });
  assert.deepEqual(flat.missing, []);
  assert.equal(flat.firebaseConfig.projectId, "demo-project");
  assert.equal(flat.sources.appCheckSiteKey, "file");
  const nested = resolveFirebaseConfig({
    file: { firebaseConfig: { ...FULL_FILE }, appCheckSiteKey: "file-site-key" },
  });
  assert.deepEqual(nested.missing, []);
  assert.equal(nested.appCheckSiteKey, "file-site-key");
});

test("config resolution: environment wins over the owner file, per field", () => {
  const r = resolveFirebaseConfig({
    env: { VITE_FIREBASE_PROJECT_ID: "env-project", FIREBASE_API_KEY: "env-key" },
    file: FULL_FILE,
  });
  assert.equal(r.firebaseConfig.projectId, "env-project");
  assert.equal(r.sources.projectId, "environment");
  assert.equal(r.firebaseConfig.apiKey, "env-key");
  assert.equal(r.firebaseConfig.appId, FULL_FILE.appId);
  assert.equal(r.sources.appId, "file");
  assert.deepEqual(r.missing, []);
});

test("config resolution: placeholder values in a source do not count as supplied", () => {
  const r = resolveFirebaseConfig({
    env: { VITE_FIREBASE_API_KEY: "REPLACE_WITH_API_KEY" },
    file: { apiKey: "REPLACE_WITH_API_KEY" },
  });
  assert.ok(r.missing.includes("apiKey"));
  assert.equal(r.sources.apiKey, "placeholder");
});

test("loader: fetched owner file activates live mode; a missing file keeps demo mode", async () => {
  try {
    const status = await loadFirebaseConfig({
      env: {},
      fetchImpl: async () => ({ ok: true, json: async () => FULL_FILE }),
    });
    assert.equal(status.missing.length, 0);
    assert.equal(isFirebaseConfigured(), true);
    assert.doesNotThrow(() => assertConfigured());
    assert.equal(getConfigStatus().sources.projectId, "file");

    const status2 = await loadFirebaseConfig({
      env: {},
      fetchImpl: async () => ({ ok: false, json: async () => ({}) }),
    });
    assert.equal(status2.missing.length, 7);
    assert.equal(isFirebaseConfigured(), false);
    assert.throws(() => assertConfigured(), /Firebase is not configured/);
  } finally {
    restorePlaceholders();
  }
});

test("hybrid wiring end to end: stand-in cloud tier answers through the real cascade", async () => {
  let calls = 0;
  const cloud = createCloudTier({
    createModel: createStandInModelFactory({ onCall: () => calls++ }),
  });
  const res = await runCascade(REQ, {
    availability: OnDeviceAvailability.UNAVAILABLE,
    cloudModel: "gemini-3.5-flash-lite",
    engines: { cloud, local },
  });
  assert.equal(calls, 1);
  assert.equal(res.verdict.path, "cloud");
  assert.match(res.verdict.badge, /Answered in the cloud/);
  assert.match(res.text, /City Library/);
});

test("hybrid wiring: the prompt the model receives is the real buildPrompt output", async () => {
  let seenPrompt = "";
  const cloud = createCloudTier({
    createModel: createStandInModelFactory({ onCall: (p) => (seenPrompt = p) }),
  });
  await cloud(REQ);
  assert.match(seenPrompt, /"""/);
  assert.ok(seenPrompt.includes(PASSAGE));
});

test("hybrid wiring: a 403 from the backend falls back to the built-in reader", async () => {
  const cloud = createCloudTier({
    createModel: createStandInModelFactory({
      failWith: Object.assign(new Error("403 free-tier billing"), { code: 403 }),
    }),
  });
  const res = await runCascade(REQ, {
    availability: OnDeviceAvailability.UNAVAILABLE,
    cloudModel: "gemini-3.5-flash-lite",
    engines: { cloud, local },
  });
  assert.equal(res.verdict.path, "local");
  assert.match(res.verdict.badge, /built-in reader \(no AI model\)/);
  assert.equal(res.failures.length, 1);
  assert.equal(res.failures[0].path, "cloud");
});

test("hybrid wiring: private mode never invokes the stand-in cloud", async () => {
  let calls = 0;
  const cloud = createCloudTier({
    createModel: createStandInModelFactory({ onCall: () => calls++ }),
  });
  const res = await runCascade(REQ, {
    availability: OnDeviceAvailability.UNAVAILABLE,
    privateMode: true,
    cloudModel: "gemini-3.5-flash-lite",
    engines: { cloud, local },
  });
  assert.equal(calls, 0);
  assert.equal(res.verdict.path, "local");
});

test("hybrid wiring: an empty model answer is rejected, not served", async () => {
  const cloud = createCloudTier({
    createModel: () => ({
      generateContent: async () => ({
        response: { text: () => "   ", inferenceSource: "in_cloud" },
      }),
    }),
  });
  await assert.rejects(() => cloud(REQ), /empty answer/);
});

test("hybrid wiring: inferenceSource reported by the backend passes through untouched", async () => {
  const cloud = createCloudTier({
    createModel: () => ({
      generateContent: async () => ({
        response: { text: () => "an answer", inferenceSource: "on_device" },
      }),
    }),
  });
  const out = await cloud(REQ);
  assert.equal(out.inferenceSource, "on_device");
});
