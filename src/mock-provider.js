/**
 * mock-provider.js — DEMO MODE provider.
 *
 * Used only when src/firebase-config.js still holds placeholder values.
 * It exercises the exact same routing/reporting logic as the real Firebase
 * provider (buildPrompt + explainInference from router.js) with a small,
 * honest extractive summarizer, and simulates the path Firebase AI Logic
 * would take: on-device when the probe says Gemini Nano is available,
 * cloud otherwise. Every response is labelled as a simulation in the UI.
 *
 * It exists so the app — and judges — can run the complete flow with zero
 * setup, and so the routing logic is testable without a live Firebase
 * project. It is never used once real Firebase values are configured.
 */
import { buildPrompt, explainInference, OnDeviceAvailability } from "./router.js";
import { CLOUD_FALLBACK_MODEL } from "./firebase-config.js";

function firstSentences(text, count) {
  const sentences = text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);
  return sentences.slice(0, count);
}

function mockAnswer(actionId, passage, question) {
  const clean = passage.trim();
  switch (actionId) {
    case "summarize":
      return firstSentences(clean, 2).join(" ") || clean;
    case "keyPoints":
      return firstSentences(clean, 4)
        .map((s, i) => `${i + 1}. ${s}`)
        .join("\n");
    case "simplify":
      return (
        "In simpler words: " + (firstSentences(clean, 2).join(" ") || clean)
      );
    case "ask": {
      const q = question.toLowerCase();
      const hit = firstSentences(clean, 8).find((s) =>
        q
          .split(/\W+/)
          .filter((w) => w.length > 3)
          .some((w) => s.toLowerCase().includes(w))
      );
      return hit
        ? `Based on the passage: ${hit}`
        : "The passage does not appear to contain the answer to that question.";
    }
    default:
      return clean;
  }
}

export async function answer({ actionId, passage, question, availability }) {
  // Validate/compose exactly like the real provider does.
  buildPrompt(actionId, passage, question);
  const started = performance.now();
  // Small delay so the UI state changes are visible, like a real call.
  await new Promise((r) => setTimeout(r, 350));
  const latencyMs = Math.round(performance.now() - started);

  // Match what the real SDK reports (firebase 13.x: "on_device"/"in_cloud").
  const inferenceSource =
    availability === OnDeviceAvailability.AVAILABLE ? "on_device" : "in_cloud";

  return {
    text: mockAnswer(actionId, passage, question),
    verdict: explainInference({
      inferenceSource,
      availability,
      cloudModel: CLOUD_FALLBACK_MODEL,
      demoMode: true,
    }),
    latencyMs,
  };
}
