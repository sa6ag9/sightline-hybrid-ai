/**
 * main.js — SightLine UI wiring.
 *
 * Provider selection is automatic:
 *  - Real Firebase values in src/firebase-config.js  → Firebase AI Logic
 *    hybrid provider (src/hybrid-provider.js).
 *  - Placeholder values                              → Demo mode with the
 *    mock provider (src/mock-provider.js), clearly labelled in the UI.
 */
import "./styles.css";
import { ACTIONS, describeAvailability, OnDeviceAvailability } from "./router.js";
import { probeOnDevice } from "./probe.js";
import { isFirebaseConfigured } from "./firebase-config.js";

// App Check debug tokens on localhost (accepted in hackathon submissions).
// The Firebase SDK prints a debug token to the console; register it in the
// Firebase console under App Check → Apps → Manage debug tokens (SETUP.md).
if (location.hostname === "localhost" || location.hostname === "127.0.0.1") {
  self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
}

const DEMO = !isFirebaseConfigured();

const els = {
  banner: document.querySelector("#mode-banner"),
  availLabel: document.querySelector("#availability-label"),
  availDetail: document.querySelector("#availability-detail"),
  form: document.querySelector("#ask-form"),
  passage: document.querySelector("#passage"),
  questionField: document.querySelector("#question-field"),
  question: document.querySelector("#question"),
  actionGroup: document.querySelector("#action-group"),
  submit: document.querySelector("#submit-btn"),
  sample: document.querySelector("#sample-btn"),
  error: document.querySelector("#form-error"),
  panel: document.querySelector("#answer-panel"),
  badge: document.querySelector("#answer-badge"),
  meta: document.querySelector("#answer-meta"),
  reason: document.querySelector("#answer-reason"),
  answer: document.querySelector("#answer-text"),
  speak: document.querySelector("#speak-btn"),
  stopSpeak: document.querySelector("#stop-speak-btn"),
  largeText: document.querySelector("#large-text"),
};

const SAMPLE_PASSAGE = `The City Library will close its Main Street branch for renovations from Monday, December 7, through Friday, December 18, 2026. During the closure, the book drop will remain open, and all due dates for items checked out from the Main Street branch will be extended to Monday, December 21. The Elm Street branch, located at 418 Elm Street, will extend its hours during the closure, opening at 8 in the morning and closing at 9 in the evening, Monday through Saturday. Holds placed on Main Street items can be picked up at the Elm Street branch instead. The library's phone line, 555-0142, will be staffed during Elm Street hours for questions about accounts, holds, and due dates.`;

let availability = OnDeviceAvailability.UNKNOWN;
let selectedAction = "summarize";
let providerPromise = null;

function loadProvider() {
  if (!providerPromise) {
    providerPromise = DEMO
      ? import("./mock-provider.js")
      : import("./hybrid-provider.js");
  }
  return providerPromise;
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
  availability = await probeOnDevice();
  const info = describeAvailability(availability);
  els.availLabel.textContent = info.label;
  els.availDetail.textContent = info.detail;
}

function showError(message) {
  els.error.textContent = message;
  els.error.hidden = !message;
}

async function onSubmit(event) {
  event.preventDefault();
  showError("");
  const passage = els.passage.value.trim();
  const question = els.question.value.trim();
  if (!passage) {
    showError("Paste a passage first — SightLine needs something to read.");
    els.passage.focus();
    return;
  }
  if (ACTIONS[selectedAction].needsQuestion && !question) {
    showError("Type your question about the passage.");
    els.question.focus();
    return;
  }

  els.submit.disabled = true;
  els.submit.textContent = "Reading…";
  try {
    const provider = await loadProvider();
    const { text, verdict, latencyMs } = await provider.answer({
      actionId: selectedAction,
      passage,
      question,
      availability,
    });
    els.badge.textContent = verdict.badge;
    els.badge.dataset.path = verdict.path;
    els.reason.textContent = verdict.reason;
    els.meta.textContent = ` · answered in ${latencyMs} ms`;
    els.answer.textContent = text;
    els.panel.hidden = false;
    els.panel.scrollIntoView({ block: "nearest" });
    els.speak.focus();
  } catch (err) {
    console.error(err);
    showError(
      `Something went wrong: ${err?.message ?? err}` +
        (DEMO ? "" : " Check the browser console and SETUP.md.")
    );
  } finally {
    els.submit.disabled = false;
    els.submit.textContent = "Ask SightLine";
  }
}

function speakAnswer() {
  const text = els.answer.textContent.trim();
  if (!text || !("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.onend = utterance.onerror = () => {
    els.stopSpeak.disabled = true;
  };
  els.stopSpeak.disabled = false;
  speechSynthesis.speak(utterance);
}

function init() {
  els.banner.textContent = DEMO
    ? "Demo mode: Firebase is not configured yet, so answers are simulated locally with the same routing logic. See SETUP.md to go live in about five minutes."
    : "Live mode: Firebase AI Logic hybrid inference is configured.";
  els.banner.dataset.mode = DEMO ? "demo" : "live";
  renderActions();
  refreshAvailability();
  els.form.addEventListener("submit", onSubmit);
  els.sample.addEventListener("click", () => {
    els.passage.value = SAMPLE_PASSAGE;
    els.passage.focus();
  });
  els.speak.addEventListener("click", speakAnswer);
  els.stopSpeak.addEventListener("click", () => {
    speechSynthesis.cancel();
    els.stopSpeak.disabled = true;
  });
  els.largeText.addEventListener("change", () => {
    document.documentElement.classList.toggle("large-text", els.largeText.checked);
  });
}

init();
