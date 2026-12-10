/**
 * main.js — SightLine UI wiring.
 *
 * Every request runs the three-tier cascade in src/router.js:
 *   1. Gemini Nano (Chrome Prompt API, direct) — when the probe says ready
 *   2. Cloud Gemini via Firebase AI Logic      — unless private mode is on
 *   3. The built-in reader (src/local-reader.js) — always available,
 *      on-device, no AI model; the honest final fallback.
 *
 * Provider selection for the AI tiers is automatic:
 *  - Live config resolved by src/firebase-config.js (environment or the
 *    owner-supplied config.local.json) → live providers
 *    (src/nano-provider.js + src/hybrid-provider.js).
 *  - Placeholder values → Demo mode: src/mock-provider.js simulates both
 *    AI tiers with the same routing logic. The built-in reader is never
 *    simulated — it works for real in both modes.
 *
 * After each answer, src/receipt.js issues a receipt with a grounding
 * audit of the answer against the passage.
 */
import "./styles.css";
import {
  ACTIONS,
  MAX_PASSAGE_CHARS,
  clampPassage,
  describeAvailability,
  OnDeviceAvailability,
  runCascade,
} from "./router.js";
import { renderAnswerHtml, answerPlainText } from "./markdown.js";
import { answerLocally } from "./local-reader.js";
import { buildReceipt } from "./receipt.js";
import { probeOnDevice } from "./probe.js";
import { CLOUD_FALLBACK_MODEL, isFirebaseConfigured, loadFirebaseConfig } from "./firebase-config.js";

// App Check debug tokens on localhost (accepted in hackathon submissions).
// The Firebase SDK prints a debug token to the console; register it in the
// Firebase console under App Check → Apps → Manage debug tokens (SETUP.md).
if (location.hostname === "localhost" || location.hostname === "127.0.0.1") {
  self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
}

// Starts true; init() resolves the live config (environment /
// config.local.json) before any submit can happen, then sets this.
let DEMO = true;

const els = {
  banner: document.querySelector("#mode-banner"),
  availLabel: document.querySelector("#availability-label"),
  availDetail: document.querySelector("#availability-detail"),
  form: document.querySelector("#ask-form"),
  passage: document.querySelector("#passage"),
  passageNote: document.querySelector("#passage-note"),
  questionField: document.querySelector("#question-field"),
  question: document.querySelector("#question"),
  actionGroup: document.querySelector("#action-group"),
  submit: document.querySelector("#submit-btn"),
  sample: document.querySelector("#sample-btn"),
  privateMode: document.querySelector("#private-mode"),
  error: document.querySelector("#form-error"),
  panel: document.querySelector("#answer-panel"),
  badge: document.querySelector("#answer-badge"),
  meta: document.querySelector("#answer-meta"),
  reason: document.querySelector("#answer-reason"),
  answer: document.querySelector("#answer-text"),
  receipt: document.querySelector("#answer-receipt"),
  speak: document.querySelector("#speak-btn"),
  stopSpeak: document.querySelector("#stop-speak-btn"),
  largeText: document.querySelector("#large-text"),
};

const SAMPLE_PASSAGE = `The City Library will close its Main Street branch for renovations from Monday, December 7, through Friday, December 18, 2026. During the closure, the book drop will remain open, and all due dates for items checked out from the Main Street branch will be extended to Monday, December 21. The Elm Street branch, located at 418 Elm Street, will extend its hours during the closure, opening at 8 in the morning and closing at 9 in the evening, Monday through Saturday. Holds placed on Main Street items can be picked up at the Elm Street branch instead. The library's phone line, 555-0142, will be staffed during Elm Street hours for questions about accounts, holds, and due dates.`;

let availability = OnDeviceAvailability.UNKNOWN;
let selectedAction = "summarize";
let enginesPromise = null;
// Marker-free copy of the latest answer + its receipt, kept for
// read-aloud so the speech synthesizer never speaks raw markdown
// ("asterisk asterisk …").
let lastSpokenText = "";

const localEngine = async ({ actionId, passage, question }) => ({
  text: answerLocally(actionId, passage, question),
});

function loadEngines() {
  if (!enginesPromise) {
    enginesPromise = (async () => {
      if (DEMO) {
        const mock = await import("./mock-provider.js");
        return { nano: mock.answer, cloud: mock.answer, local: localEngine };
      }
      const [nano, hybrid] = await Promise.all([
        import("./nano-provider.js"),
        import("./hybrid-provider.js"),
      ]);
      return { nano: nano.answerNano, cloud: hybrid.answerCloud, local: localEngine };
    })();
    // A failed provider load must not become an unhandled rejection if it
    // happens before the first submit; onSubmit re-awaits and handles it.
    enginesPromise.catch(() => {});
  }
  return enginesPromise;
}

function renderActions() {
  els.actionGroup.replaceChildren(
    ...Object.entries(ACTIONS).map(([id, action]) => {
      const label = document.createElement("label");
      label.className = "action-option";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "action";
      input.value = id;
      input.checked = id === selectedAction;
      input.addEventListener("change", () => {
        selectedAction = id;
        els.questionField.hidden = !ACTIONS[id].needsQuestion;
        if (ACTIONS[id].needsQuestion) els.question.focus();
      });
      label.append(input, document.createTextNode(" " + action.label));
      return label;
    })
  );
}

async function refreshAvailability() {
  try {
    availability = await probeOnDevice();
  } catch {
    availability = OnDeviceAvailability.UNKNOWN;
  }
  const info = describeAvailability(availability);
  els.availLabel.textContent = info.label;
  els.availDetail.textContent = info.detail;
}

function showError(message) {
  els.error.textContent = message;
  els.error.hidden = !message;
}

function showPassageNote(message) {
  els.passageNote.textContent = message;
  els.passageNote.hidden = !message;
}

async function onSubmit(event) {
  event.preventDefault();
  showError("");
  showPassageNote("");

  const rawPassage = els.passage.value;
  if (!rawPassage.trim()) {
    showError("Paste a passage first — SightLine needs something to read.");
    els.passage.focus();
    return;
  }
  const { text: passage, truncated } = clampPassage(rawPassage.trim());
  if (truncated) {
    showPassageNote(
      `That passage is longer than ${MAX_PASSAGE_CHARS.toLocaleString()} characters, so SightLine read only the first ${MAX_PASSAGE_CHARS.toLocaleString()}. Paste the rest as a second passage to cover it all.`
    );
  }
  const question = els.question.value.trim();
  if (ACTIONS[selectedAction].needsQuestion && !question) {
    showError("Type your question about the passage, then ask again.");
    els.question.focus();
    return;
  }

  els.submit.disabled = true;
  els.submit.textContent = "Reading…";
  try {
    const engines = await loadEngines();
    const { text, verdict, latencyMs } = await runCascade(
      { actionId: selectedAction, passage, question },
      {
        availability,
        privateMode: els.privateMode.checked,
        cloudModel: CLOUD_FALLBACK_MODEL,
        demoMode: DEMO,
        engines,
      }
    );
    const receipt = buildReceipt({
      answerText: text,
      passage,
      pathPhrase: verdict.pathPhrase,
      engineLabel: verdict.engineLabel,
      latencyMs,
    });
    els.badge.textContent = verdict.badge;
    els.badge.dataset.path = verdict.path;
    els.reason.textContent = verdict.reason;
    els.meta.textContent = ` · answered in ${latencyMs} ms`;
    els.answer.innerHTML = renderAnswerHtml(text);
    els.receipt.textContent = receipt.summary;
    lastSpokenText = `${answerPlainText(text)} ${receipt.summary}`;
    els.panel.hidden = false;
    els.panel.scrollIntoView({ block: "nearest" });
    els.speak.focus();
  } catch (err) {
    console.error(err);
    showError(
      "SightLine could not answer just now. Check your connection and try again — if you turn on private mode, the built-in reader can still answer from the passage on this device." +
        (DEMO ? "" : ` (Details: ${err?.message ?? err})`)
    );
  } finally {
    els.submit.disabled = false;
    els.submit.textContent = "Ask SightLine";
  }
}

function speakAnswer() {
  const text = lastSpokenText || els.answer.textContent.trim();
  if (!text || !("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.onend = utterance.onerror = () => {
    els.stopSpeak.disabled = true;
  };
  els.stopSpeak.disabled = false;
  speechSynthesis.speak(utterance);
}

async function init() {
  // Load the live config first: environment variables and/or the
  // owner-supplied config.local.json. No complete config → demo mode.
  await loadFirebaseConfig().catch(() => {});
  DEMO = !isFirebaseConfigured();
  els.banner.textContent = DEMO
    ? "Demo mode: no live Firebase config was supplied (environment or config.local.json), so the AI answers are simulated locally with the same routing logic. The built-in reader works for real in demo mode. See SETUP.md to go live."
    : "Live mode: Firebase AI Logic hybrid inference is configured.";
  els.banner.dataset.mode = DEMO ? "demo" : "live";
  renderActions();
  refreshAvailability().catch(() => {});
  els.form.addEventListener("submit", onSubmit);
  els.sample.addEventListener("click", () => {
    els.passage.value = SAMPLE_PASSAGE;
    els.passage.focus();
  });
  els.speak.addEventListener("click", speakAnswer);
  els.stopSpeak.addEventListener("click", () => {
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    els.stopSpeak.disabled = true;
  });
  els.largeText.addEventListener("change", () => {
    document.documentElement.classList.toggle("large-text", els.largeText.checked);
  });
}

init();
