import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACTIONS,
  OnDeviceAvailability,
  buildPrompt,
  describeAvailability,
  explainInference,
} from "../src/router.js";
import {
  assertConfigured,
  isFirebaseConfigured,
} from "../src/firebase-config.js";

test("config placeholders are detected and assertConfigured fails loudly", () => {
  assert.equal(isFirebaseConfigured(), false);
  assert.throws(() => assertConfigured(), /Firebase is not configured/);
});

test("on-device response is reported as on-device (both SDK spellings)", () => {
  for (const inferenceSource of ["on_device", "ON_DEVICE"]) {
    const v = explainInference({
      inferenceSource,
      availability: OnDeviceAvailability.AVAILABLE,
      cloudModel: "gemini-3.5-flash-lite",
    });
    assert.equal(v.path, "on-device", inferenceSource);
    assert.match(v.badge, /on-device/i);
    assert.match(v.reason, /never left this device/i);
  }
});

test("cloud response names the model and explains the fallback reason", () => {
  const v = explainInference({
    inferenceSource: "in_cloud",
    availability: OnDeviceAvailability.API_MISSING,
    cloudModel: "gemini-3.5-flash-lite",
  });
  assert.equal(v.path, "cloud");
  assert.match(v.badge, /gemini-3\.5-flash-lite/);
  assert.match(v.reason, /Prompt API/);
});

test("cloud fallback while on-device is available is explained honestly", () => {
  const v = explainInference({
    inferenceSource: "in_cloud",
    availability: OnDeviceAvailability.AVAILABLE,
    cloudModel: "gemini-3.5-flash-lite",
  });
  assert.equal(v.path, "cloud");
  assert.match(v.reason, /fell back to the cloud/i);
});

test("unknown inferenceSource is never claimed as on-device", () => {
  const v = explainInference({
    inferenceSource: undefined,
    availability: OnDeviceAvailability.UNKNOWN,
    cloudModel: "gemini-3.5-flash-lite",
  });
  assert.equal(v.path, "cloud");
});

test("demo mode is disclosed in the verdict", () => {
  const v = explainInference({
    inferenceSource: "ON_DEVICE",
    availability: OnDeviceAvailability.AVAILABLE,
    cloudModel: "gemini-3.5-flash-lite",
    demoMode: true,
  });
  assert.match(v.reason, /Demo mode/);
});

test("every availability state has a label and detail", () => {
  for (const value of Object.values(OnDeviceAvailability)) {
    const info = describeAvailability(value);
    assert.ok(info.label.length > 0, value);
    assert.ok(info.detail.length > 0, value);
  }
  assert.equal(describeAvailability("available").ready, true);
  assert.equal(describeAvailability("api-missing").ready, false);
});

test("buildPrompt composes passage and question, and validates inputs", () => {
  const p = buildPrompt("summarize", "Hello world.");
  assert.match(p, /Hello world\./);
  const q = buildPrompt("ask", "The meeting is on Tuesday.", "When is the meeting?");
  assert.match(q, /When is the meeting\?/);
  assert.match(q, /Tuesday/);
  assert.throws(() => buildPrompt("summarize", "   "), /passage is required/);
  assert.throws(() => buildPrompt("ask", "Some text.", ""), /needs a question/);
  assert.throws(() => buildPrompt("nope", "text"), /unknown action/);
});

test("all four actions are defined with labels", () => {
  for (const id of ["summarize", "keyPoints", "simplify", "ask"]) {
    assert.ok(ACTIONS[id]?.label, id);
    assert.ok(ACTIONS[id]?.instruction.length > 20, id);
  }
  assert.equal(ACTIONS.ask.needsQuestion, true);
  assert.equal(ACTIONS.summarize.needsQuestion, false);
});
