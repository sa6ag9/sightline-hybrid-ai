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

## 4b. Upgrade round — three-path cascade, private mode, receipt (2026-11-27, later)

Added after the live deployment: **Strength 1** — the router became a
three-tier cascade (Gemini Nano direct via the Prompt API → cloud Gemini
via Firebase AI Logic `ONLY_IN_CLOUD` → the new built-in reader,
`src/local-reader.js`, a deterministic extractive engine that is never
labelled an AI model), plus a **private mode** that makes the cloud
unreachable by construction. **Strength 2** — the answer **receipt**
(`src/receipt.js`): path/engine/latency plus a deterministic grounding
audit of the answer's dates, times, numbers, phone numbers, and names
against the passage. Plus a hardening pass (passage clamp at 20,000
characters with a stated note, cloud timeout with fallback, every failure
path ending in an answer or a plain-language error).

### Unit tests

Command: `npm test` — **43 tests, 43 pass, 0 fail** (was 17).
New files: `tests/local-reader.test.mjs` (8), `tests/receipt.test.mjs`
(7), `tests/cascade.test.mjs` (11). Coverage includes: summarize/key-points
return passage sentences **verbatim**; Q&A with zero word overlap answers
"could not find the answer" instead of dressing up an unrelated sentence;
cascade order Nano → cloud → local; a simulated cloud **403** falling
back to the built-in reader with the correct badge and reason; a hanging
cloud timing out into the fallback; **private mode never invoking the
cloud engine** (call-count assertion, both with Nano available and
without); the SDK reporting `on_device` from the cloud tier being honored
as ground truth; the audit passing a fully-grounded answer, flagging a
planted "December 25" by name, and matching numbers/amounts both ways.

Hosted copy: 42/43 — the single failure is the pre-existing
placeholder-detection test, which fails by design there because the
hosted copy holds the real config (same as the previous round).

### Smoke test (demo mode, built app)

`npm run smoke` — **SMOKE PASS, zero console errors**, now three
scenarios. Observed:

```
badge:   Answered in the cloud · gemini-3.5-flash-lite
receipt: Receipt: answered in the cloud by gemini-3.5-flash-lite in 351
         milliseconds. 5 of 5 facts in this answer (dates, numbers,
         names) appear in your passage.
simulated badge: Answered on this device · Gemini Nano
private badge:   Answered on this device · built-in reader (no AI model)
private reason:  Private mode is on, so your text stayed on this device…
private receipt: Receipt: answered on this device by the built-in reader
         in 6 milliseconds. 4 of 4 facts … appear in your passage.
```

### Live hosted build, headless (scripts/verify-live-fallback.mjs, hosted copy)

The hosted build (real config) served locally and driven headlessly.
From this VM the cloud call cannot succeed (sandbox egress refuses
Chromium's tunnels to Google endpoints; the project also currently
returns the 403 free-tier/billing error) — which exercises exactly the
fallback the cascade exists for. **VERIFY PASS**:

```
banner:       Live mode: Firebase AI Logic hybrid inference is configured.
live badge:   Answered on this device · built-in reader (no AI model)
live reason:  The cloud could not be reached, so the built-in reader
              answered from the passage itself…
live receipt: Receipt: answered on this device by the built-in reader
              in 1 milliseconds. 4 of 4 facts … appear in your passage.
private badge/reason: same local path, reason leads with private mode.
```

No app console errors (the only console noise was the browser's
resource-load entries for the refused Google fetches — the failure the
app caught and fell back from). The updated deploy bundle was re-zipped
from the hosted copy: `sightline-hosting.zip`, **37,100 bytes**
(firebase.json + dist, 10 files). Deployment of this bundle is a
separate step, not performed in this round.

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

## 6. Wave 3 build — the live wiring, built and rehearsed from this tree (2026-12-09)

Appended during the Wave 3 remediation of findings #86/#87, under the
founder's build-to-the-claim ruling. Environment: Linux VM, Node
v24.22.1, Firebase JS SDK 13.4.0 / Vite 8.4.0 (installed tree from the
audit clone). This section is about THIS tree; earlier sections stand
as the record of their rounds.

- **Config loader built.** `src/firebase-config.js` now resolves the
  Firebase config + App Check key per field from build-time
  environment (`VITE_FIREBASE_*` / `FIREBASE_*`) or the owner-supplied
  `config.local.json`, with placeholders only as the fallback.
  Proven by unit tests (resolution priority, nested/flat file shapes,
  placeholder values rejected, loader activating live mode from a
  fetched file) and by the verify script's environment-route run
  (all 7 fields reported `environment`, config COMPLETE — dummy
  values, shell-only, nothing committed).
- **Hybrid wiring rehearsed end to end.** `npm run verify`
  (`scripts/verify-live-fallback.mjs`, new in this tree): config gate
  opens when every field is supplied; the cloud tier
  (`src/hybrid-core.js`) bound to the local stand-in backend
  (`src/stand-in-backend.js`) answers through the real cascade —
  badge "Answered in the cloud · gemini-3.5-flash-lite", receipt 6 of
  6 facts verified; a stand-in 403 falls back to the built-in reader;
  private mode never invokes the cloud. **VERIFY PASS.**
  The script's live step printed, in its own words: "LIVE cloud call:
  NOT RUN (needs --live and a complete owner-supplied config)".
- **Unit tests: 60 tests, 60 pass** (`npm test`) — 43 at the
  pre-remediation head, +6 receipt token-boundary regressions
  (PR #2), +11 hybrid-wiring tests (this build).
- **Bundle reproduced.** `npm run bundle` (`scripts/make-bundle.mjs`,
  new): production build + `dist/bundle-manifest.json`; two runs
  produced the identical bundle SHA-256 `dc8bdc8d8ae976a6159e461ceadbd61a4f930608a73050baab51c79f6a81a084`
  (7 files, 107,298 bytes). This replaces the hosted copy's
  `sightline-hosting.zip` record, which was never in this repo.
- **Browser smoke: NOT re-run in this round.** No usable headless
  Chromium exists on this VM (the Playwright-cache build the script
  defaults to is absent; the system Chromium refuses headless
  launch). Recorded as not run, not as passed.
- **Still NOT verified (owner's live values required):** a real cloud
  call from this tree (`npm run verify -- --live` with the config
  supplied), a real App Check token exchange, a Hosting deployment,
  and a real on-device Gemini Nano answer. The wiring for all four
  is built; the values are the owner's secret-supply act (SETUP.md).
