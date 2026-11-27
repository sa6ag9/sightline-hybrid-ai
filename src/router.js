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

/* ------------------------------------------------------------------ */
/* Three-path cascade: Gemini Nano → cloud Gemini → built-in reader.   */
/* ------------------------------------------------------------------ */

/** Passages longer than this are truncated, and the UI says so. */
export const MAX_PASSAGE_CHARS = 20000;

/**
 * Clamp a passage to MAX_PASSAGE_CHARS.
 * @returns {{text: string, truncated: boolean}}
 */
export function clampPassage(passage) {
  const text = String(passage ?? "");
  if (text.length <= MAX_PASSAGE_CHARS) return { text, truncated: false };
  return { text: text.slice(0, MAX_PASSAGE_CHARS), truncated: true };
}

/** Normalize an inferenceSource value to "ON_DEVICE" | "IN_CLOUD" | "". */
export function normalizeInferenceSource(inferenceSource) {
  const source = String(inferenceSource ?? "").toUpperCase();
  if (source === "ON_DEVICE" || source === "IN_CLOUD") return source;
  return "";
}

/** The three paths an answer can come from. */
export const AnswerPath = {
  NANO: "nano",
  CLOUD: "cloud",
  LOCAL: "local",
};

/**
 * Build the badge + reason for a cascade outcome. Every word is chosen to
 * be TRUE of what actually happened: the local reader is never called an
 * AI model, and a fallback never pretends the first choice worked.
 *
 * @param {object} facts
 * @param {"nano"|"cloud"|"local"} facts.path  Path that actually answered.
 * @param {string} facts.availability          Prompt API probe result.
 * @param {string} facts.cloudModel
 * @param {boolean} [facts.privateMode]
 * @param {string[]} [facts.failedPaths]       Paths tried and failed first.
 * @param {boolean} [facts.demoMode]
 */
export function buildPathVerdict({
  path,
  availability,
  cloudModel,
  privateMode = false,
  failedPaths = [],
  demoMode = false,
}) {
  const demoNote = demoMode ? " (Demo mode: simulated AI response.)" : "";
  if (path === AnswerPath.NANO) {
    return {
      path,
      badge: "Answered on this device · Gemini Nano",
      reason:
        "The on-device model in this Chrome answered locally. The passage never left this device, so this also works offline." +
        demoNote,
      pathPhrase: "on this device",
      engineLabel: "Gemini Nano",
    };
  }
  if (path === AnswerPath.CLOUD) {
    let why;
    if (failedPaths.includes(AnswerPath.NANO)) {
      why = "Gemini Nano could not answer on this device, so Firebase AI Logic used cloud Gemini instead";
    } else {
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
        default:
          why = "the on-device model was not available for this request";
      }
      why = `Firebase AI Logic used cloud Gemini because ${why}`;
    }
    return {
      path,
      badge: `Answered in the cloud · ${cloudModel}`,
      reason: `${why}.` + demoNote,
      pathPhrase: "in the cloud",
      engineLabel: cloudModel,
    };
  }
  // Local reader — on-device, but NOT an AI model, and never labelled one.
  let why;
  if (privateMode) {
    why = failedPaths.includes(AnswerPath.NANO)
      ? "Private mode is on, so your text stayed on this device. Gemini Nano could not answer, so the built-in reader answered from the passage itself"
      : "Private mode is on, so your text stayed on this device, and the on-device AI model is not available here — the built-in reader answered from the passage itself";
  } else if (failedPaths.includes(AnswerPath.CLOUD)) {
    why =
      "The cloud could not be reached, so the built-in reader answered from the passage itself";
  } else {
    why = "The built-in reader answered from the passage itself";
  }
  return {
    path,
    badge: "Answered on this device · built-in reader (no AI model)",
    reason: `${why}. The built-in reader uses no AI model — it picks the passage's own most important sentences, word for word.`,
    pathPhrase: "on this device",
    engineLabel: "the built-in reader",
  };
}

function withTimeout(promise, ms, label) {
  if (!ms || ms <= 0) return promise;
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`SightLine: ${label} timed out after ${ms} ms.`)),
      ms
    );
  });
  // If the engine promise loses the race and rejects later, swallow that
  // rejection here so it can never surface as an unhandled rejection.
  promise.catch(() => {});
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Run the three-tier routing cascade.
 *
 * Policy (PREFER_ON_DEVICE spirit, privacy enforced):
 *  - Private mode: Nano (if available) → built-in reader. The cloud
 *    engine is NEVER invoked.
 *  - Nano available: Nano → cloud → built-in reader.
 *  - Nano unavailable: cloud → built-in reader.
 * Every engine failure is caught; the cascade only throws when every
 * permitted path has failed, with a plain-language message.
 *
 * @param {object} request  {actionId, passage, question}
 * @param {object} options
 * @param {string} options.availability
 * @param {boolean} [options.privateMode]
 * @param {string} options.cloudModel
 * @param {boolean} [options.demoMode]
 * @param {{nano?: Function, cloud?: Function, local: Function}} options.engines
 *        Each engine: async (request) => {text, inferenceSource?}.
 * @param {number} [options.nanoTimeoutMs]
 * @param {number} [options.cloudTimeoutMs]
 * @returns {Promise<{text: string, verdict: object, latencyMs: number,
 *           failures: Array<{path: string, error: Error}>}>}
 */
export async function runCascade(request, options) {
  const {
    availability,
    privateMode = false,
    cloudModel,
    demoMode = false,
    engines,
    nanoTimeoutMs = 30000,
    cloudTimeoutMs = 20000,
  } = options;
  if (!engines?.local) throw new Error("SightLine: the cascade needs a local engine.");

  const nanoReady = availability === OnDeviceAvailability.AVAILABLE;
  const attempts = [];
  if (nanoReady && engines.nano) {
    attempts.push({ path: AnswerPath.NANO, engine: engines.nano, timeoutMs: nanoTimeoutMs });
  }
  if (!privateMode && engines.cloud) {
    attempts.push({ path: AnswerPath.CLOUD, engine: engines.cloud, timeoutMs: cloudTimeoutMs });
  }
  attempts.push({ path: AnswerPath.LOCAL, engine: engines.local, timeoutMs: 0 });

  const failures = [];
  for (const attempt of attempts) {
    const started = performance.now();
    try {
      const result = await withTimeout(
        Promise.resolve().then(() => attempt.engine(request)),
        attempt.timeoutMs,
        attempt.path
      );
      const latencyMs = Math.round(performance.now() - started);
      // Ground-truth override: if the "cloud" engine's SDK response says
      // the answer actually ran on-device, report that — never the plan.
      let path = attempt.path;
      if (
        attempt.path === AnswerPath.CLOUD &&
        normalizeInferenceSource(result?.inferenceSource) === "ON_DEVICE"
      ) {
        path = AnswerPath.NANO;
      }
      const verdict = buildPathVerdict({
        path,
        availability,
        cloudModel,
        privateMode,
        failedPaths: failures.map((f) => f.path),
        demoMode,
      });
      return { text: result.text, verdict, latencyMs, failures };
    } catch (error) {
      failures.push({ path: attempt.path, error });
    }
  }
  throw new Error(
    "SightLine could not answer just now — the on-device model, the cloud, and the built-in reader all failed. Check your connection and try again."
  );
}
