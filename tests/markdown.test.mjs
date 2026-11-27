import { test } from "node:test";
import assert from "node:assert/strict";
import {
  escapeHtml,
  renderAnswerHtml,
  answerPlainText,
} from "../src/markdown.js";

test("bold markers become <strong> and no literal ** remains", () => {
  const html = renderAnswerHtml("The **Main Street** branch is closed.");
  assert.match(html, /<strong>Main Street<\/strong>/);
  assert.ok(!html.includes("**"), html);
});

test("'* ' bullet lines group into one list with bold inside items", () => {
  const md =
    "* **Closure Details:** The library closes December 7.\n" +
    "* **Book Returns:** The book drop stays open.";
  const html = renderAnswerHtml(md);
  assert.equal((html.match(/<ul>/g) || []).length, 1, html);
  assert.equal((html.match(/<li>/g) || []).length, 2, html);
  assert.match(html, /<li><strong>Closure Details:<\/strong>/);
  assert.ok(!html.includes("**"), html);
});

test("'- ' bullet lines also form a list", () => {
  const html = renderAnswerHtml("- First point\n- Second point");
  assert.match(html, /<ul><li>First point<\/li><li>Second point<\/li><\/ul>/);
});

test("model text is HTML-escaped before rendering (no injection)", () => {
  const html = renderAnswerHtml(
    'Safe <script>alert("x")</script> & **sound**'
  );
  assert.ok(!html.includes("<script>"), html);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&amp;/);
  assert.match(html, /<strong>sound<\/strong>/);
});

test("blank lines split paragraphs; plain lines become <p>", () => {
  const html = renderAnswerHtml("First paragraph.\n\nSecond paragraph.");
  assert.equal((html.match(/<p>/g) || []).length, 2, html);
});

test("a paragraph after a list is not swallowed into the list", () => {
  const html = renderAnswerHtml("* One\n* Two\nClosing line.");
  assert.match(html, /<\/ul>\s*<p>Closing line\.<\/p>/);
});

test("escapeHtml escapes all five HTML specials", () => {
  assert.equal(
    escapeHtml(`<a href="x">&'</a>`),
    "&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;"
  );
});

test("answerPlainText strips markers for read-aloud", () => {
  const spoken = answerPlainText(
    "* **Closure Details:** The library closes.\n- Book drop stays open."
  );
  assert.equal(
    spoken,
    "Closure Details: The library closes.\nBook drop stays open."
  );
  assert.ok(!spoken.includes("*"), spoken);
});
