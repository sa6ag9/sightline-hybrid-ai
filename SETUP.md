# SETUP.md — Wiring SightLine to a live Firebase project (≈5 minutes)

SightLine ships in **demo mode**: it runs the full flow with a simulated
provider until the owner's real Firebase values are supplied to the
config loader in `src/firebase-config.js`. The values are supplied —
never committed — by **either** route:

- **Environment:** copy `.env.example` to `.env.local` (gitignored), fill
  in the `VITE_FIREBASE_*` values, and rebuild; **or**
- **Owner file:** copy `config.local.example.json` to
  `public/config.local.json` (gitignored), fill it in, and reload —
  the app fetches it at startup.

The steps below are the only owner actions needed. Everything else —
resolution, validation, provider wiring, fallback — is already built
and tested (see TEST-LOG.md), and `npm run verify` rehearses the whole
wiring end to end against a local stand-in backend with no secrets
at all.

> Use a **dedicated hackathon Firebase project**. The contest rules prohibit
> putting production API keys / live project secrets in a submission repo.

## 1. Create the Firebase project

1. Go to the [Firebase console](https://console.firebase.google.com/) and
   sign in with the owner's Google account.
2. **Add project** → name it (e.g. `sightline-hybrid-ai`) → Continue.
   Google Analytics is **not** required for Firebase AI Logic — it can be
   left off.
3. Create project.

## 2. Enable Firebase AI Logic (Gemini Developer API)

1. In the project, open **Build → AI Logic** (the "Firebase AI Logic" page).
2. Click **Get started** and follow the guided workflow.
3. Choose the **Gemini Developer API** provider (recommended; free tier).
   The workflow enables the required APIs and creates a Gemini API key
   inside the project. **Do not copy that key into the app** — the SDK
   never needs it in client code.

## 3. Register the web app and copy its config

1. Project Overview → **Add app → Web (`</>`)**.
2. App nickname: `SightLine Web`. Firebase Hosting can be enabled later
   (step 6) — not required to run locally.
3. Register app. The console shows a `firebaseConfig` object.
4. Supply its values by either route in the intro (`.env.local` or
   `public/config.local.json`): `apiKey`, `authDomain`, `projectId`,
   `storageBucket`, `messagingSenderId`, `appId`. **Do not paste them
   into source files and do not commit the filled-in files** — both
   routes are gitignored for exactly that reason.

## 4. Set up App Check (required by Firebase AI Logic)

Production provider used by the app: **reCAPTCHA Enterprise**.

1. In [Google Cloud Console → Security → reCAPTCHA](https://console.cloud.google.com/security/recaptcha),
   create a key for **Web**, add your domains (and `localhost`), and copy
   the **site key**.
2. Supply it as `appCheckSiteKey` in `public/config.local.json`, or as
   `VITE_FIREBASE_APPCHECK_SITE_KEY` in `.env.local`.
3. In the Firebase console: **Build → App Check** → register the web app
   with the reCAPTCHA Enterprise provider using that key.

**For local development and the hackathon submission, debug tokens are
accepted by the rules instead:**

1. Run `npm run dev` and open the app on `localhost`. The app sets
   `self.FIREBASE_APPCHECK_DEBUG_TOKEN = true` automatically on localhost,
   so the browser console prints a debug token.
2. Firebase console → **App Check → Apps → ⋮ → Manage debug tokens** →
   register that token.
   (With a debug token registered you can skip the reCAPTCHA key locally;
   `appCheckSiteKey` is still required by `src/app-check.js` — for a
   debug-only setup, supply any already-created reCAPTCHA Enterprise site
   key via either config route, or temporarily note that production
   wiring needs step 4 completed.)

## 5. Verify live mode

0. `npm run verify` — rehearses config resolution, the hybrid wiring,
   the 403 → built-in-reader fallback, and private-mode isolation
   against a local stand-in backend (no secrets needed). Add
   `-- --live` with a complete config supplied to attempt one real
   cloud call through the same script.
1. `npm run dev`, open the app. The banner should read
   **"Live mode: Firebase AI Logic hybrid inference is configured."**
2. For the on-device path: use desktop **Chrome 139+**, enable
   `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, restart
   Chrome, and let Gemini Nano download (DevTools console:
   `await LanguageModel.availability()` → `available`).
3. Load the sample passage and click **Ask SightLine**. The badge reports
   the real path: on-device when Nano is available, cloud otherwise.

## 6. Host it (strongly encouraged by the rules)

```bash
npm run build
npx firebase-tools login
npx firebase-tools deploy --only hosting
```

`firebase.json` is preconfigured to serve `dist/`. `npm run bundle`
builds `dist/` and writes a content-addressed `bundle-manifest.json`
(SHA-256 per file + a bundle hash) so the deployed bundle is
verifiable by hash. If you use the owner-file config route, copy your
filled `config.local.json` into `dist/` before deploying (it is not
part of the committed tree).

**Hosted + on-device:** end-user browsers need the **Prompt API Chrome
Origin Trial**. Register for the trial, then uncomment the
`origin-trial` meta tag in `index.html` and put your token in it.
(The placeholder `Origin-Trial` header that used to sit in
`firebase.json` was removed in the Wave 3 build — a bogus header no
longer ships on every response.) Without the trial, hosted visitors
get cloud answers (and SightLine tells them why).

## 7. Publish the repo and submit on Devpost

1. Push this folder to a **public** GitHub or GitLab repo (the Apache-2.0
   `LICENSE` file is included and must stay at the root).
2. On the Devpost submission form:
   - Platform: **Web/Chrome**
   - Text description: paste from `DEVPOST-DRAFT.md`
   - Repo URL: your public repo
   - Project URL: your Firebase Hosting URL
   - Demo video: ≤3 minutes, public on YouTube, showing the app running —
     including one on-device answer and one cloud answer, with the badges
     visible.
3. **Deadline: Monday Nov 30, 2026, 2:00 PM Pacific.**
