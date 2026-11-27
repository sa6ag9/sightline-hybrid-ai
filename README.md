# SightLine — Hybrid Reading Assistant

**SightLine answers questions about text for blind and low-vision users — on-device when possible, in the cloud when not, and always honest about which one answered.**

Paste a passage — an article, a letter, a lease, meeting notes — and SightLine will summarize it, pull its key points, rewrite it in simpler language, or answer your question about it. It can also read the answer aloud.

Built for **#BuildHybridAI 2026** (Web / Chrome platform) with **Firebase AI Logic hybrid inference** and **Firebase App Check**.

## Why hybrid is the point, not a feature

For a reading assistant used by blind and low-vision people, the routing decision *is* the product:

- **Private by default.** The passages people most need help with — medical letters, benefits notices, contracts, personal mail — are exactly the ones they may not want sent to a server. On-device inference (Gemini Nano in Chrome) keeps the text on the machine.
- **It still works for everyone.** On-device models are not on every device. Firebase AI Logic's `PREFER_ON_DEVICE` mode falls back to cloud Gemini automatically, so the same app serves a user on a new Chromebook and a user on an old laptop.
- **Offline matters.** On-device answers work with no connection at all.
- **No silent substitution.** After every answer, SightLine reads the response's `inferenceSource` and tells the user, in plain language, **which path answered and why** ("Answered on-device · Gemini Nano" / "Answered in the cloud · gemini-3.5-flash-lite — because the on-device model has not finished downloading yet"). For an accessibility tool, quietly changing where someone's private text was processed would be a trust failure; SightLine makes the routing visible.

## How it works

```
User pastes passage + picks an action
        │
        ▼
src/router.js  buildPrompt() — composes a single-turn prompt
        │
        ▼
src/hybrid-provider.js
  getGenerativeModel(ai, { mode: InferenceMode.PREFER_ON_DEVICE,
                           inCloudParams: { model: "gemini-3.5-flash-lite" },
                           onDeviceParams: { createOptions: … } })
  model.generateContent(prompt)
        │
        ├──► Gemini Nano (Chrome Prompt API) — if available on-device
        └──► Cloud Gemini — automatic fallback otherwise
        │
        ▼
response.inferenceSource  ──►  src/router.js explainInference()
        │
        ▼
UI badge + plain-language reason + answer (aria-live, optional speech)
```

Key pieces:

| File | Role |
| --- | --- |
| `src/firebase-config.js` | **The only file to edit to go live.** All Firebase values in one place; placeholders fail loudly. |
| `src/hybrid-provider.js` | Real Firebase AI Logic provider: initializes the app, App Check, and the `PREFER_ON_DEVICE` hybrid model; returns answer + verdict + latency. |
| `src/app-check.js` | Firebase App Check via reCAPTCHA Enterprise (required by Firebase AI Logic). Debug tokens supported for local dev/submission. |
| `src/probe.js` | Chrome Prompt API (`LanguageModel.availability()`) probe, so the UI can explain routing *before* you ask. |
| `src/router.js` | Pure, dependency-free routing/reporting logic + prompt composition. Unit-tested in Node. |
| `src/mock-provider.js` | Demo mode: same routing logic with a small local extractive answerer, used automatically when Firebase isn't configured yet. Always labelled as simulated. |
| `src/main.js`, `index.html`, `src/styles.css` | Accessible UI: semantic landmarks, skip link, labelled controls, `aria-live` answer region, large-text toggle, high-contrast focus, "Read the answer aloud" via speech synthesis. |

### An SDK detail worth knowing

The Firebase docs describe `inferenceSource` values as `ON_DEVICE` / `IN_CLOUD`; the shipped Firebase JS SDK 13.x typings define them as `"on_device"` / `"in_cloud"`. SightLine's router normalizes case, and — by design — only ever claims "on-device" when the SDK explicitly reports it. (Verified against `node_modules/@firebase/ai/dist/ai-public.d.ts` in SDK 13.4.0.)

## Run it

```bash
npm install
npm run dev        # demo mode works immediately, no Firebase needed
```

Demo mode exercises the complete flow — including both routing badges — with a local simulated provider. To go live with real Firebase AI Logic inference, follow **SETUP.md** (≈5 minutes in the Firebase console), paste two sets of values into `src/firebase-config.js`, and reload.

```bash
npm test           # 9 unit tests for the routing logic (node --test)
npm run build      # production build to dist/
npm run preview    # serve the build; node scripts/smoke.mjs runs a headless-browser smoke test against it
```

On-device inference needs desktop Chrome 139+ with the Prompt API enabled (`chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`); for a hosted deployment, enroll in the Prompt API Chrome Origin Trial and add the token (see SETUP.md). Without it, the app still works — answers simply come from the cloud, and SightLine says so.

## License

Apache-2.0 — see `LICENSE`. (The hackathon requires a public repo with a detectable open-source license; Apache is the sponsor's preferred license.)
