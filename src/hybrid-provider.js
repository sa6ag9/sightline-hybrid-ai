/**
 * hybrid-provider.js — tier 2 of the cascade: cloud Gemini through
 * Firebase AI Logic, with Firebase App Check initialized first.
 *
 * This is the live adapter: it binds the dependency-free cloud-tier
 * core (src/hybrid-core.js) to the Firebase SDK. The model is
 * created with InferenceMode.ONLY_IN_CLOUD because the cascade
 * (src/router.js) owns the routing policy: Gemini Nano is tried
 * directly through the Chrome Prompt API first
 * (src/nano-provider.js), and this tier is by definition the cloud.
 * If the SDK nevertheless reports the response's `inferenceSource`
 * as on-device, the cascade honors that ground truth in the
 * verdict — the plan never overrides the report.
 *
 * Config comes from src/firebase-config.js's loader (environment
 * and/or the owner-supplied config.local.json — never values
 * committed to this repo). `assertConfigured()` runs before any
 * Firebase initialization, so a tree without the owner's values
 * fails loudly here and the cascade falls back honestly.
 *
 * Pattern follows the official Firebase docs,
 * "Build hybrid experiences in Web apps with Firebase AI Logic":
 *   const ai = getAI(app, { backend: new GoogleAIBackend() });
 *   const model = getGenerativeModel(ai, { mode: InferenceMode.ONLY_IN_CLOUD, ... });
 *   const result = await model.generateContent(prompt);
 *   result.response.inferenceSource  // "on_device" | "in_cloud" (SDK v13)
 *
 * The model instance is created lazily inside `answerCloud()`, i.e.
 * after a user interaction (button click), as the docs require for
 * inferenceMode. Any failure — App Check, network, quota, billing —
 * throws, and the cascade falls back to the built-in reader with an
 * honest reason.
 */
import { initializeApp } from "firebase/app";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from "firebase/ai";
import {
  assertConfigured,
  firebaseConfig,
  CLOUD_FALLBACK_MODEL,
} from "./firebase-config.js";
import { initAppCheck } from "./app-check.js";
import { createCloudTier } from "./hybrid-core.js";

export { probeOnDevice } from "./probe.js";

let app = null;
let ai = null;

function ensureInitialized() {
  if (app) return;
  assertConfigured(); // throws a loud, specific error when config is missing
  app = initializeApp(firebaseConfig);
  initAppCheck(app); // Firebase AI Logic requires App Check
  ai = getAI(app, { backend: new GoogleAIBackend() });
}

function createFirebaseModel() {
  ensureInitialized();
  return getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: CLOUD_FALLBACK_MODEL,
      generationConfig: { maxOutputTokens: 1024, temperature: 0.3 },
    },
  });
}

const answerViaFirebase = createCloudTier({ createModel: createFirebaseModel });

/**
 * Answer one request from cloud Gemini.
 * @returns {Promise<{text: string, inferenceSource: string|undefined}>}
 */
export async function answerCloud(request) {
  return answerViaFirebase(request);
}
