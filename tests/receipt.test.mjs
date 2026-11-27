import { test } from "node:test";
import assert from "node:assert/strict";
import { auditGrounding, buildReceipt, formatLatency } from "../src/receipt.js";

const PASSAGE = `The City Library will close its Main Street branch for renovations from Monday, December 7, through Friday, December 18, 2026. During the closure, the book drop will remain open, and all due dates for items checked out from the Main Street branch will be extended to Monday, December 21. The Elm Street branch, located at 418 Elm Street, will extend its hours during the closure, opening at 8 in the morning and closing at 9 in the evening, Monday through Saturday. Holds placed on Main Street items can be picked up at the Elm Street branch instead. The library's phone line, 555-0142, will be staffed during Elm Street hours for questions about accounts, holds, and due dates.`;

test("an answer drawn from the passage passes the grounding audit fully", () => {
  const answer =
    "The City Library will close its Main Street branch from Monday, December 7, through Friday, December 18, 2026. The Elm Street branch is located at 418 Elm Street. For questions, call 555-0142.";
  const audit = auditGrounding(answer, PASSAGE);
  assert.ok(audit.total >= 5, JSON.stringify(audit));
  assert.deepEqual(audit.unverified, [], JSON.stringify(audit));
  assert.equal(audit.verified, audit.total);
});

test("a planted date that is not in the passage is flagged by name", () => {
  const answer =
    "The Main Street branch will reopen on December 25, after the work ends on Friday, December 18, 2026.";
  const audit = auditGrounding(answer, PASSAGE);
  assert.ok(audit.total >= 2, JSON.stringify(audit));
  assert.ok(
    audit.unverified.some((u) => /December 25/.test(u)),
    JSON.stringify(audit)
  );
  assert.ok(
    !audit.unverified.some((u) => /December 18/.test(u)),
    JSON.stringify(audit)
  );
});

test("numbers and amounts are matched against the passage", () => {
  const passage = "The fee is $50 per month, and the deposit is 200 dollars.";
  const ok = auditGrounding("The fee is $50 per month.", passage);
  assert.deepEqual(ok.unverified, [], JSON.stringify(ok));
  const bad = auditGrounding("The fee is $75 per month.", passage);
  assert.ok(bad.unverified.some((u) => u.includes("75")), JSON.stringify(bad));
});

test("receipt summary names path, engine, latency, and the audit result", () => {
  const receipt = buildReceipt({
    answerText: "The Elm Street branch is located at 418 Elm Street.",
    passage: PASSAGE,
    pathPhrase: "in the cloud",
    engineLabel: "gemini-3.5-flash-lite",
    latencyMs: 2300,
  });
  assert.match(receipt.summary, /^Receipt: answered in the cloud by gemini-3\.5-flash-lite in 2\.3 seconds\./);
  assert.match(receipt.summary, /appear in your passage/);
  assert.equal(receipt.grounding.unverified.length, 0);
});

test("receipt summary warns plainly about unverified facts", () => {
  const receipt = buildReceipt({
    answerText: "The branch reopens on December 25.",
    passage: PASSAGE,
    pathPhrase: "on this device",
    engineLabel: "Gemini Nano",
    latencyMs: 840,
  });
  assert.match(receipt.summary, /840 milliseconds/);
  assert.match(receipt.summary, /could not be found in your passage: “December 25”/);
  assert.match(receipt.summary, /check it before relying on it/);
});

test("receipt handles an answer with no checkable facts", () => {
  const receipt = buildReceipt({
    answerText: "It is a short and simple story about kindness.",
    passage: PASSAGE,
    pathPhrase: "on this device",
    engineLabel: "the built-in reader",
    latencyMs: 12,
  });
  assert.match(receipt.summary, /No checkable facts/);
});

test("formatLatency is plain language", () => {
  assert.equal(formatLatency(0), "0 milliseconds");
  assert.equal(formatLatency(999), "999 milliseconds");
  assert.equal(formatLatency(1000), "1 second");
  assert.equal(formatLatency(2300), "2.3 seconds");
});
