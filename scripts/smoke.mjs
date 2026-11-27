/**
 * smoke.mjs — headless-browser smoke test for SightLine (demo mode).
 * Run AFTER `npm run build` (serves dist/ via vite preview):
 *   node scripts/smoke.mjs
 * Uses playwright-core with the system Playwright Chromium cache.
 * Exits non-zero on any console error or failed assertion.
 */
import { chromium } from "playwright-core";

const BASE = process.env.SMOKE_URL ?? "http://127.0.0.1:4173/";
const EXECUTABLE =
  process.env.CHROME_PATH ??
  `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;

const failures = [];
const consoleErrors = [];

const browser = await chromium.launch({
  executablePath: EXECUTABLE,
  args: ["--no-sandbox"],
});
const page = await browser.newPage();
page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text());
});
page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));

await page.goto(BASE, { waitUntil: "networkidle" });

const title = await page.title();
if (!/SightLine/.test(title)) failures.push(`title: ${title}`);

const banner = await page.textContent("#mode-banner");
if (!/Demo mode/.test(banner)) failures.push(`banner: ${banner}`);

const avail = await page.textContent("#availability-label");
console.log("availability label:", avail);
if (!avail || avail.includes("Checking")) failures.push(`availability stuck: ${avail}`);

// Load sample, run a summarize in demo mode.
await page.click("#sample-btn");
const passageVal = await page.inputValue("#passage");
if (!/City Library/.test(passageVal)) failures.push("sample passage did not load");
await page.click("#submit-btn");
await page.waitForSelector("#answer-panel:not([hidden])", { timeout: 10000 });
const badge = await page.textContent("#answer-badge");
const reason = await page.textContent("#answer-reason");
const answer = await page.textContent("#answer-text");
const receipt = await page.textContent("#answer-receipt");
console.log("badge:", badge);
console.log("reason:", reason);
console.log("receipt:", receipt);
if (!/Answered in the cloud|Answered on this device/.test(badge)) failures.push(`badge: ${badge}`);
if (!/Demo mode/.test(reason)) failures.push(`reason lacks demo disclosure: ${reason}`);
if (!/December/.test(answer)) failures.push(`answer unexpected: ${answer}`);
if (!/^Receipt:/.test(receipt)) failures.push(`receipt missing: ${receipt}`);
if (!/appear in your passage/.test(receipt)) failures.push(`receipt audit unexpected: ${receipt}`);

// Ask a question flow.
await page.check('input[name="action"][value="ask"]');
await page.fill("#question", "Where can I pick up my holds?");
await page.click("#submit-btn");
await page.waitForFunction(
  () => document.querySelector("#answer-text").textContent.includes("Elm Street"),
  { timeout: 10000 }
).catch(() => failures.push("ask flow: expected answer mentioning Elm Street"));

// Scenario 2: simulate a Chrome where Gemini Nano IS available — the demo
// provider must then report the on-device path.
const page2 = await browser.newPage();
page2.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(`p2: ${msg.text()}`);
});
page2.on("pageerror", (err) => consoleErrors.push(`p2 pageerror: ${err.message}`));
await page2.addInitScript(() => {
  window.LanguageModel = { availability: async () => "available" };
});
await page2.goto(BASE, { waitUntil: "networkidle" });
const avail2 = await page2.textContent("#availability-label");
console.log("simulated availability label:", avail2);
if (!/ready/i.test(avail2)) failures.push(`simulated availability: ${avail2}`);
await page2.click("#sample-btn");
await page2.click("#submit-btn");
await page2.waitForSelector("#answer-panel:not([hidden])", { timeout: 10000 });
const badge2 = await page2.textContent("#answer-badge");
console.log("simulated badge:", badge2);
if (!/Gemini Nano/.test(badge2)) failures.push(`simulated badge: ${badge2}`);
await page2.close();

// Scenario 3: private mode in a browser without Gemini Nano — the cloud
// must not be used; the built-in reader answers from the passage itself.
const page3 = await browser.newPage();
page3.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(`p3: ${msg.text()}`);
});
page3.on("pageerror", (err) => consoleErrors.push(`p3 pageerror: ${err.message}`));
await page3.goto(BASE, { waitUntil: "networkidle" });
await page3.click("#sample-btn");
await page3.check("#private-mode");
await page3.click("#submit-btn");
await page3.waitForSelector("#answer-panel:not([hidden])", { timeout: 10000 });
const badge3 = await page3.textContent("#answer-badge");
const reason3 = await page3.textContent("#answer-reason");
const answer3 = await page3.textContent("#answer-text");
const receipt3 = await page3.textContent("#answer-receipt");
console.log("private badge:", badge3);
console.log("private reason:", reason3);
console.log("private receipt:", receipt3);
if (!/built-in reader \(no AI model\)/.test(badge3)) failures.push(`private badge: ${badge3}`);
if (!/Private mode is on/.test(reason3)) failures.push(`private reason: ${reason3}`);
if (!/Main Street/.test(answer3)) failures.push(`private answer unexpected: ${answer3}`);
if (!/built-in reader/.test(receipt3)) failures.push(`private receipt: ${receipt3}`);
await page3.close();

if (consoleErrors.length) failures.push(`console errors: ${consoleErrors.join(" | ")}`);

await browser.close();
if (failures.length) {
  console.error("SMOKE FAIL:\n" + failures.map((f) => " - " + f).join("\n"));
  process.exit(1);
}
console.log("SMOKE PASS: page loads, demo routing works, no console errors.");
