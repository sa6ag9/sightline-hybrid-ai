/**
 * nano-provider.js — tier 1 of the cascade: Gemini Nano, called DIRECTLY
 * through the Chrome Prompt API (no Firebase, no network).
 *
 * The router only routes here when the probe reported availability
 * "available". Any failure — API missing, session creation refused, a
 * prompt error mid-answer — throws, and the cascade falls through to the
 * cloud or the built-in reader with an honest reason.
 */
import { buildPrompt } from "./router.js";

const SESSION_OPTIONS = {
  expectedInputs: [{ type: "text", languages: ["en"] }],
  expectedOutputs: [{ type: "text", languages: ["en"] }],
  initialPrompts: [
    {
      role: "system",
      content:
        "You are SightLine, a reading assistant for blind and low-vision users. Be clear, concrete and concise. Never invent facts that are not in the passage.",
    },
  ],
};

/**
 * Answer one request on-device.
 * @returns {Promise<{text: string, inferenceSource: "on_device"}>}
 */
export async function answerNano({ actionId, passage, question }) {
  if (typeof LanguageModel === "undefined") {
    throw new Error("SightLine: the Chrome Prompt API is not available in this browser.");
  }
  const prompt = buildPrompt(actionId, passage, question);
  let session = null;
  try {
    session = await LanguageModel.create(SESSION_OPTIONS);
    const text = await session.prompt(prompt);
    if (!text || !String(text).trim()) {
      throw new Error("SightLine: the on-device model returned an empty answer.");
    }
    return { text: String(text), inferenceSource: "on_device" };
  } finally {
    try {
      session?.destroy?.();
    } catch {
      // Destroying a session must never mask the answer (or the error).
    }
  }
}
