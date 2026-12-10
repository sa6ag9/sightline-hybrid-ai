/**
 * receipt.js — the answer receipt with a deterministic grounding audit.
 *
 * After any answer, SightLine issues a receipt: which path answered, with
 * what engine, in how long — and a grounding audit that extracts the
 * CHECKABLE items from the answer (dates, times, numbers/amounts,
 * phone-like strings, capitalized multiword names) and verifies each one
 * actually appears in the passage the user pasted. Anything in the answer
 * that is NOT in the passage is named, so the user can check it before
 * relying on it.
 *
 * The audit is pure string work — no model, no network — so it runs
 * identically for all three routing paths. (For the built-in reader it
 * will normally pass trivially, because that engine only ever returns the
 * passage's own sentences. The receipt still reports it: the point is
 * that the check ran, not that it was hard to pass.)
 *
 * Dependency-free and unit-tested (tests/receipt.test.mjs).
 */

const MONTHS =
  "January|February|March|April|May|June|July|August|September|October|November|December";

// Extraction patterns, applied in order; spans consumed by an earlier
// pattern are masked out so a date's day number is not double-counted as
// a bare number, a phone's digits are not counted again, etc.
const PATTERNS = [
  // Phone-like: 555-0142, 415.555.0142, (415) 555-0142, 415 555 0142
  /\(?\b\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b|\b\d{3}[-.\s]\d{4}\b/g,
  // Dates: "Monday, December 7, 2026" / "December 7" / "Dec 7, 2026" /
  // numeric 12/07/2026, 2026-12-07
  new RegExp(
    `\\b(?:(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\\s+)?(?:${MONTHS}|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b`,
    "g"
  ),
  /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g,
  // Times: 9:30 PM, 9:30pm, 8 a.m., 8 PM
  /\b\d{1,2}:\d{2}\s*(?:a\.m\.|p\.m\.|am|pm)?\b/gi,
  /\b\d{1,2}\s*(?:a\.m\.|p\.m\.|am|pm)\b/gi,
  // Amounts: $1,250.00, $50
  /\$\s?\d[\d,]*(?:\.\d{2})?\b/g,
  // Capitalized multiword names: "Main Street", "Elm Street Branch"
  /\b(?:[A-Z][a-z]+|[A-Z]\.)(?:\s+(?:[A-Z][a-z]+|[A-Z]\.))+\b/g,
  // Bare numbers (last, after the richer patterns consumed theirs)
  /\b\d[\d,]*(?:\.\d+)?\b/g,
];

// Words that start sentences and would otherwise glue onto a following
// capitalized word to form a fake "name" ("The City Library…").
const NAME_STOP_STARTERS = new Set([
  "The", "A", "An", "This", "That", "It", "In", "On", "At", "If", "When",
  "While", "During", "After", "Before", "But", "And", "Or", "For", "With",
]);

function normalize(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/,/g, "")
    // "a.m." and "am" are the same time marker, written two ways.
    .replace(/\ba\.m\./g, "am")
    .replace(/\bp\.m\./g, "pm")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExpChar(ch) {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Build the whole-token matcher for a normalized fact: the fact's
 * characters in order, allowing optional whitespace between them
 * (so "9:30 pm" matches "9:30pm" and "$ 50" matches "$50"), guarded
 * on both sides by a non-letter/non-digit boundary. This is the
 * boundary rule the audit lives by: a fact verifies only when the
 * passage contains that exact fact as a complete token, never when
 * its characters merely appear inside a longer number, time, or
 * word ("$8" inside "$418", "8:30" inside "18:30", "555-0134"
 * inside "555-01345" must NOT verify).
 */
function tokenPattern(needle) {
  const body = [...needle]
    .map((ch) => (ch === " " ? "\\s*" : escapeRegExpChar(ch)))
    .join("\\s*");
  return new RegExp(`(?<![a-z0-9])${body}(?![a-z0-9])`);
}

/** Digits only — the canonical form for comparing phone-like strings. */
function digitsOnly(text) {
  return String(text ?? "").replace(/\D/g, "");
}

/**
 * Phone-like items also verify by full-token equality of their digit
 * sequence against the phone-like tokens in the passage, so the same
 * number written with different separators ("555-0142" vs "555 0142"
 * vs "(415) 555-0142") still matches — while a number that is only a
 * prefix of the passage's number ("555-0134" vs "555-01345") does not,
 * because the digit sequences are not equal.
 */
function appearsAsPhone(item, normalizedPassage) {
  const itemDigits = digitsOnly(item);
  if (itemDigits.length < 7) return false;
  // Only separator/punctuation characters besides the digits — i.e.
  // the item really is phone-like, not a date or an amount.
  if (!/^[\d\s().-]+$/.test(normalize(item))) return false;
  const phonePattern = /\(?\b\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b|\b\d{3}[-.\s]\d{4}\b/g;
  let match;
  while ((match = phonePattern.exec(normalizedPassage)) !== null) {
    if (digitsOnly(match[0]) === itemDigits) return true;
  }
  // The same number written with no separators at all ("5550142").
  const digitRuns = normalizedPassage.match(/\d+/g) ?? [];
  return digitRuns.some((run) => run === itemDigits);
}

/** Is `item` present in the (already normalized) passage? */
function appearsIn(item, normalizedPassage) {
  const needle = normalize(item);
  if (!needle) return true;
  // Whole-token match on the normalized text.
  if (tokenPattern(needle).test(normalizedPassage)) return true;
  // An amount also verifies against the same number written without
  // the currency sign ("$50" against "50 dollars") — still as a
  // whole token, never as a substring.
  if (needle.startsWith("$") && tokenPattern(needle.slice(1)).test(normalizedPassage)) {
    return true;
  }
  // Phone-like items: full digit-sequence equality.
  return appearsAsPhone(item, normalizedPassage);
}

/**
 * Extract checkable items from the answer and verify each against the
 * passage.
 * @returns {{total: number, verified: number, unverified: string[]}}
 */
export function auditGrounding(answerText, passage) {
  const text = String(answerText ?? "");
  const normalizedPassage = normalize(passage);
  const masked = text.split("");
  const items = [];

  for (const pattern of PATTERNS) {
    pattern.lastIndex = 0;
    const haystack = masked.join("");
    let match;
    while ((match = pattern.exec(haystack)) !== null) {
      let item = match[0].trim();
      // Trim a leading sentence-starter off capitalized names.
      const words = item.split(/\s+/);
      if (words.length > 2 && NAME_STOP_STARTERS.has(words[0])) {
        item = words.slice(1).join(" ");
      }
      if (item.length >= 2) items.push(item);
      for (let i = match.index; i < match.index + match[0].length; i++) {
        masked[i] = " ";
      }
    }
  }

  const unique = [...new Set(items.map((i) => i.replace(/\s+/g, " ")))];
  const unverified = unique.filter((item) => !appearsIn(item, normalizedPassage));
  return {
    total: unique.length,
    verified: unique.length - unverified.length,
    unverified,
  };
}

/** "2.3 seconds" / "840 milliseconds" — plain-language latency. */
export function formatLatency(latencyMs) {
  const ms = Math.max(0, Math.round(Number(latencyMs) || 0));
  if (ms < 1000) return `${ms} milliseconds`;
  const seconds = (ms / 1000).toFixed(1).replace(/\.0$/, "");
  return `${seconds} second${seconds === "1" ? "" : "s"}`;
}

/**
 * Build the full receipt for one answer.
 *
 * @param {object} facts
 * @param {string} facts.answerText   The answer as shown to the user.
 * @param {string} facts.passage      The passage the user pasted.
 * @param {string} facts.pathPhrase   e.g. "on this device" / "in the cloud".
 * @param {string} facts.engineLabel  e.g. "Gemini Nano", "the built-in
 *        reader", "gemini-3.5-flash-lite".
 * @param {number} facts.latencyMs
 * @returns {{path: string, engine: string, latencyMs: number,
 *           grounding: object, summary: string}}
 */
export function buildReceipt({ answerText, passage, pathPhrase, engineLabel, latencyMs }) {
  const grounding = auditGrounding(answerText, passage);
  const head = `Receipt: answered ${pathPhrase} by ${engineLabel} in ${formatLatency(latencyMs)}.`;
  let tail;
  if (grounding.total === 0) {
    tail = "No checkable facts (dates, numbers, or names) were found in this answer to verify against your passage.";
  } else if (grounding.unverified.length === 0) {
    tail = `${grounding.verified} of ${grounding.total} fact${grounding.total === 1 ? "" : "s"} in this answer (dates, numbers, names) appear${grounding.total === 1 ? "s" : ""} in your passage.`;
  } else {
    const list = grounding.unverified.map((u) => `“${u}”`).join(", ");
    tail =
      `${grounding.verified} of ${grounding.total} facts in this answer appear in your passage. ` +
      `${grounding.unverified.length} fact${grounding.unverified.length === 1 ? "" : "s"} could not be found in your passage: ${list} — check ${grounding.unverified.length === 1 ? "it" : "them"} before relying on ${grounding.unverified.length === 1 ? "it" : "them"}.`;
  }
  return {
    path: pathPhrase,
    engine: engineLabel,
    latencyMs,
    grounding,
    summary: `${head} ${tail}`,
  };
}
