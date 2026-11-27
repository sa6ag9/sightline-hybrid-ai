/**
 * markdown.js — minimal, dependency-free renderer for model answers.
 *
 * Cloud Gemini answers arrive as light markdown ("* **Closure Details:** …"
 * bullets). Rendering them with textContent showed sighted users the raw
 * markers. This module renders exactly the subset the models emit:
 *
 *   - **bold**            → <strong>
 *   - lines starting with "* " or "- " → grouped into <ul><li>…</li></ul>
 *   - everything else     → <p> paragraphs (blank lines split blocks)
 *
 * Safety: the raw text is HTML-escaped BEFORE any transform runs, and the
 * transforms only ever insert <strong>, <ul>, <li>, <p> and <br> tags of
 * our own making — model text can never inject markup.
 *
 * answerPlainText() produces the marker-free version used for read-aloud,
 * so speechSynthesis never speaks "asterisk asterisk" to a blind user.
 */

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Input must already be HTML-escaped; asterisks survive escaping untouched.
function renderInline(escapedLine) {
  return escapedLine.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

export function renderAnswerHtml(text) {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let listItems = null;
  let paraLines = [];

  const flushList = () => {
    if (listItems) {
      blocks.push(
        `<ul>${listItems.map((item) => `<li>${item}</li>`).join("")}</ul>`
      );
      listItems = null;
    }
  };
  const flushPara = () => {
    if (paraLines.length) {
      blocks.push(`<p>${paraLines.map(renderInline).join("<br />")}</p>`);
      paraLines = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const bullet = line.match(/^[*-]\s+(.*)$/);
    if (bullet) {
      flushPara();
      (listItems ??= []).push(renderInline(escapeHtml(bullet[1])));
    } else if (line === "") {
      flushList();
      flushPara();
    } else {
      flushList();
      paraLines.push(escapeHtml(line));
    }
  }
  flushList();
  flushPara();
  return blocks.join("\n");
}

export function answerPlainText(text) {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) =>
      line
        .replace(/^\s*[*-]\s+/, "") // bullet marker
        .replace(/\*\*/g, "") // bold markers
        .trim()
    )
    .join("\n")
    .trim();
}
