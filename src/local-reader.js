/**
 * local-reader.js — the built-in reader: a dependency-free, deterministic
 * EXTRACTIVE engine that runs entirely in the browser.
 *
 * It is NOT an AI model and SightLine never calls it one. It cannot rewrite,
 * infer, or know anything: it ranks the passage's own sentences by
 * term-frequency overlap with the passage's salient terms and hands the
 * best ones back, verbatim. That makes it the honest final fallback of the
 * routing cascade — it always works (offline, private, no account, no
 * billing), and every word it returns is a word the user pasted.
 *
 * Pure and dependency-free so it is unit-testable in Node
 * (tests/local-reader.test.mjs) and reusable by the router cascade.
 */

/** Words too common to carry meaning for ranking or question matching. */
const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "but", "if", "then", "than", "so", "as",
  "at", "by", "for", "from", "in", "into", "of", "off", "on", "onto", "out",
  "over", "per", "to", "up", "via", "with", "within", "without",
  "is", "are", "was", "were", "be", "been", "being", "am",
  "do", "does", "did", "done", "have", "has", "had", "having",
  "will", "would", "shall", "should", "can", "could", "may", "might", "must",
  "i", "you", "he", "she", "it", "we", "they", "me", "him", "her", "us", "them",
  "my", "your", "his", "its", "our", "their", "mine", "yours", "ours", "theirs",
  "this", "that", "these", "those", "there", "here",
  "what", "when", "where", "which", "who", "whom", "whose", "why", "how",
  "all", "any", "both", "each", "few", "more", "most", "other", "some", "such",
  "no", "not", "only", "own", "same", "too", "very", "just",
  "about", "above", "after", "again", "against", "below", "between", "during",
  "before", "under", "until", "while", "through", "because",
]);

/** Split text into sentences, preserving the original wording. */
export function splitSentences(text) {
  return String(text ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Lowercased content words (stopwords removed); numbers are kept. */
export function contentWords(text) {
  return (String(text ?? "").toLowerCase().match(/[a-z0-9][a-z0-9'-]*/g) ?? [])
    .map((w) => w.replace(/^'+|'+$/g, ""))
    .filter((w) => w.length > 0 && !STOPWORDS.has(w));
}

/** Term frequencies of content words across the whole text. */
function termFrequencies(words) {
  const freq = new Map();
  for (const w of words) freq.set(w, (freq.get(w) ?? 0) + 1);
  return freq;
}

/**
 * Rank a passage's sentences: score = sum of passage-wide term frequencies
 * of the sentence's content words, dampened by sentence length so a long
 * sentence does not win just by containing more words. Ties keep the
 * original order — fully deterministic.
 *
 * @returns {Array<{sentence: string, index: number, score: number}>}
 *          sorted best-first.
 */
export function rankSentences(passage) {
  const sentences = splitSentences(passage);
  const freq = termFrequencies(contentWords(passage));
  return sentences
    .map((sentence, index) => {
      const words = contentWords(sentence);
      const raw = words.reduce((sum, w) => sum + (freq.get(w) ?? 0), 0);
      const score = words.length ? raw / Math.sqrt(words.length) : 0;
      return { sentence, index, score };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index);
}

/** Top `count` ranked sentences, restored to their original order. */
function topSentencesInOrder(passage, count) {
  return rankSentences(passage)
    .slice(0, count)
    .sort((a, b) => a.index - b.index)
    .map((r) => r.sentence);
}

const CLAUSE_BOUNDARY =
  /\s*(?:,|;)\s+(?=(?:and|but|or|which|who|whom|while|because|so)\s)|(?<=\w)\s+—\s+(?=\w)/;

/**
 * Split one long sentence at clause boundaries. Deterministic splitting
 * only — words are never changed, added, or removed.
 */
export function splitLongSentence(sentence, maxWords = 22) {
  const words = sentence.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return [sentence];
  const pieces = sentence
    .split(CLAUSE_BOUNDARY)
    .map((p) => p.trim())
    .filter((p) => p.split(/\s+/).length >= 4);
  if (pieces.length < 2) return [sentence];
  return pieces.map((p, i) => {
    let out = p;
    if (i > 0) out = out.charAt(0).toUpperCase() + out.slice(1);
    if (!/[.!?]$/.test(out)) out += ".";
    return out;
  });
}

/**
 * Answer one request extractively.
 * @returns {string} answer text (markdown bullets where the renderer
 *          expects them), composed ONLY of sentences from the passage —
 *          plus, for a question with no matching words, a plain statement
 *          that the answer could not be found.
 */
export function answerLocally(actionId, passage, question = "") {
  const clean = String(passage ?? "").trim();
  if (!clean) throw new Error("SightLine: a passage is required.");
  switch (actionId) {
    case "summarize":
    case "keyPoints": {
      const count = actionId === "summarize" ? 3 : 5;
      const picked = topSentencesInOrder(clean, count);
      return picked.map((s) => `* ${s}`).join("\n");
    }
    case "simplify": {
      // Selection + clause splitting only. This is NOT a rewrite and is
      // never described as one: every word comes from the passage.
      const picked = topSentencesInOrder(clean, 3);
      return picked.flatMap((s) => splitLongSentence(s)).join(" ");
    }
    case "ask": {
      const qWords = [...new Set(contentWords(question))];
      if (!qWords.length) {
        return "The built-in reader could not find the answer in the passage. Try asking with words that appear in the passage itself.";
      }
      const freq = termFrequencies(contentWords(clean));
      const scored = splitSentences(clean)
        .map((sentence, index) => {
          const words = new Set(contentWords(sentence));
          const hits = qWords.filter((w) => words.has(w));
          const tiebreak = hits.reduce((sum, w) => sum + (freq.get(w) ?? 0), 0);
          return { sentence, index, overlap: hits.length, tiebreak };
        })
        .filter((r) => r.overlap > 0)
        .sort(
          (a, b) =>
            b.overlap - a.overlap || b.tiebreak - a.tiebreak || a.index - b.index
        );
      if (!scored.length) {
        return "The built-in reader could not find the answer in the passage. It can only match the words in your question to sentences in the passage, so try rewording the question using words from the passage.";
      }
      return scored
        .slice(0, 2)
        .sort((a, b) => a.index - b.index)
        .map((r) => r.sentence)
        .join(" ");
    }
    default:
      throw new Error(`SightLine: unknown action "${actionId}".`);
  }
}
