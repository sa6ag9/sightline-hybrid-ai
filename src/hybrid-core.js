/**
 * hybrid-core.js — the cloud tier's logic, separated from the
 * Firebase SDK so the whole wiring path can be exercised end to end
 * without a live project.
 *
 * `createCloudTier({ createModel })` takes a model factory with the
 * exact shape the Firebase adapter uses (a model object exposing
 * `generateContent(prompt)` resolving to
 * `{ response: { text(), inferenceSource } }`) and returns the
 * cascade engine: compose the prompt with the real `buildPrompt`,
 * call the model, reject an empty answer, and pass the model's
 * reported `inferenceSource` through untouched (the cascade owns
 * the verdict; the plan never overrides the report).
 *
 * src/hybrid-provider.js binds this core to Firebase AI Logic;
 * tests and scripts/verify-live-fallback.mjs bind it to the local
 * stand-in backend (src/stand-in-backend.js) — the same interface,
 * so what passes against the stand-in is the wiring the live
 * adapter runs.
 *
 * Dependency-free and unit-tested (tests/hybrid-wiring.test.mjs).
 */
import { buildPrompt } from "./router.js";

export function createCloudTier({ createModel }) {
  if (typeof createModel !== "function") {
    throw new Error("SightLine: createCloudTier requires a createModel factory.");
  }
  return async function answerViaCloud({ actionId, passage, question }) {
    const prompt = buildPrompt(actionId, passage, question);
    const model = createModel();
    const result = await model.generateContent(prompt);
    const text = result?.response?.text();
    if (!text || !text.trim()) {
      throw new Error("SightLine: cloud model returned an empty answer.");
    }
    return { text, inferenceSource: result.response.inferenceSource };
  };
}
