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

## The live wiring is UNLANDED — no AI inference has ever run from this tree

**This is the single most important fact about this repository.**

- `src/firebase-config.js` ships only `REPLACE_WITH_…` placeholder
  values for every `firebaseConfig` field and for `appCheckSiteKey`.
  `isFirebaseConfigured()` is therefore false, and the app runs
  **permanently in demo mode** from this tree.
- In demo mode both "AI" tiers are simulated by
  `src/mock-provider.js` — a local extractive simulation. No model,
  on-device or cloud, is ever called. Only the built-in reader works
  for real.
- Every real-model event in this repo's record — the live banner,
  the cloud path's 403 (free-tier/billing), the reader fallback under
  live conditions, the hosted-copy checks in `TEST-LOG.md` §4b —
  happened in a **separate live-config "hosted copy" that is not in
  this repository**. Its verification artifacts
  (`scripts/verify-live-fallback.mjs`, the `sightline-hosting.zip`
  bundle record) are likewise **not in this tree**; `scripts/`
  contains only `smoke.mjs`. Those recorded results cannot be
  reproduced from this repo.
- The on-device Gemini Nano path has never run on any hardware from
  any copy: it was exercised only with an injected fake
  `LanguageModel` (see `scripts/smoke.mjs` and `DEMO-PLAN.md`).
  `TEST-LOG.md` §5 itself lists a real end-to-end hybrid call, an
  App Check token exchange, and a Hosting deployment as NOT verified.

Anyone cloning this repo gets a complete, genuinely implemented
application **minus its credentials**, running as a simulation of
the product plus one genuinely working component (the built-in
reader).

### What the owner must supply to land the live wiring (FOUNDER-GATED)

None of this can be supplied by a code change, and no real values
may be invented or committed by anyone else:

1. **The live Firebase web-app config** for a dedicated Firebase
   project with AI Logic enabled — the six `firebaseConfig` values
   pasted into `src/firebase-config.js` (procedure in `SETUP.md`).
   This is a credential act and stays the owner's.
2. **The reCAPTCHA Enterprise site key** for App Check
   (`appCheckSiteKey` in the same file).
3. **A Chrome Origin Trial token** for hosted on-device use — or the
   removal of the placeholder `Origin-Trial` header entry that
   `firebase.json` currently carries
   (`REPLACE_WITH_ORIGIN_TRIAL_TOKEN_OR_REMOVE_THIS_HEADER`).
4. **The hosted copy's verification artifacts**, so the recorded
   live results become reproducible from this repo:
   `scripts/verify-live-fallback.mjs` and the bundle/deployment
   record for the hosted copy.
5. **A first real end-to-end run from a landed tree** — a real
   hybrid call, an App Check token exchange, and a Hosting
   deployment — recorded in `TEST-LOG.md`, before any claim that
   live inference works may be made for this repository.

Until those land, every statement about SightLine's live AI
behaviour is a statement about code that is implemented and
demo-verified, not about a run that has happened.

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

- Unit: `npm test` (`node --test tests/*.test.mjs`) — **49 tests,
  49 pass**, run locally 2026-12-09 on the fix branch (baseline at
  head `81b111de`: 43/43). The +6 are the receipt regression tests
  above.
- Browser smoke: `scripts/smoke.mjs` exercises the **demo-mode**
  app only (three scenarios, incl. an injected fake Nano). It has
  never touched a real model.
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
