/**
 * hybrid-provider.js — tier 2 of the cascade: cloud Gemini through
 * Firebase AI Logic, with Firebase App Check initialized first.
 *
 * This is the code the hackathon rules require: Firebase AI Logic imported
 * and actually called at runtime. The model is created with
 * InferenceMode.ONLY_IN_CLOUD because the cascade (src/router.js) owns the
 * routing policy now: Gemini Nano is tried directly through the Chrome
 * Prompt API first (src/nano-provider.js), and this tier is by definition
 * the cloud. If the SDK nevertheless reports the response's
 * `inferenceSource` as on-device, the cascade honors that ground truth in
 * the verdict — the plan never overrides the report.
 *
 * Pattern follows the official Firebase docs,
 * "Build hybrid experiences in Web apps with Firebase AI Logic":
 *   const ai = getAI(app, { backend: new GoogleAIBackend() });
 *   const model = getGenerativeModel(ai, { mode: InferenceMode.ONLY_IN_CLOUD, ... });
 *   const result = await model.generateContent(prompt);
 *   result.response.inferenceSource  // "on_device" | "in_cloud" (SDK v13)
 *
 * The model instance is created lazily inside `answerCloud()`, i.e. after
 * a user interaction (button click), as the docs require for inferenceMode.
 * Any failure — App Check, network, quota, billing — throws, and the
 * cascade falls back to the built-in reader with an honest reason.
 */
import { initializeApp } from "firebase/app";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from "firebase/ai";
import {
  assertConfigured,
  firebaseConfig,
  CLOUD_FALLBACK_MODEL,
} from "./firebase-config.js";
import { initAppCheck } from "./app-check.js";
import { buildPrompt } from "./router.js";

export { probeOnDevice } from "./probe.js";

let app = null;
let ai = null;

function ensureInitialized() {
  if (app) return;
  assertConfigured(); // throws a loud, specific error on placeholder values
  app = initializeApp(firebaseConfig);
  initAppCheck(app); // Firebase AI Logic requires App Check
  ai = getAI(app, { backend: new GoogleAIBackend() });
}

/**
 * Answer one request from cloud Gemini.
 * @returns {Promise<{text: string, inferenceSource: string|undefined}>}
 */
export async function answerCloud({ actionId, passage, question }) {
  ensureInitialized();
  const prompt = buildPrompt(actionId, passage, question);

  const model = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: CLOUD_FALLBACK_MODEL,
      generationConfig: { maxOutputTokens: 1024, temperature: 0.3 },
    },
  });

  const result = await model.generateContent(prompt);
  const text = result.response.text();
  if (!text || !text.trim()) {
    throw new Error("SightLine: cloud Gemini returned an empty answer.");
  }
  return { text, inferenceSource: result.response.inferenceSource };
}
