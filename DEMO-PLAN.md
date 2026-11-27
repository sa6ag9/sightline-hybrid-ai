# DEMO-PLAN.md — What the ≤3-minute demo video can honestly show

Written 2026-11-27, from measurements taken the same day. Nothing in this
plan is staged: every claim below is either already verified or labelled
with exactly what is still missing.

## The two paths, and their filmability today

### Cloud path — FILMABLE NOW (from a normal browser)

- The live build (real Firebase config, project `sightline-hybrid-ai`)
  loads with the banner **"Live mode: Firebase AI Logic hybrid inference
  is configured."** — verified 2026-11-27 against a local serve of the
  exact hosted build: page load produced **zero console errors**.
- On any ordinary browser/device with internet access, loading the sample
  passage and clicking **Ask SightLine** sends the request through
  Firebase AI Logic; with no on-device model present it answers from cloud
  Gemini and the UI shows the badge **"Answered in the cloud ·
  gemini-3.5-flash-lite"** with a plain-language reason. That badge +
  reason is the money shot for the "no silent substitution" story.
- NOT yet captured end-to-end: in this build VM, the sandbox egress proxy
  refuses CONNECT tunnels from headless Chromium (HTTP 403 from the proxy,
  net-log verified; curl and Python through the same proxy succeed). So
  the cloud answer could not be recorded from this VM's browser, and the
  one server-side REST cross-check that was attempted produced no captured
  response before its approval window expired. The filmable route is a
  real device/browser (see "Where to film" below) — the app side is ready.

### On-device path (Gemini Nano) — NOT filmable today, and here is the proof

- Requirement: desktop Chrome 139+ with the Prompt API
  (`LanguageModel.availability()` → `"available"` after the Gemini Nano
  download), plus, for a hosted page, the Prompt API Chrome Origin Trial
  token (SETUP.md step 6).
- Measured in this VM's headless Chromium (HeadlessChrome 156.0.0.0,
  2026-11-27): the `LanguageModel` global **exists**, but
  `availability()` returns **"unavailable"** — both bare and with the
  app's exact `expectedInputs`/`expectedOutputs` options. The app's own
  probe agrees: "On-device model unavailable on this device." There is no
  on-device model to film here, and injecting a fake `availability()`
  (the earlier smoke test's trick) is a test harness technique, **not**
  demo material — it must never appear in the video.
- Savage's hardware: the PC that could run desktop Chrome + Gemini Nano
  is pawned until **Dec 1, 2026 — after the Nov 30, 2:00 PM PT deadline**.
  His phone (Galaxy A15) is not a Gemini Nano device. No other desktop
  Chrome is available to this project before the deadline.

## Recommended video (≤3 min, cloud-only, honest)

1. **0:00–0:25 — The problem.** SightLine page on a phone or laptop
   browser (Firebase Hosting URL once deployed; the live build, not the
   demo-mode GitHub Pages copy). Show the live-mode banner. Voiceover:
   what SightLine is, who it is for.
2. **0:25–1:20 — A real cloud answer.** Paste (or load) the sample
   passage, choose **Summarize**, click **Ask SightLine**. Show the real
   answer arriving, then zoom on the badge: "Answered in the cloud ·
   gemini-3.5-flash-lite" and read the reason aloud — the app explaining
   *why* the cloud answered. Use **Read the answer aloud** to show the
   speech output.
3. **1:20–2:00 — The Q&A flow.** Switch to **Answer my question**, ask
   "Where can I pick up my holds?", show the answer (Elm Street branch)
   with its badge. Toggle **Large text** on to show the accessibility UI.
4. **2:00–2:45 — How the hybrid routing works, stated plainly.** Show the
   status panel ("On-device model unavailable on this device" on this
   machine) and say, in the narration and/or captions, the true sentence:
   *"On a device with Gemini Nano — a current desktop Chrome — the same
   button answers on-device and the badge says so; this recording was
   made on hardware without the on-device model, so every answer you saw
   came from the cloud, and SightLine told you each time."* Show the
   architecture diagram from the README briefly.
5. **2:45–3:00 — Close.** Repo URL + project URL on screen; one line on
   why visible routing is a trust feature for blind and low-vision users.

## Where to film

- **Best:** the live build on Firebase Hosting
  (`sightline-hybrid-ai.web.app`) from Savage's phone browser or any
  ordinary laptop — App Check's registered domains cover `*.web.app` and
  `*.firebaseapp.com`, so the cloud path works there as designed.
  (Deployment itself is still pending — see the submission report; the
  CLI on the build VM has no Firebase credentials.)
- **Do NOT film** the GitHub Pages copy
  (`sa6ag9.github.io/sightline-hybrid-ai/`): it is the placeholder-config
  **demo-mode** build (simulated answers, labelled as such), and its
  domain is not registered for App Check, so it cannot make live calls.
- **Do NOT film** from this VM's headless Chromium: the sandbox proxy
  blocks its tunnels (403), so no live answer can be produced there.

## If an on-device-capable machine appears before the deadline

Test first, film second: open the hosted app in desktop Chrome 139+,
wait for Gemini Nano to download, confirm the status panel reads
"On-device model ready", then film one Summarize run — the badge will
read "Answered on-device · Gemini Nano". Only footage from that real
sequence may be described as on-device. If the machine appears after the
deadline, the cloud-only cut above stands as the submission video.
