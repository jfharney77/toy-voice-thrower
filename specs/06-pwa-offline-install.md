# 06. Installable offline PWA

Size: Small.

## Goal

Make the page install to the home screen, open full-screen like an app, work with no connection, and keep the screen awake while in use.

## Why

The brief asks for "a web page that works like an app" that can be added to the home screen. Offline matters because the toy gets used in cars, at grandparents' houses, and in rooms with poor Wi-Fi. Since no audio leaves the phone, nothing in the app needs a network after the first load.

## Design

### Manifest (`manifest.webmanifest`)

`name`, `short_name`, `display: "standalone"`, `orientation: "portrait"`, `start_url: "./"`, `scope: "./"`, theme and background colours, icons at 192 and 512 px plus a maskable 512 px. Icons are generated from one SVG source checked into the repo. Add `apple-touch-icon` and the iOS meta tags in `index.html`, since iOS reads those for the home-screen icon.

All paths relative, so the app works from a subdirectory (for example GitHub Pages project sites).

### Service worker (`sw.js`)

- Precache the full file list on install. The list and a version string are written by a tiny script (`scripts/build-sw.js`) so nothing is forgotten; worklet modules must be in the list, because `audioWorklet.addModule` fetches them.
- Cache-first for everything in scope. No runtime caching of other origins; there should be no other origins.
- On a new version: install in the background, then show a small "Update ready, tap to reload" bar. Never reload on its own, since that could cut off the parent mid-sentence.

### Screen wake lock

Request `navigator.wakeLock.request("screen")` while the app is visible and the audio context is running; re-request on `visibilitychange`. If unsupported or refused, carry on without it.

### Background and interruptions

- On `visibilitychange` to hidden: close the talk gate and suspend the context, so the mic is never live in the background.
- On return, or after an interruption such as a phone call: resume the context on the next tap, and show a "Tap to wake" overlay if the context is not running.

### Install hint

- Android/Chromium: capture `beforeinstallprompt` and offer an Install button in Settings.
- iOS: no install prompt exists, so show a one-time hint describing Share → Add to Home Screen. Do not show it when already running standalone.

### Hosting note

Any static HTTPS host works. This spec does not choose one; the brief lists hosting as undecided. For development, `localhost` counts as secure, but testing on a phone needs real HTTPS (a tunnel or a static host).

## Files

- `manifest.webmanifest`, `sw.js`, `icons/`, `scripts/build-sw.js`
- `src/pwa.js` (registration, update bar, wake lock, install hint)

## Acceptance criteria

- Lighthouse reports the page as installable.
- After one online load, the app loads and all voices work with the network disabled (covered by an e2e test in spec 05).
- Deploying a new version shows the update bar on next open and does not interrupt an active talk.
- The mic is released when the app is backgrounded.
- The app works when served from a subdirectory path.

## Risks

- Microphone permission in an installed iOS home-screen app has historically behaved differently from Safari (re-prompting, for example). Test the installed app on a real iPhone, not just the Safari tab.
- A stale service worker can pin an old broken version. The version string and update bar are the guard; include a "Reset app" button in Settings that unregisters the worker and clears caches.
