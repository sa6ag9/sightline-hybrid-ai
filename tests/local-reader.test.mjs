import { test } from "node:test";
import assert from "node:assert/strict";
import {
  answerLocally,
  rankSentences,
  splitLongSentence,
  splitSentences,
} from "../src/local-reader.js";

const PASSAGE =
  "The committee met on Tuesday to discuss the budget. The library will close for repairs in June. The library closure affects the main reading room and the children's section. Many residents use the library every day for books, computers, and classes. The mayor also spoke briefly about road taxes.";

test("summarize returns bullets whose sentences are verbatim from the passage", () => {
  const out = answerLocally("summarize", PASSAGE);
  const lines = out.split("\n");
  assert.ok(lines.length >= 2 && lines.length <= 3, out);
  for (const line of lines) {
    assert.ok(line.startsWith("* "), line);
    const sentence = line.slice(2);
    assert.ok(PASSAGE.includes(sentence), `not verbatim: ${sentence}`);
  }
  // The repeated topic (the library) must dominate the summary.
  assert.ok(out.includes("library will close"), out);
});

test("key points returns up to five verbatim bullets", () => {
  const out = answerLocally("keyPoints", PASSAGE);
  const lines = out.split("\n").filter(Boolean);
  assert.ok(lines.length >= 3 && lines.length <= 5, out);
  for (const line of lines) {
    assert.ok(line.startsWith("* "), line);
    assert.ok(PASSAGE.includes(line.slice(2)), line);
  }
});

test("ranking is deterministic and topic sentences rank first", () => {
  const a = rankSentences(PASSAGE);
  const b = rankSentences(PASSAGE);
  assert.deepEqual(
    a.map((r) => r.sentence),
    b.map((r) => r.sentence)
  );
  assert.match(a[0].sentence, /library/i);
});

test("simplify only ever returns the passage's own words", () => {
  const out = answerLocally("simplify", PASSAGE);
  const passageWords = new Set(PASSAGE.toLowerCase().match(/[a-z']+/g));
  for (const w of out.toLowerCase().match(/[a-z']+/g)) {
    assert.ok(passageWords.has(w), `invented word: ${w}`);
  }
});

test("splitLongSentence splits at clause boundaries without changing words", () => {
  const s =
    "The Elm Street branch will extend its hours during the closure, and it will open early in the morning, and it will stay open late in the evening for everyone.";
  const pieces = splitLongSentence(s);
  assert.ok(pieces.length >= 2, pieces.join(" | "));
  const rejoined = pieces.join(" ").toLowerCase().replace(/[.\s]+/g, " ");
  for (const w of ["elm", "street", "closure", "morning", "evening"]) {
    assert.ok(rejoined.includes(w), w);
  }
  // Short sentences are returned untouched.
  assert.deepEqual(splitLongSentence("Short one."), ["Short one."]);
});

test("ask returns the sentence matching the question's words", () => {
  const out = answerLocally("ask", PASSAGE, "When will the library close?");
  assert.match(out, /library will close for repairs in June/i);
});

test("ask with zero word overlap says plainly it could not find the answer", () => {
  const out = answerLocally(
    "ask",
    PASSAGE,
    "What is the chef's secret recipe for soup?"
  );
  assert.match(out, /could not find the answer/i);
  // And it must not dress up some unrelated sentence as the answer.
  assert.ok(!/library/i.test(out), out);
});

test("splitSentences handles the sample shapes", () => {
  assert.equal(splitSentences("One. Two? Three!").length, 3);
  assert.deepEqual(splitSentences("   "), []);
});
