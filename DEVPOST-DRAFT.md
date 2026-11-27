# Devpost Submission Draft — #BuildHybridAI 2026

**Platform:** Web/Chrome
**Entrant:** Nick Savage (solo), Savage AI Studios

---

## Project name

**SightLine**

## Tagline

A reading assistant for blind and low-vision users that answers on-device when it can, in the cloud when it must — and always tells you which one answered, and why.

## Inspiration

I'm a blind solo builder. Every day I hand text I can't see — letters, notices, articles, contracts — to software and trust what it tells me back. Two things about that trust bothered me enough to build this.

First, the passages that matter most are the private ones: medical letters, benefits decisions, legal documents. Sending them to a cloud server just to get a summary is a privacy trade nobody should have to make when the model to do it locally is sitting inside their browser.

Second, when an app does silently switch where your text gets processed, you never find out. For an accessibility tool, that silence is a trust failure. I built SightLine to prove a reading assistant can be private by default, work for everyone, and be honest about its own machinery — because for the people who rely on it, the routing *is* the product.

## What it does

SightLine is a web app (Chrome) that helps blind and low-vision users get the substance of written text quickly:

- **Paste any passage** — an article, a letter, an official notice, meeting notes.
- **Choose what you need:** a plain-language **summary**, the **key points**, a **simplified rewrite**, or an **answer to your own question** about the passage (with a plain "the passage doesn't say" instead of a guess).
- **Get the answer your way:** large-text option, a screen-reader-friendly live region, and one-click **"Read the answer aloud."**

And after every answer, SightLine shows a badge and a plain-language explanation: **"Answered on-device · Gemini Nano"** — or **"Answered in the cloud · gemini-3.5-flash-lite," with the reason** (model still downloading, device unsupported, browser without the Prompt API). A status panel reports the on-device model's availability before you even ask.

## How I built it

- **Firebase AI Logic (JS SDK 13.4)** in true hybrid configuration: `getGenerativeModel(ai, { mode: InferenceMode.PREFER_ON_DEVICE, inCloudParams: { model: "gemini-3.5-flash-lite" }, onDeviceParams: { createOptions: … } })` against the Gemini Developer API backend. On-device requests run on Gemini Nano through the Chrome Prompt API; fallback to cloud Gemini is automatic inside the SDK.
- **Firebase App Check** with the reCAPTCHA Enterprise provider, as Firebase AI Logic requires (debug tokens supported for local development and judging).
- **Routing transparency layer:** every response's `inferenceSource` is read and translated — together with a Chrome Prompt API availability probe (`LanguageModel.availability()`) — into the badge and reason the user sees. This logic lives in a dependency-free module and is covered by 9 Node unit tests.
- **Accessible front end** (vanilla JS + Vite): semantic landmarks, skip link, labelled controls, `aria-live` answer region, visible focus, large-text toggle, speech-synthesis read-aloud.
- **Demo mode:** with no Firebase config present, the app runs the identical flow against a local simulated provider — clearly labelled — so anyone can evaluate the complete experience with zero setup.
- Built solo during the submission period, using AI coding assistance, and verified with a headless-Chrome smoke test that exercises both the cloud-badge and on-device-badge paths with zero console errors.

## Challenges I ran into

The sharpest one: the Firebase documentation describes `inferenceSource` values as `ON_DEVICE` / `IN_CLOUD`, but the shipped SDK 13.x typings define them as `"on_device"` / `"in_cloud"`. Code written straight from the docs would have silently reported *every* answer as cloud — in an app whose entire promise is routing honesty. I caught it by reading the installed SDK's type definitions, normalized the values in the router, and pinned the behavior with tests for both spellings.

The second challenge was designing honesty into the UX: a badge alone ("cloud") isn't an explanation. SightLine pairs the SDK's ground-truth `inferenceSource` with a pre-flight availability probe so it can say *why* — downloading, unsupported device, missing API — in language a non-technical user understands.

## Accomplishments I'm proud of

- A complete, coherent product — not a proof of concept: four reading actions, availability status, routing explanation, read-aloud, and large-text support, in one polished flow.
- Routing that is **verified, not asserted**: unit tests for the reporting logic and a browser smoke test that drives both inference paths end to end.
- Privacy with proof: when SightLine says "answered on-device," that claim comes from the SDK's own per-response report, not from an assumption.
- Zero-setup evaluation: demo mode means a judge can run the whole product before touching a Firebase console.

## What I learned

Hybrid inference is a genuinely different design space from "call a model API." The interesting engineering is at the seams: knowing which path ran, explaining it, handling the model-download lifecycle, and designing so the fallback is a feature of the experience rather than an invisible degradation. I also learned — the hard way, via the `inferenceSource` spelling gap — that for fast-moving preview SDKs, the installed type definitions are the ground truth, and the docs are a map that can lag the territory.

## What's next for SightLine

- **More input routes:** open a document or web page by URL/file instead of paste-only, and OCR for photographed letters — the way paper mail actually arrives.
- **Streaming answers** via `generateContentStream` so long summaries start speaking sooner.
- **The same hybrid core on Android (Gemini Nano) and iOS (Apple Foundation Models)** through Firebase AI Logic — one routing-transparency model across all three platforms.
- **Saved passages with Firestore** and per-user preferences (voice, reading speed, default action), with on-device processing remaining the default for anything stored.

## Built with

- Firebase AI Logic (hybrid inference, Gemini Developer API backend)
- Gemini Nano (Chrome Prompt API, on-device)
- Gemini (cloud fallback, gemini-3.5-flash-lite)
- Firebase App Check (reCAPTCHA Enterprise)
- JavaScript (vanilla), Vite
- Web Speech API (speech synthesis)
- Node test runner, Playwright (verification)

## Try it / links

- **Live app:** *(Firebase Hosting URL — added at submission)*
- **Repository:** *(public GitHub URL — added at submission; Apache-2.0)*
- **Demo video:** *(YouTube URL, ≤3 min — added at submission)*

## Summary of what was built during the submission period

SightLine was created new during the #BuildHybridAI 2026 submission period: concept, hybrid-inference integration, routing-transparency layer, accessible UI, demo mode, tests, and documentation were all built in this period. No pre-existing app was adapted.
