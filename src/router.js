/**
 * router.js — pure hybrid-routing reporting logic.
 *
 * No Firebase, no DOM, no network: this module turns raw facts (the Chrome
 * Prompt API availability probe + the `inferenceSource` Firebase AI Logic
 * reports on every hybrid response) into the user-facing verdict SightLine
 * shows after every answer: WHICH path answered, and WHY.
 *
 * It is deliberately dependency-free so it can be unit-tested in plain Node
 * (see tests/router.test.mjs) and reused by both the real Firebase provider
 * and the demo/mock provider.
 */

/** Values the Chrome Prompt API (`LanguageModel.availability()`) can return. */
export const OnDeviceAvailability = {
  AVAILABLE: "available",
  DOWNLOADABLE: "downloadable",
  DOWNLOADING: "downloading",
  UNAVAILABLE: "unavailable",
  /** Prompt API itself missing (non-Chrome browser, old Chrome, flag off). */
  API_MISSING: "api-missing",
  /** Probe has not run yet / threw. */
  UNKNOWN: "unknown",
};

/**
 * Human explanation of the on-device situation, shown in the status panel
 * before the user even asks a question.
 */
export function describeAvailability(availability) {
  switch (availability) {
    case OnDeviceAvailability.AVAILABLE:
      return {
        ready: true,
        label: "On-device model ready",
        detail:
          "Gemini Nano is available in this Chrome, so answers can be generated privately on this device, even offline.",
      };
    case OnDeviceAvailability.DOWNLOADABLE:
      return {
        ready: false,
        label: "On-device model not downloaded yet",
        detail:
          "This Chrome can run Gemini Nano, but the model still needs to download. Until then, answers come from the cloud.",
      };
    case OnDeviceAvailability.DOWNLOADING:
      return {
        ready: false,
        label: "On-device model downloading",
        detail:
          "Gemini Nano is downloading in the background. Until it finishes, answers come from the cloud.",
      };
    case OnDeviceAvailability.UNAVAILABLE:
      return {
        ready: false,
        label: "On-device model unavailable on this device",
        detail:
          "This device or Chrome build cannot run Gemini Nano, so answers come from cloud Gemini.",
      };
    case OnDeviceAvailability.API_MISSING:
      return {
        ready: false,
        label: "On-device AI not supported in this browser",
        detail:
          "The Chrome Prompt API was not found. On-device inference needs desktop Chrome 139 or newer; answers here come from cloud Gemini.",
      };
    default:
      return {
        ready: false,
        label: "Checking on-device availability…",
        detail: "Probing this browser for an on-device model.",
      };
  }
}

/**
 * Build the verdict shown with an answer.
 *
 * @param {object} facts
 * @param {"on_device"|"in_cloud"|string|undefined} facts.inferenceSource
 *        The `inferenceSource` property Firebase AI Logic puts on hybrid
 *        responses (JS SDK v12.5.0+; v13 returns "on_device"/"in_cloud").
 *        This is ground truth for which path ran.
 * @param {string} facts.availability  Result of the on-device probe.
 * @param {string} facts.cloudModel    Cloud model name used as fallback.
 * @param {boolean} [facts.demoMode]   True when the demo/mock provider ran.
 * @returns {{path: "on-device"|"cloud", badge: string, reason: string}}
 */
export function explainInference({ inferenceSource, availability, cloudModel, demoMode = false }) {
  // SDK-version note: Firebase JS SDK 13.x returns inferenceSource as
  // "on_device" / "in_cloud"; the docs describe the same values as
  // ON_DEVICE / IN_CLOUD. Normalize so both spellings are honored — and
  // only an explicit on-device report is ever claimed as on-device.
  const source = String(inferenceSource ?? "").toUpperCase();
  if (source === "ON_DEVICE") {
    return {
      path: "on-device",
      badge: "Answered on-device · Gemini Nano",
      reason:
        "The on-device model in this Chrome answered locally. The passage never left this device, so this also works offline." +
        (demoMode ? " (Demo mode: simulated on-device response.)" : ""),
    };
  }

  // Anything that is not an explicit ON_DEVICE report is treated as cloud —
  // never claim on-device unless the SDK says so.
  let why;
  switch (availability) {
    case OnDeviceAvailability.DOWNLOADABLE:
      why = "the on-device model has not finished downloading in this Chrome yet";
      break;
    case OnDeviceAvailability.DOWNLOADING:
      why = "the on-device model is still downloading in the background";
      break;
    case OnDeviceAvailability.UNAVAILABLE:
      why = "this device cannot run the on-device model";
      break;
    case OnDeviceAvailability.API_MISSING:
      why = "this browser does not expose the Chrome Prompt API (desktop Chrome 139+ is required)";
      break;
    case OnDeviceAvailability.AVAILABLE:
      why = "the on-device model could not take this request, so Firebase AI Logic fell back to the cloud";
      break;
    default:
      why = "the on-device model was not available for this request";
  }
  return {
    path: "cloud",
    badge: `Answered in the cloud · ${cloudModel}`,
    reason:
      `Firebase AI Logic used cloud Gemini because ${why}.` +
      (demoMode ? " (Demo mode: simulated cloud response.)" : ""),
  };
}

/** The four things SightLine can do with a passage. */
export const ACTIONS = {
  summarize: {
    label: "Summarize",
    needsQuestion: false,
    instruction:
      "Summarize the following passage in plain, clear language. Keep every key fact, name, number and date. Use short paragraphs or a short list if the passage is dense. Do not add information that is not in the passage.",
  },
  keyPoints: {
    label: "Key points",
    needsQuestion: false,
    instruction:
      "Extract the key points of the following passage as a short numbered list, most important first. Keep names, numbers and dates exact. Do not add information that is not in the passage.",
  },
  simplify: {
    label: "Simplify",
    needsQuestion: false,
    instruction:
      "Rewrite the following passage in simpler, everyday language, as if explaining it to a smart friend with no background in the topic. Keep every fact, name, number and date accurate. Do not add information that is not in the passage.",
  },
  ask: {
    label: "Answer my question",
    needsQuestion: true,
    instruction:
      "Answer the question using only the passage below. If the passage does not contain the answer, say so plainly instead of guessing.",
  },
};

/** Compose the single-turn prompt sent to the hybrid model. */
export function buildPrompt(actionId, passage, question = "") {
  const action = ACTIONS[actionId];
  if (!action) throw new Error(`SightLine: unknown action "${actionId}".`);
  const cleanPassage = (passage ?? "").trim();
  if (!cleanPassage) throw new Error("SightLine: a passage is required.");
  if (action.needsQuestion) {
    const cleanQuestion = (question ?? "").trim();
    if (!cleanQuestion) throw new Error("SightLine: this action needs a question.");
    return `${action.instruction}\n\nQuestion: ${cleanQuestion}\n\nPassage:\n"""\n${cleanPassage}\n"""`;
  }
  return `${action.instruction}\n\nPassage:\n"""\n${cleanPassage}\n"""`;
}
