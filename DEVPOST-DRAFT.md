# Devpost Submission Draft — #BuildHybridAI 2026

**Platform:** Web/Chrome
**Entrant:** Nick Savage (solo), Savage AI Studios

---

## Project name

**SightLine**

## Tagline

A reading assistant for blind and low-vision users that answers on-device when it can, in the cloud when it must, and from the passage itself when neither can — and always tells you which one answered, why, and whether the answer's facts check out.

## Inspiration

I'm a blind solo builder. Every day I hand text I can't see — letters, notices, articles, contracts — to software and trust what it tells me back. Two things about that trust bothered me enough to build this.

First, the passages that matter most are the private ones: medical letters, benefits decisions, legal documents. Sending them to a cloud server just to get a summary is a privacy trade nobody should have to make when the model to do it locally is sitting inside their browser.

Second, when an app does silently switch where your text gets processed, you never find out. For an accessibility tool, that silence is a trust failure. I built SightLine to prove a reading assistant can be private by default, work for everyone, and be honest about its own machinery — because for the people who rely on it, the routing *is* the product.

## What it does

SightLine is a web app (Chrome) that helps blind and low-vision users get the substance of written text quickly:

- **Paste any passage** — an article, a letter, an official notice, meeting notes.
- **Choose what you need:** a plain-language **summary**, the **key points**, a **simplified version**, or an **answer to your own question** about the passage (with a plain "the passage doesn't say" instead of a guess).
- **Get the answer your way:** large-text option, a screen-reader-friendly live region, and one-click **"Read the answer aloud."**
- **Private mode:** one toggle — *"never send my text to the cloud"* — and SightLine answers only on your device. It is enforced in the routing code, not just promised in the UI, and a unit test proves the cloud is never called while it's on.
- **It answers even when everything else fails.** If there's no on-device model *and* the cloud can't be reached — offline, quota, an outage — a built-in reader answers from the passage itself, on the device, using no AI model: it picks the passage's own most important sentences, word for word.

And after every answer, SightLine shows a badge and a plain-language explanation: **"Answered on this device · Gemini Nano"** — **"Answered in the cloud · gemini-3.5-flash-lite," with the reason** (model still downloading, device unsupported, browser without the Prompt API) — or **"Answered on this device · built-in reader (no AI model),"** when the fallback path answered. A status panel reports the on-device model's availability before you even ask.

Every answer also carries a **receipt**: which path answered, with what, in how long — plus a **grounding audit** that checks the dates, numbers, and names in the answer against your passage and names any fact that isn't there, so you can check it before relying on it.

## How I built it

- **A three-tier routing cascade** (my own router, not a black box): **(1)** Gemini Nano called *directly* through the Chrome Prompt API when the availability probe says it's ready; **(2)** cloud Gemini through **Firebase AI Logic (JS SDK 13.4)** — `getGenerativeModel(ai, { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams: { model: "gemini-3.5-flash-lite" } })` against the Gemini Developer API backend, with the cascade owning the policy and the SDK's per-response `inferenceSource` honored as ground truth; **(3)** a **built-in reader** — a deterministic, dependency-free extractive engine (term-frequency sentence ranking, clause splitting, word-overlap Q&A) that runs entirely in the browser and cannot fail. Every tier failure falls through to the next with an honest reason; a cloud timeout is capped so the reader answers instead of a spinner.
- **Firebase App Check** with the reCAPTCHA Enterprise provider, as Firebase AI Logic requires (debug tokens supported for local development and judging). An App Check failure is just another cloud failure — the cascade falls back and says so.
- **Routing transparency layer:** the probe result, the cascade's actual path, and any SDK `inferenceSource` report are translated into the badge and plain-language reason the user sees.
- **The receipt engine:** a deterministic grounding audit (regex extraction of dates, times, amounts, phone numbers, and multiword names from the answer; normalized verification against the passage) that runs identically on all three paths — pure string work, no model involved in checking the models.
- **Accessible front end** (vanilla JS + Vite): semantic landmarks, skip link, labelled controls, `aria-live` answer region carrying badge, answer, and receipt, visible focus, large-text toggle, private-mode toggle, speech-synthesis read-aloud that includes the receipt.
- **43 Node unit tests** covering the routing verdicts, the full cascade (fallback order, cloud-timeout fallback, private mode never invoking the cloud), the built-in reader (verbatim-sentence guarantee, honest "could not find it" Q&A), and the grounding audit (including a planted wrong date, flagged by name) — plus a headless-Chrome smoke test that drives the cloud badge, the Nano badge, and private mode end to end.
- **Demo mode:** with no Firebase config present, the app runs the identical cascade against a simulated AI provider — clearly labelled — so anyone can evaluate the complete experience with zero setup. The built-in reader works for real even in demo mode.
- Built solo during the submission period, using AI coding assistance, and verified with a headless-Chrome smoke test that exercises both the cloud-badge and on-device-badge paths with zero console errors.

## Challenges I ran into

The sharpest one: the Firebase documentation describes `inferenceSource` values as `ON_DEVICE` / `IN_CLOUD`, but the shipped SDK 13.x typings define them as `"on_device"` / `"in_cloud"`. Code written straight from the docs would have silently reported *every* answer as cloud — in an app whose entire promise is routing honesty. I caught it by reading the installed SDK's type definitions, normalized the values in the router, and pinned the behavior with tests for both spellings.

The second challenge was designing honesty into the UX: a badge alone ("cloud") isn't an explanation. SightLine pairs the SDK's ground-truth `inferenceSource` with a pre-flight availability probe so it can say *why* — downloading, unsupported device, missing API — in language a non-technical user understands.

## Accomplishments I'm proud of

- A complete, coherent product — not a proof of concept: four reading actions, availability status, routing explanation, private mode, read-aloud, and large-text support, in one polished flow.
- Routing that is **verified, not asserted**: unit tests for the cascade and reporting logic, and a browser smoke test that drives the cloud, on-device, and private-mode paths end to end.
- Privacy with proof: when SightLine says "answered on this device," that claim comes from the path that actually ran — and in private mode the cloud is unreachable *by construction*, with a test standing guard over it.
- **An app that cannot return an error page instead of an answer:** cloud down, quota gone, offline — the built-in reader still answers, honestly labelled as no-AI. During final testing the live project's cloud path began returning a 403 (free-tier billing) — and the app kept answering, with the badge explaining exactly why. That failure, arriving uninvited, was the best possible demonstration of why the third path exists.
- **Receipts for AI answers:** the grounding audit caught its own test's planted error by name ("December 25" — not in the passage). For a user who cannot see the source text, that check is the difference between trusting an answer and verifying one.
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
