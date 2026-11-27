/**
 * mock-provider.js — DEMO MODE simulated AI engine.
 *
 * Used only when src/firebase-config.js still holds placeholder values.
 * It stands in for BOTH AI tiers of the cascade (Gemini Nano and cloud
 * Gemini) with a small simulated answerer, reporting the inferenceSource
 * the real stack would report for the probed availability: "on_device"
 * when the probe says Gemini Nano is available, "in_cloud" otherwise.
 * The cascade builds the verdict, and demo mode is disclosed in it.
 *
 * It exists so the app — and judges — can run the complete flow with zero
 * setup. It is never used once real Firebase values are configured. The
 * built-in reader (src/local-reader.js) is NOT simulated: in demo mode it
 * works for real, exactly as in live mode.
 */
import { buildPrompt, OnDeviceAvailability } from "./router.js";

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
        .map((s) => `* ${s}`)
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

/**
 * Simulated AI answer.
 * @returns {Promise<{text: string, inferenceSource: "on_device"|"in_cloud"}>}
 */
export async function answer({ actionId, passage, question, availability }) {
  // Validate/compose exactly like the real providers do.
  buildPrompt(actionId, passage, question);
  // Small delay so the UI state changes are visible, like a real call.
  await new Promise((r) => setTimeout(r, 350));

  // Match what the real SDK reports (firebase 13.x: "on_device"/"in_cloud").
  const inferenceSource =
    availability === OnDeviceAvailability.AVAILABLE ? "on_device" : "in_cloud";

  return { text: mockAnswer(actionId, passage, question), inferenceSource };
}
