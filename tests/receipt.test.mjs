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

test("an amount that is only a prefix of the passage amount is NOT verified", () => {
  // Regression: substring matching verified "$8" against "$418".
  const audit = auditGrounding("The fee is $8.", "The fee is $418.");
  assert.equal(audit.verified, 0, JSON.stringify(audit));
  assert.deepEqual(audit.unverified, ["$8"], JSON.stringify(audit));
});

test("a time that is only the tail of the passage time is NOT verified", () => {
  // Regression: substring matching verified "8:30" against "18:30".
  const audit = auditGrounding(
    "The train leaves at 8:30.",
    "The train leaves at 18:30."
  );
  assert.equal(audit.verified, 0, JSON.stringify(audit));
  assert.deepEqual(audit.unverified, ["8:30"], JSON.stringify(audit));
});

test("a phone number that is only a prefix of the passage number is NOT verified", () => {
  // Regression: substring matching verified "555-0134" against "555-01345".
  const audit = auditGrounding(
    "Call 555-0134 for details.",
    "Call 555-01345 for details."
  );
  assert.equal(audit.verified, 0, JSON.stringify(audit));
  assert.deepEqual(audit.unverified, ["555-0134"], JSON.stringify(audit));
});

test("prefix and superstring family: near-miss facts are NOT verified", () => {
  const cases = [
    // [answer, passage] — every answer fact is a prefix, suffix, or
    // substring of a different fact in the passage.
    ["The fee is $80.", "The fee is $800."],
    ["The fee is $418.", "The fee is $41."],
    ["There were 42 people.", "There were 420 people."],
    ["There were 420 people.", "There were 42 people."],
    ["The meeting is at 9:30.", "The meeting is at 19:30."],
    ["The meeting is at 19:30.", "The meeting is at 9:30."],
    ["Call 555-0142.", "Call 555-01429."],
    ["The branch is at 418 Elm Street.", "The branch is at 4180 Oak Street."],
    ["It reopens on December 1.", "It reopens on December 17."],
    ["The total is 1,250 dollars.", "The total is 125 dollars."],
  ];
  for (const [answer, passage] of cases) {
    const audit = auditGrounding(answer, passage);
    assert.equal(
      audit.verified,
      0,
      `${answer} vs ${passage} -> ${JSON.stringify(audit)}`
    );
    assert.ok(audit.unverified.length >= 1, JSON.stringify(audit));
  }
});

test("a wrong number is flagged even when the name beside it verifies", () => {
  const audit = auditGrounding(
    "The branch is at 418 Elm Street.",
    "The branch is at 4180 Elm Street."
  );
  assert.deepEqual(audit.unverified, ["418"], JSON.stringify(audit));
  assert.equal(audit.verified, audit.total - 1, JSON.stringify(audit));
});

test("the same facts written differently still verify", () => {
  const cases = [
    // Exact facts, exact text.
    ["The fee is $418.", "The fee is $418."],
    ["The train leaves at 18:30.", "The train leaves at 18:30."],
    // Same phone number, different separators / grouping.
    ["Call 555-0142.", "Call 555 0142."],
    ["Call (415) 555-0142.", "Call 415.555.0142."],
    ["Call 5550142.", "Call 555-0142."],
    // Amount with and without the currency sign / thousands separators.
    ["The fee is $50.", "The fee is 50 dollars."],
    ["The total is $1,250.00.", "The total is $1250.00 today."],
    // Time marker spacing / punctuation variants.
    ["It opens at 9:30 pm.", "It opens at 9:30pm."],
    ["It opens at 8 p.m.", "It opens at 8 pm."],
    // A fact that is a whole token inside a longer passage fact string.
    ["It closes on December 7.", "It closes on Monday, December 7, 2026."],
  ];
  for (const [answer, passage] of cases) {
    const audit = auditGrounding(answer, passage);
    assert.deepEqual(
      audit.unverified,
      [],
      `${answer} vs ${passage} -> ${JSON.stringify(audit)}`
    );
  }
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
