# GROUND_TRUTH — sightline-hybrid-ai

What this repository actually is, proven from its own tree. Written
2026-12-09 during the Wave 3 remediation of findings #86 and #87.
Claims here are bound to this tree at head `81b111de` plus the fix
branch that adds this file; anything not listed as PROVEN is not
claimed.

## What the code is — PROVEN (code read + tests run)

SightLine is a single-page vanilla-JavaScript web app (Vite-built, no
framework): a hybrid-inference reading assistant for blind and
low-vision users. The user pastes a passage, picks an action
(Summarize / Key points / Simplify / Answer my question), and gets an
answer plus two honesty artifacts: a badge + plain-language reason
naming which inference path answered and why, and a receipt carrying
a deterministic grounding audit of the answer's checkable facts
against the passage.

The three-tier routing cascade in `src/router.js` (`runCascade`) is
real, implemented, and unit-tested:

1. Gemini Nano on-device via the Chrome Prompt API
   (`src/nano-provider.js`), only when the probe reports
   `LanguageModel.availability() === "available"`.
2. Cloud Gemini via Firebase AI Logic (`src/hybrid-provider.js`,
   `InferenceMode.ONLY_IN_CLOUD`, model `gemini-3.5-flash-lite`),
   behind Firebase App Check with reCAPTCHA Enterprise. Never
   attempted in private mode — that construction is spy-tested.
3. A built-in reader (`src/local-reader.js`): a deterministic,
   dependency-free extractive engine that returns only the passage's
   own sentences and is never labelled an AI model. **This is the
   only tier that has ever produced a real answer from this tree.**

## The live wiring — BUILT 2026-12-09 (Wave 3, build-to-the-claim)

Under the founder's 2026-12-09 ruling ("We don't just reject data
because it's incorrect. We build to it — there are no more freeze
rules"), finding #86 was closed by BUILDING the wiring, not by
documenting its absence. What is now true of this tree:

- **Config loading is real code.** `src/firebase-config.js` resolves
  the Firebase config and the App Check site key per field, in
  order: build-time environment (`VITE_FIREBASE_*`, with the
  unprefixed `FIREBASE_*` spellings accepted for Node tooling) →
  the owner-supplied `config.local.json` fetched at startup →
  built-in placeholders. Resolution is a pure, unit-tested function
  (`resolveFirebaseConfig`); the loader (`loadFirebaseConfig`) is
  what `src/main.js` awaits at startup, and what the verify script
  drives from Node. Both supply routes are gitignored
  (`.env.local`, `public/config.local.json`); templates are
  committed (`.env.example`, `config.local.example.json`). **No
  real values are in this repo, and none may be committed.**
- **The hybrid tier is exercised end to end from this tree.** The
  cloud tier's logic lives in dependency-free `src/hybrid-core.js`
  (`createCloudTier`), bound by `src/hybrid-provider.js` to the
  Firebase SDK (App Check first, `ONLY_IN_CLOUD` model, lazy init)
  and bound in tests and in the verify script to a local stand-in
  backend (`src/stand-in-backend.js`) implementing the exact model
  interface. Against the stand-in, from this tree, executed
  2026-12-09: the cloud tier answers through the real cascade with
  the cloud verdict and a clean receipt; a backend 403 falls back
  to the built-in reader (the behaviour the hosted copy recorded);
  private mode never invokes the cloud; an empty model answer is
  rejected; the model's reported `inferenceSource` passes through
  untouched.
- **The verification artifacts are in this tree.**
  `scripts/verify-live-fallback.mjs` (the script TEST-LOG §4b cited
  from the hosted copy; it did not exist here) resolves the config,
  reports per-field sources without printing values, runs the
  wiring + fallback + private-mode scenarios, and — only with
  `--live` AND a complete owner config — attempts one real cloud
  call, reporting NOT RUN in those words otherwise.
  `scripts/make-bundle.mjs` builds `dist/` and writes a
  content-addressed `bundle-manifest.json` (SHA-256 per file +
  bundle hash); run twice on this tree it reproduced the identical
  bundle hash (`dc8bdc8d…`, 7 files, 107,298 bytes), replacing the
  hosted copy's unverifiable `sightline-hosting.zip` record.
- **The placeholder Origin-Trial header is gone** from
  `firebase.json`; a real token goes in the (commented) `index.html`
  meta tag when the owner registers for the trial.

### The one remaining external input: the owner's live values

What building cannot supply is the owner's own Firebase project
values — a secret-supply act, not a code gap:

1. The six `firebaseConfig` values + the reCAPTCHA Enterprise site
   key, supplied via `.env.local` or `public/config.local.json`
   (SETUP.md). Until they land, the app runs in demo mode — now by
   *absence of input*, with the full live path built and proven
   behind the gate, not by absence of wiring.
2. With values supplied: `npm run verify -- --live` for the first
   real cloud call from this tree, a real App Check token exchange,
   a Hosting deployment (`npm run bundle`, then deploy), and a
   Chrome Origin Trial token for hosted on-device use — recorded
   in TEST-LOG.md when they happen.

**No real-model inference has run from this tree yet** — that
sentence stays true until step 2 happens, and nothing in this repo
claims otherwise. Every real-model event in the older record (the
live banner, the cloud 403, the reader fallback under live
conditions) came from a separate live-config "hosted copy" that is
not in this repository; what this tree now holds is the wiring that
makes those events reproducible in form, plus stand-in executions
of the fallback behaviour itself.

## The grounding receipt — fixed 2026-12-09 (finding #87)

`src/receipt.js` previously verified extracted facts by substring
inclusion, so a wrong fact could receive a clean receipt when its
characters appeared inside a longer passage fact: an answer's "$8"
verified against a passage's "$418", "8:30" against "18:30", and
"555-0134" against "555-01345" (all three proven by direct probes
of `auditGrounding` before the fix). Verification is now
whole-token: a fact verifies only when the passage contains that
exact fact as a complete token (non-alphanumeric boundaries on both
sides, whitespace-tolerant), an amount also matches the same number
written without the currency sign, and a phone-like item must equal
a passage phone token's full digit sequence. Regression tests for
all three probe cases and their prefix/superstring family are in
`tests/receipt.test.mjs`.

## Test state

- Unit: `npm test` (`node --test tests/*.test.mjs`) — **60 tests,
  60 pass**, run locally 2026-12-09 on the fix branches (baseline at
  head `81b111de`: 43/43; +6 receipt regression tests in PR #2, +11
  hybrid-wiring tests with this build).
- Verify script: `npm run verify` — **VERIFY PASS** (config
  resolution incl. the environment route, stand-in end-to-end,
  403 fallback, private-mode isolation), 2026-12-09.
- Bundle: `npm run bundle` — reproducible; identical bundle SHA-256
  across two runs (see above).
- Browser smoke: `scripts/smoke.mjs` exercises the **demo-mode**
  app only (three scenarios, incl. an injected fake Nano). It has
  never touched a real model. It was NOT re-run for this build: no
  usable headless Chromium exists on the build VM (the
  Playwright-cache build the script defaults to is absent, and the
  system Chromium refuses headless launch) — recorded as not run,
  not as passed.
- There is no CI configuration in this repo; tests run by hand or,
  during remediation, as a recorded local-CI step on the PR.

## Not claimed

- No live URL, no deployment from this tree, no users, no analytics,
  no backend.
- No measured accessibility audit exists; the accessibility surface
  (landmarks, skip link, `aria-live` answer region, read-aloud
  including the receipt, large-text mode) is present in code only.
- The receipt is a tripwire, not a guarantee: it only extracts
  dates, times, numbers/amounts, phone-like strings, and
  capitalized multiword names, and it now verifies those exactly —
  a wrong claim carrying no such token remains invisible to it.
