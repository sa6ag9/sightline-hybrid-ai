/**
 * hybrid-provider.js — the real Firebase AI Logic hybrid inference provider.
 *
 * This is the runtime heart of SightLine and the code the hackathon rules
 * require: Firebase AI Logic imported and actually called, configured for
 * HYBRID inference — on-device first (Gemini Nano via the Chrome Prompt API),
 * cloud Gemini fallback — with Firebase App Check initialized first.
 *
 * Pattern follows the official Firebase docs,
 * "Build hybrid experiences in Web apps with Firebase AI Logic":
 *   const ai = getAI(app, { backend: new GoogleAIBackend() });
 *   const model = getGenerativeModel(ai, { mode: InferenceMode.PREFER_ON_DEVICE, ... });
 *   const result = await model.generateContent(prompt);
 *   result.response.inferenceSource  // "on_device" | "in_cloud" (SDK v13)
 *
 * The model instance is created lazily inside `answer()`, i.e. after a user
 * interaction (button click), as the docs require for inferenceMode.
 */
import { initializeApp } from "firebase/app";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from "firebase/ai";
import {
  assertConfigured,
  firebaseConfig,
  CLOUD_FALLBACK_MODEL,
} from "./firebase-config.js";
import { initAppCheck } from "./app-check.js";
import { buildPrompt, explainInference } from "./router.js";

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
 * Answer one request through hybrid inference.
 * @returns {Promise<{text: string, verdict: object, latencyMs: number}>}
 */
export async function answer({ actionId, passage, question, availability }) {
  ensureInitialized();
  const prompt = buildPrompt(actionId, passage, question);

  const model = getGenerativeModel(ai, {
    mode: InferenceMode.PREFER_ON_DEVICE,
    inCloudParams: {
      model: CLOUD_FALLBACK_MODEL,
      generationConfig: { maxOutputTokens: 1024, temperature: 0.3 },
    },
    onDeviceParams: {
      createOptions: {
        expectedInputs: [{ type: "text", languages: ["en"] }],
        expectedOutputs: [{ type: "text", languages: ["en"] }],
        initialPrompts: [
          {
            role: "system",
            content: [
              {
                type: "text",
                value:
                  "You are SightLine, a reading assistant for blind and low-vision users. Be clear, concrete and concise. Never invent facts that are not in the passage.",
              },
            ],
          },
        ],
      },
    },
  });

  const started = performance.now();
  const result = await model.generateContent(prompt);
  const latencyMs = Math.round(performance.now() - started);

  return {
    text: result.response.text(),
    verdict: explainInference({
      inferenceSource: result.response.inferenceSource,
      availability,
      cloudModel: CLOUD_FALLBACK_MODEL,
      demoMode: false,
    }),
    latencyMs,
  };
}
