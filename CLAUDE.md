# Toy Voice

A web app that changes a parent's voice and plays it through a Bluetooth speaker inside a toy. `README.md` covers what it does and how to run it; `voice-thrower-brief.md` is the original idea; `specs/README.md` lists the specs and which are built.

This repository is public. Do not commit personal details. Commits use the GitHub no-reply address set in the repository's local git config.

## Commands

```
npm start            # app + pairing service at http://localhost:8080
npm test             # Node tests: DSP, logic, pairing service
npm run test:e2e     # browser tests in installed Chrome with a fake microphone
```

Run both test suites before pushing. Pushing to `main` publishes to GitHub Pages within a minute or so.

## Rules of the codebase

- No build step and no runtime dependencies: plain ES modules. `@playwright/test` is the only dev dependency.
- DSP classes in `src/audio/dsp/` import nothing from Web Audio, so they run in Node tests. Worklets in `src/audio/worklets/` are thin wrappers around them.
- Everything audible joins `output.bus` and passes the master volume and the limiter. `src/audio/output.js` makes the only connection to the speaker and the only feed to a remote speaker, both after the limiter. Keep it that way: the limiter is the hearing-safety guarantee.
- Nothing is recorded. Audio leaves the device only through the remote speaker, and never through the server.
- UI text goes in as text, never as HTML (`h()` in `src/ui/dom.js`).
- The test hook is `?test=1` (exposes `window.__vt`, and `window.__vtSpeaker` in speaker mode); `&loop=<ms>` feeds the app's own delayed output back as the microphone.

## Where things are

- `src/app.js`: main screen wiring. `src/ui/`: one module per sheet or screen.
- `src/audio/`: engine, voices, soundboard, hands-free, checks.
- `src/remote/`: remote speaker. `link.js` is the WebRTC link for both ends, `talker.js` the sending side; `src/ui/speaker.js` is the receiving screen (`?speaker=<code>`).
- `server/signal.js`: pairing service, run by `scripts/serve.js` next to the static files.
- `src/config.js`: `REMOTE_SERVER`, the address of the pairing service for copies served from a static host.

## Hosting

- GitHub Pages: https://jfharney77.github.io/toy-voice-thrower/ (static files only; cannot run the pairing service).
- Railway: planned home of `scripts/serve.js` (`railway.json` is in place).

## Open work

- **Deploy to Railway (next step).** The Railway CLI login on the development machine had expired, so nothing is deployed. After `railway login`: create a project and service, `railway up` from the repository root, generate a domain, check `/signal/health`, then set `REMOTE_SERVER` in `src/config.js` to that address so the Pages copy can use the remote speaker too. Then test with two real devices.
- **Real-device findings so far (iPhone + Bluetooth speaker):** with the microphone on, the iPhone played the voice through its own speaker instead of the Bluetooth speaker. The remote speaker exists to get round this: the phone beside the toy only plays sound. Whether an iPhone in speaker mode keeps using Bluetooth, and with the screen locked, is untested.
- Not built: specs 06 (offline install), 09 (type-to-talk), 10 (toy profiles); the iOS audio-session experiment from spec 08; a QR code for the speaker link; a relay (TURN) server for networks that block direct connections.
- Hands-free is refused while the remote speaker is on.
- No listening pass has been done on the voices or sounds through a real toy speaker.
