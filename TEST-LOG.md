# TEST-LOG.md — What was actually run, and what it showed

Environment: Linux VM, Node v24.22.1, npm 10.9.4, Firebase JS SDK **13.4.0**,
Vite **8.4.0**, headless Chromium (Playwright cache, chromium-1248).
Date: 2026-11-27.

## 1. Unit tests — routing/reporting logic

Command: `npm test` (`node --test tests/*.test.mjs`)

Result: **9 tests, 9 pass, 0 fail.**

Coverage:
- Placeholder config is detected; `assertConfigured()` throws a loud,
  specific error naming the missing values.
- `inferenceSource` `"on_device"` **and** `"ON_DEVICE"` both report the
  on-device path (SDK 13.x returns lowercase; docs show uppercase —
  normalization verified).
- `"in_cloud"` reports the cloud path, names the fallback model, and gives
  the correct reason per availability state.
- A cloud answer while the probe says "available" is explained as a
  fallback, not misreported.
- Missing/unknown `inferenceSource` is **never** claimed as on-device.
- Demo mode is disclosed inside the verdict text.
- All six availability states produce a label + explanation.
- `buildPrompt` composes passage/question correctly and rejects empty
  passage, missing question, and unknown actions.
- All four actions (summarize / keyPoints / simplify / ask) are defined.

## 2. Production build

Command: `npm run build` (Vite 8.4.0)

Result: **success.** Output in `dist/`. Notable: Vite code-splits the two
providers into separate chunks (`mock-provider-*.js` ≈1 kB,
`hybrid-provider-*.js` ≈74 kB including the Firebase SDK), so Firebase is
only downloaded when live mode actually runs.

## 3. Headless-browser smoke test (demo mode, built app)

Commands: `npm run preview` + `node scripts/smoke.mjs`
(Playwright-core driving Chromium; console errors and page errors fail the run.)

Result: **SMOKE PASS — zero console errors.** Observed live output:

```
availability label: On-device model unavailable on this device
badge:  Answered in the cloud · gemini-3.5-flash-lite
reason: Firebase AI Logic used cloud Gemini because this device cannot run
        the on-device model. (Demo mode: simulated cloud response.)
simulated availability label: On-device model ready
simulated badge: Answered on-device · Gemini Nano
```

- Scenario 1 (no Prompt API model in headless Chromium): page loads, demo
  banner shows, availability probe resolves to "unavailable", sample
  passage loads, **Summarize** produces an answer containing the passage's
  facts, badge + reason report the cloud path with demo disclosure; the
  **Answer my question** flow ("Where can I pick up my holds?") returns the
  passage's Elm Street sentence.
- Scenario 2 (a fake `LanguageModel.availability() → "available"` injected
  before page load): status panel reports "On-device model ready" and the
  answer badge flips to **"Answered on-device · Gemini Nano"** — the full
  routing-report path is exercised both ways.

First smoke run caught a bad test expectation (the mock's keyword matcher
correctly picked a different sentence than the test assumed); the test
question was corrected, the app was not at fault. Recorded here for honesty.

## 4. SDK surface verification (static, against installed SDK 13.4.0)

Grepped `node_modules/@firebase/ai/dist/ai-public.d.ts` and confirmed the
exact APIs the code calls exist with the expected shapes:
`getAI`, `getGenerativeModel`, `GoogleAIBackend`, `InferenceMode`
(incl. `PREFER_ON_DEVICE`), `GenerativeModel.generateContent`,
`response.inferenceSource?: InferenceSource`, and
`InferenceSource = { ON_DEVICE: "on_device", IN_CLOUD: "in_cloud" }`
(the lowercase runtime values that motivated the router normalization).
`ReCaptchaEnterpriseProvider` confirmed in `@firebase/app-check`.

## 5. NOT verified here (requires the owner's Firebase project)

- A real end-to-end hybrid call (on-device Gemini Nano answer and a real
  cloud fallback answer) against a live Firebase project — needs the
  console steps in SETUP.md, then a desktop Chrome with Gemini Nano
  downloaded. The code path is the documented one and is statically
  verified (item 4); it has not been executed against a live project.
- App Check token exchange against the live project (same dependency).
- Firebase Hosting deployment (same dependency).

These three are exactly the "wiring step" in SETUP.md; nothing else in the
app depends on unverified behavior.
