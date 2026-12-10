# SightLine — Hybrid Reading Assistant

**SightLine answers questions about text for blind and low-vision users — on-device when possible, in the cloud when not, from the passage itself when neither works — and always honest about which one answered.**

Paste a passage — an article, a letter, a lease, meeting notes — and SightLine will summarize it, pull its key points, simplify it, or answer your question about it. It can also read the answer aloud. Every answer arrives with a **receipt**: which path answered, with what, in how long, and a grounding check of the answer's facts against your passage.

Built for **#BuildHybridAI 2026** (Web / Chrome platform) with **Firebase AI Logic**, the **Chrome Prompt API (Gemini Nano)**, and **Firebase App Check**.

> **Status of this tree — read this first.** The live wiring is **UNLANDED**: `src/firebase-config.js` ships only `REPLACE_WITH_…` placeholders, so this tree runs **permanently in demo mode**, where both "AI" tiers are the local extractive mock provider and only the built-in reader works for real. **No AI inference has ever run from this tree.** Every real-model event in this repo's record (the live banner, the cloud 403, the reader fallback under live conditions) came from a separate live-config "hosted copy" that is **not in this repository**, and its verification artifacts are not here either. What the owner must supply to land the live wiring is listed in **GROUND_TRUTH.md**; the full truth record for this repo lives there.

## Why hybrid is the point, not a feature

For a reading assistant used by blind and low-vision people, the routing decision *is* the product:

- **Private by default.** The passages people most need help with — medical letters, benefits notices, contracts, personal mail — are exactly the ones they may not want sent to a server. On-device inference (Gemini Nano in Chrome) keeps the text on the machine. **Private mode** goes further: with it on, SightLine *never* sends your text to the cloud — enforced in the router, and proven by a unit test.
- **It still works for everyone.** On-device models are not on every device, and clouds fail too — quota, billing, a dropped connection. So SightLine has a third path that cannot fail: a **built-in reader** that runs entirely in the browser and answers from the passage itself, picking its most important sentences word for word. It uses no AI model, and SightLine never calls it one.
- **Offline matters.** Two of the three paths work with no connection at all.
- **No silent substitution.** After every answer, SightLine tells the user, in plain language, **which path answered and why** ("Answered on this device · Gemini Nano" / "Answered in the cloud · gemini-3.5-flash-lite — because the on-device model has not finished downloading yet" / "Answered on this device · built-in reader (no AI model) — because the cloud could not be reached"). For an accessibility tool, quietly changing where someone's private text was processed would be a trust failure; SightLine makes the routing visible.
- **Answers come with a receipt.** A deterministic audit extracts the checkable facts from the answer — dates, times, numbers, phone numbers, names — and verifies each one appears in your passage **as a complete token** (an answer's "$8" does not verify against a passage's "$418"). Anything that does not is named, so you can check it before relying on it.

## How it works

```
User pastes passage + picks an action (+ optional private mode)
        │
        ▼
src/router.js  runCascade() — the three-tier routing policy
        │
        ├─► 1. src/nano-provider.js — Gemini Nano via the Chrome
        │      Prompt API, direct — only when the probe says "available"
        │
        ├─► 2. src/hybrid-provider.js — cloud Gemini via Firebase
        │      AI Logic (InferenceMode.ONLY_IN_CLOUD; the cascade owns
        │      the policy) — never attempted in private mode
        │
        └─► 3. src/local-reader.js — the built-in reader: deterministic,
               extractive, on-device, no AI model — always available
        │
        ▼
src/receipt.js — grounding audit of the answer against the passage
        │
        ▼
UI badge + plain-language reason + answer + receipt
(aria-live, optional speech — the receipt is spoken too)
```

Key pieces:

| File | Role |
| --- | --- |
| `src/firebase-config.js` | **The only file to edit to go live.** All Firebase values in one place; placeholders fail loudly. |
| `src/router.js` | Pure, dependency-free routing: prompt composition, the three-tier cascade (`runCascade`), and the badge/reason verdicts. Unit-tested in Node. |
| `src/nano-provider.js` | Tier 1: Gemini Nano called directly through the Chrome Prompt API. |
| `src/hybrid-provider.js` | Tier 2: Firebase AI Logic cloud provider — initializes the app, App Check, and an `ONLY_IN_CLOUD` model; returns the answer + the SDK's `inferenceSource`. |
| `src/local-reader.js` | Tier 3: the built-in reader — a deterministic extractive engine (term-frequency sentence ranking, clause splitting for "Simplify", word-overlap Q&A). No AI model; every word it returns is the passage's own. |
| `src/receipt.js` | The answer receipt: path, engine, latency, and the grounding audit (dates/times/numbers/names in the answer verified against the passage). |
| `src/app-check.js` | Firebase App Check via reCAPTCHA Enterprise (required by Firebase AI Logic). Debug tokens supported for local dev/submission. |
| `src/probe.js` | Chrome Prompt API (`LanguageModel.availability()`) probe, so the UI can explain routing *before* you ask. |
| `src/mock-provider.js` | Demo mode: simulates both AI tiers with the same cascade, used automatically when Firebase isn't configured yet. Always labelled as simulated. (The built-in reader is never simulated — it works for real in demo mode.) |
| `src/main.js`, `index.html`, `src/styles.css` | Accessible UI: semantic landmarks, skip link, labelled controls, `aria-live` answer region (badge, answer, and receipt), large-text toggle, private-mode toggle, high-contrast focus, "Read the answer aloud" via speech synthesis. |

### An SDK detail worth knowing

The Firebase docs describe `inferenceSource` values as `ON_DEVICE` / `IN_CLOUD`; the shipped Firebase JS SDK 13.x typings define them as `"on_device"` / `"in_cloud"`. SightLine's router normalizes case, and — by design — only ever claims "on-device" when the SDK explicitly reports it. (Verified against `node_modules/@firebase/ai/dist/ai-public.d.ts` in SDK 13.4.0.) If the cloud tier's response ever reports `on_device`, the cascade honors that ground truth over its own routing plan.

## Run it

```bash
npm install
npm run dev        # demo mode works immediately, no Firebase needed
```

Demo mode exercises the complete flow — including both routing badges — with a local simulated provider. **Demo mode is the only mode this tree has ever run in** (see the status note at the top and GROUND_TRUTH.md). To go live with real Firebase AI Logic inference, follow **SETUP.md** (≈5 minutes in the Firebase console), paste two sets of values into `src/firebase-config.js`, and reload.

```bash
npm test           # 49 unit tests: routing verdicts, the cascade (incl.
                   # private mode never calling the cloud), the built-in
                   # reader, and the receipt's grounding audit (node --test)
npm run build      # production build to dist/
npm run preview    # serve the build; node scripts/smoke.mjs runs a headless-browser smoke test against it
```

On-device inference needs desktop Chrome 139+ with the Prompt API enabled (`chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`); for a hosted deployment, enroll in the Prompt API Chrome Origin Trial and add the token (see SETUP.md). Without it, the app still works — answers simply come from the cloud, and SightLine says so.

## License

Apache-2.0 — see `LICENSE`. (The hackathon requires a public repo with a detectable open-source license; Apache is the sponsor's preferred license.)
