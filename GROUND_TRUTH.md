# GROUND_TRUTH — sightline-hybrid-ai

What this repository actually does, component by component, with claim
states. Written 2026-12-03 from the code on `main` (Lockdown Phase 1.1).
Claim states: **PROVEN** · **PARTIAL** · **SCAFFOLDED** · **ABSENT** ·
**CONTRADICTED**.

**What this is:** SightLine — a web app (Vite, Firebase JS SDK 13.4)
that answers questions about a pasted passage for blind and low-vision
users, through a three-tier inference cascade, and after every answer
shows a plain-language verdict naming **which path answered and why**,
plus a deterministic grounding audit of the answer against the passage.
It was built as a hackathon project (Firebase AI Logic / Gemini) under
Savage's personal account (sa6ag9). The code is complete and unit-tested;
**as committed it runs in demo mode only** — the Firebase config ships
as placeholders, so the live cloud tier has never run from this tree
(see "What is NOT true").

## Components

| Component | State |
|---|---|
| `src/router.js` — routing/reporting logic | **PROVEN.** Pure, dependency-free (no Firebase, no DOM, no network): turns the availability probe result + the SDK-reported `inferenceSource` into the user-facing verdict. Defines the six availability states with labels/explanations, the four actions (summarize / keyPoints / simplify / ask), and `buildPrompt` with input validation. The verdict never overrides the SDK's report: if Firebase says an answer came from on-device, the verdict honors that; a missing/unknown `inferenceSource` is never claimed as on-device. |
| `src/nano-provider.js` + `src/probe.js` — tier 1, on-device | **PROVEN as code; environment-dependent in life.** Gemini Nano called directly through the Chrome Prompt API (`LanguageModel.create`/`prompt`), no Firebase, no network. The probe maps `LanguageModel.availability()` to the router's states and never throws. Requires desktop Chrome 139+ with the Prompt API; on any other browser this tier reports itself missing and the cascade falls through — by design, and the UI says so. |
| `src/hybrid-provider.js` + `src/app-check.js` — tier 2, cloud | **PROVEN as code; NOT PROVEN live.** Cloud Gemini through Firebase AI Logic: App Check initialized first, model created lazily after user interaction with `InferenceMode.ONLY_IN_CLOUD` (the cascade owns routing; Nano is tried directly), model `gemini-3.5-flash-lite` per `firebase-config.js`, max 1,024 output tokens, temperature 0.3. Any failure (App Check, network, quota, billing) throws and the cascade falls back with an honest reason. **No live run is evidenced in this repo:** the committed config is placeholders (below), and `TEST-LOG.md`'s browser smoke ran in demo mode with a simulated cloud response. |
| `src/local-reader.js` — tier 3, built-in reader | **PROVEN.** A dependency-free, deterministic **extractive** engine: ranks the passage's own sentences by term-frequency overlap and returns the best verbatim. The code states plainly, and the UI honors, that it is **not an AI model** — it cannot rewrite or infer; every word it returns is a word the user pasted. It is the always-works final fallback (offline, private, no account, no billing). |
| `src/receipt.js` — grounding audit | **PROVEN.** After any answer, a receipt: which path answered, which engine, how long — plus a deterministic audit that extracts checkable items from the answer (dates, times, amounts, phone-like strings, capitalized multiword names, bare numbers, with span-masking so items aren't double-counted) and verifies each appears in the user's passage. Anything in the answer that is **not** in the passage is named for the user to check. Pure string work, identical across all three tiers. |
| `src/mock-provider.js` — demo mode | **PROVEN.** When Firebase is unconfigured, a local mock provider exercises the exact same routing logic and verdict path; demo mode is disclosed inside the verdict text (a test pins this). |
| `src/firebase-config.js` — configuration | **PROVEN as a guard; the values are PLACEHOLDERS.** All Firebase values are `REPLACE_WITH_…` strings in the committed tree. `assertConfigured()` throws a loud, specific error naming the missing values before any real Firebase call; `isFirebaseConfigured()`/`isAppCheckConfigured()` gate demo mode. Going live is a paste-real-values step (SETUP.md, ~5 minutes) against a dedicated project — deliberately not done in this repo. |
| `src/main.js`, `index.html`, `src/styles.css`, `src/markdown.js` | **PROVEN.** The app shell and UI: passage input, action buttons, status panel (availability label before the user asks), answer + verdict + receipt display; a small dependency-free Markdown renderer for answer text. |
| `tests/` — unit tests | **PROVEN — 43/43 pass** (re-run 2026-12-03 from this tree, `node --test tests/*.test.mjs`, Node 24): cascade, router, receipt, local-reader, markdown. `TEST-LOG.md` additionally records the author's 2026-11-27 runs: unit tests green at that date's smaller suite, a successful Vite production build (providers code-split; Firebase chunk loads only in live mode), and a headless-Chromium smoke pass with zero console errors — in demo mode. |
| `scripts/smoke.mjs`, `firebase.json`, `vite.config.js` | **PROVEN as tooling.** Playwright-core smoke driver (console/page errors fail the run); Firebase hosting config; Vite config. No deployment is evidenced in the repo. |

## How to verify

```sh
npm test                 # node --test tests/*.test.mjs — 43/43 pass, offline, no Firebase needed
npm run build            # Vite production build succeeds; providers are code-split
npm run preview          # + node scripts/smoke.mjs — demo-mode smoke (config is placeholders)
grep -n REPLACE_WITH src/firebase-config.js   # the committed config is placeholders: demo mode is the committed state
```

## What is NOT true

- **SightLine is not live.** The committed Firebase config is
  placeholders; there is no deployed instance, no real project, and no
  production key in this repo (by design — the file's own header says
  to use a dedicated project). Anyone claiming a running SightLine
  service is claiming something this tree does not contain.
- **The cloud tier has never answered from this code in any recorded
  run.** The one browser smoke on record (TEST-LOG.md, 2026-11-27)
  ran in demo mode; its "Answered in the cloud" badge was a simulated
  response from the mock provider. The hybrid-provider code is real
  and follows the official Firebase pattern, but a live Firebase AI
  Logic call is unproven until real config values exist.
- **The on-device tier is not available to most users yet.** It needs
  desktop Chrome 139+ with the Prompt API present and Gemini Nano
  downloaded; everywhere else the cascade honestly routes to cloud or
  the built-in reader and says why.
- **The built-in reader is not AI and does not "understand" the
  passage.** It returns the passage's own sentences, ranked. The
  product never claims otherwise — that honesty is a feature of the
  design, recorded here so no later description upgrades it.
- **The grounding audit checks presence, not truth.** It verifies that
  checkable items in an answer appear in the passage; it cannot verify
  claims that carry no checkable items, and a passed audit means
  "nothing ungrounded was found by these patterns," not "the answer
  is correct."
