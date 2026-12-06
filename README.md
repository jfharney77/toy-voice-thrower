# Toy Voice

Talk into your phone and a toy with a small Bluetooth speaker inside speaks in a character voice. The idea and safety notes are in `voice-thrower-brief.md`; the feature specs are in `specs/`.

It is a static web page: no accounts, nothing recorded. Audio goes from the microphone to the speaker and nowhere else, unless you turn on the remote speaker, which sends the changed voice directly to a second device of yours.

## Run it

```
npm start            # http://localhost:8080
```

`localhost` counts as secure, so the microphone works on the same computer. To use it on a phone, put these files on any static HTTPS host (the app has no build step and no runtime dependencies) and open the address in Safari or Chrome. Pair the Bluetooth speaker in the phone's own settings first.

## What is in it

- Hold-to-talk with 20 voices, a volume slider, and a limiter that caps output at a fixed level whatever the input.
- A voice designer: pitch, creature size, robot buzz, wobble, crunch, whisper, tone, echo. Custom voices are saved on the phone and can be shared as a text code.
- A soundboard of 24 synthesised animal and reaction sounds and 6 lullabies. No audio files. It works with the microphone off.
- A remote speaker: talk on one device and have the voice play on another (see below).
- Settings: a setup check with microphone picker, a loudness setup, a delay meter, and hands-free mode with its calibration.

## Remote speaker

Talk on one device (a laptop, say) while a second device beside the toy plays the voice through the toy's Bluetooth speaker. The second device never turns on its microphone, which avoids the iPhone problem of dropping the Bluetooth speaker when a page uses the mic.

1. On the talking device: Settings → Remote speaker → Turn on. It shows a code and a link.
2. On the device beside the toy: connect it to the toy's speaker, open the link, tap Start.

The sound travels directly between the two devices over WebRTC, encrypted. The devices find each other through a small pairing service in `server/signal.js`, which `npm start` runs alongside the app's files; it relays a few short connection messages and never receives audio. A plain static host cannot run it, so either serve the app with `npm start` on a host such as Railway, or set `REMOTE_SERVER` in `src/config.js` to a server that does. Public STUN servers (Google, Cloudflare) are used to find a route between networks; there is no relay, so some mobile and corporate networks will fail to connect.

## Test it

```
npm test             # 83 DSP, logic and pairing-service tests in Node, about 10 s
npm run bench        # time per audio block for every voice
npm run calibrate    # level trim each built-in voice needs to match Normal
npm run test:e2e     # 33 browser tests in headless Chrome with a fake microphone
```

The browser tests use the Chrome already installed on the machine (`channel: "chrome"` in `playwright.config.js`).

## What has not been tested

Nothing here has run on a real phone with a real Bluetooth speaker. The automated tests cannot cover:

- whether an iPhone switches the speaker to phone-call quality when the microphone opens (Settings → Check setup is built to find out);
- the real mic-to-toy delay (Settings → Measure the delay reports it);
- how the voices and sounds actually sound through a small speaker inside stuffing;
- the remote speaker between two real devices: the delay it adds, whether an iPhone in speaker mode keeps playing through Bluetooth, and whether it keeps playing with the screen locked;
- hands-free mode in a real room. Treat it as experimental until tried with the toy in place.

Both checks have a Copy details button so the numbers can be pasted into a note.

## Layout

```
index.html, styles.css
src/app.js               main screen wiring
src/audio/dsp/           pure DSP classes, no Web Audio, tested in Node
src/audio/worklets/      thin AudioWorklet wrappers around the DSP
src/audio/engine.js      AudioContext and graph: mic → voice → volume → limiter → speaker
src/audio/output.js      the only connection to the speaker
src/audio/voices.js      voice presets, validation, storage
src/audio/sounds/, synth/  soundboard sounds and the synthesis kit
src/ui/                  sheets: voices, designer, sounds, settings
tests/dsp/, tests/e2e/   Node tests and browser tests
```
