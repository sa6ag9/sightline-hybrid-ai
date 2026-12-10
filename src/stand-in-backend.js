/**
 * stand-in-backend.js — a LOCAL stand-in for the cloud model
 * backend, implementing the exact interface the hybrid tier is
 * wired against (see src/hybrid-core.js):
 *
 *   createModel() -> { generateContent(prompt) ->
 *     Promise<{ response: { text(): string,
 *                           inferenceSource: "in_cloud" } }> }
 *
 * It exists so the live wiring — config resolution, provider
 * construction, prompt composition, the cascade, the verdict, the
 * receipt — can be exercised END TO END from this tree, with no
 * Firebase project and no secrets. It is a verification instrument,
 * never a product path: the app itself never imports it; only
 * tests and scripts/verify-live-fallback.mjs do. Its answers are
 * deterministic extracts of the passage embedded in the prompt,
 * which is exactly what a verification stand-in should be: honest
 * about being one, and incapable of inventing facts.
 *
 * Options let a verification run rehearse the recorded live
 * behaviours: `failWith` makes generateContent throw (e.g. a 403 —
 * the cascade must fall back to the built-in reader, as it did in
 * the hosted-copy record), and `onCall` is a spy hook.
 */

function extractPassage(prompt) {
  const start = prompt.indexOf('"""');
  const end = prompt.lastIndexOf('"""');
  if (start === -1 || end <= start) return prompt;
  return prompt.slice(start + 3, end).trim();
}

function firstSentences(text, count) {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean)
    .slice(0, count)
    .join(" ");
}

export function createStandInModelFactory({ failWith = null, onCall = null } = {}) {
  return function createModel() {
    return {
      async generateContent(prompt) {
        if (onCall) onCall(prompt);
        if (failWith) throw failWith;
        const passage = extractPassage(String(prompt ?? ""));
        const text = firstSentences(passage, 2) || passage;
        return {
          response: {
            text: () => text,
            inferenceSource: "in_cloud",
          },
        };
      },
    };
  };
}
