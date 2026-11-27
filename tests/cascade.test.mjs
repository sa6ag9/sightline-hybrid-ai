import { test } from "node:test";
import assert from "node:assert/strict";
import {
  OnDeviceAvailability,
  buildPathVerdict,
  clampPassage,
  runCascade,
} from "../src/router.js";
import { answerLocally } from "../src/local-reader.js";

const PASSAGE =
  "The library will close for repairs in June. The library reading room stays open until May. Residents can return books at the Elm Street branch.";
const REQ = { actionId: "summarize", passage: PASSAGE, question: "" };
const MODEL = "gemini-3.5-flash-lite";

function spy(impl) {
  const f = async (...args) => {
    f.calls += 1;
    return impl(...args);
  };
  f.calls = 0;
  return f;
}

const localEngine = async ({ actionId, passage, question }) => ({
  text: answerLocally(actionId, passage, question),
});
const okNano = () => spy(async () => ({ text: "nano answer", inferenceSource: "on_device" }));
const okCloud = () =>
  spy(async () => ({ text: "cloud answer", inferenceSource: "in_cloud" }));
const failWith = (msg) =>
  spy(async () => {
    throw new Error(msg);
  });

test("nano available: nano answers first, cloud and local never run", async () => {
  const nano = okNano();
  const cloud = okCloud();
  const local = spy(localEngine);
  const res = await runCascade(REQ, {
    availability: OnDeviceAvailability.AVAILABLE,
    cloudModel: MODEL,
    engines: { nano, cloud, local },
  });
  assert.equal(res.verdict.path, "nano");
  assert.equal(res.verdict.badge, "Answered on this device · Gemini Nano");
  assert.equal(nano.calls, 1);
  assert.equal(cloud.calls, 0);
  assert.equal(local.calls, 0);
});

test("nano failure mid-answer falls through to the cloud", async () => {
  const cloud = okCloud();
  const res = await runCascade(REQ, {
    availability: OnDeviceAvailability.AVAILABLE,
    cloudModel: MODEL,
    engines: { nano: failWith("session died"), cloud, local: spy(localEngine) },
  });
  assert.equal(res.verdict.path, "cloud");
  assert.match(res.verdict.reason, /Gemini Nano could not answer/);
  assert.equal(res.failures.length, 1);
  assert.equal(res.failures[0].path, "nano");
});

test("nano unavailable: cloud first; a cloud 403 falls back to the built-in reader with an honest badge", async () => {
  const nano = okNano();
  const cloud = failWith("403 The Gemini API free tier is not available for this project.");
  const res = await runCascade(REQ, {
    availability: OnDeviceAvailability.UNAVAILABLE,
    cloudModel: MODEL,
    engines: { nano, cloud, local: localEngine },
  });
  assert.equal(nano.calls, 0, "nano must not be attempted when unavailable");
  assert.equal(res.verdict.path, "local");
  assert.equal(
    res.verdict.badge,
    "Answered on this device · built-in reader (no AI model)"
  );
  assert.match(res.verdict.reason, /cloud could not be reached/i);
  assert.match(res.verdict.reason, /no AI model/i);
  // The fallback answer is the passage's own sentences, verbatim.
  assert.ok(res.text.split("\n").every((l) => PASSAGE.includes(l.replace(/^\* /, ""))));
});

test("private mode never calls the cloud — even when nano is unavailable", async () => {
  const cloud = okCloud();
  const res = await runCascade(REQ, {
    availability: OnDeviceAvailability.UNAVAILABLE,
    privateMode: true,
    cloudModel: MODEL,
    engines: { nano: okNano(), cloud, local: localEngine },
  });
  assert.equal(cloud.calls, 0, "cloud engine must not be invoked in private mode");
  assert.equal(res.verdict.path, "local");
  assert.match(res.verdict.reason, /Private mode is on/);
  assert.match(res.verdict.reason, /stayed on this device/);
});

test("private mode with nano available uses nano and still never calls the cloud", async () => {
  const cloud = okCloud();
  const res = await runCascade(REQ, {
    availability: OnDeviceAvailability.AVAILABLE,
    privateMode: true,
    cloudModel: MODEL,
    engines: { nano: okNano(), cloud, local: spy(localEngine) },
  });
  assert.equal(res.verdict.path, "nano");
  assert.equal(cloud.calls, 0);
});

test("private mode with a failing nano uses the reader, not the cloud", async () => {
  const cloud = okCloud();
  const res = await runCascade(REQ, {
    availability: OnDeviceAvailability.AVAILABLE,
    privateMode: true,
    cloudModel: MODEL,
    engines: { nano: failWith("no session"), cloud, local: localEngine },
  });
  assert.equal(cloud.calls, 0);
  assert.equal(res.verdict.path, "local");
  assert.match(res.verdict.reason, /Gemini Nano could not answer/);
});

test("a cloud timeout falls back to the built-in reader", async () => {
  const hangingCloud = spy(() => new Promise(() => {}));
  const res = await runCascade(REQ, {
    availability: OnDeviceAvailability.UNAVAILABLE,
    cloudModel: MODEL,
    cloudTimeoutMs: 30,
    engines: { cloud: hangingCloud, local: localEngine },
  });
  assert.equal(res.verdict.path, "local");
  assert.equal(res.failures[0].path, "cloud");
  assert.match(res.failures[0].error.message, /timed out/);
});

test("if the cloud SDK reports on-device, the verdict honors that ground truth", async () => {
  const cloud = spy(async () => ({ text: "x", inferenceSource: "on_device" }));
  const res = await runCascade(REQ, {
    availability: OnDeviceAvailability.UNAVAILABLE,
    cloudModel: MODEL,
    engines: { cloud, local: localEngine },
  });
  assert.equal(res.verdict.path, "nano");
  assert.match(res.verdict.badge, /Gemini Nano/);
});

test("when every permitted path fails, the cascade throws a plain-language error", async () => {
  await assert.rejects(
    runCascade(REQ, {
      availability: OnDeviceAvailability.UNAVAILABLE,
      cloudModel: MODEL,
      engines: { cloud: failWith("403"), local: failWith("boom") },
    }),
    /could not answer just now/
  );
});

test("the local reader is never labelled an AI model in any verdict", () => {
  for (const facts of [
    { privateMode: false, failedPaths: ["cloud"] },
    { privateMode: true, failedPaths: [] },
    { privateMode: true, failedPaths: ["nano"] },
    { privateMode: false, failedPaths: [] },
  ]) {
    const v = buildPathVerdict({
      path: "local",
      availability: OnDeviceAvailability.UNAVAILABLE,
      cloudModel: MODEL,
      ...facts,
    });
    assert.match(v.badge, /built-in reader \(no AI model\)/);
    assert.ok(!/Gemini Nano/.test(v.badge), v.badge);
  }
});

test("clampPassage truncates past the limit and reports it", () => {
  const long = "x".repeat(25000);
  const { text, truncated } = clampPassage(long);
  assert.equal(truncated, true);
  assert.equal(text.length, 20000);
  assert.deepEqual(clampPassage("short"), { text: "short", truncated: false });
});
