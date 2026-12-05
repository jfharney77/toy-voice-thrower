# Toy Voice

Talk into your phone and a toy with a small Bluetooth speaker inside speaks in a character voice. The idea and safety notes are in `voice-thrower-brief.md`; the feature specs are in `specs/`.

It is a static web page: no accounts, no server, nothing recorded. Audio goes from the microphone to the speaker and nowhere else.

## Run it

```
npm start            # http://localhost:8080
```

`localhost` counts as secure, so the microphone works on the same computer. To use it on a phone, put these files on any static HTTPS host (the app has no build step and no runtime dependencies) and open the address in Safari or Chrome. Pair the Bluetooth speaker in the phone's own settings first.

## What is in it

- Hold-to-talk with 20 voices, a volume slider, and a limiter that caps output at a fixed level whatever the input.
- A voice designer: pitch, creature size, robot buzz, wobble, crunch, whisper, tone, echo. Custom voices are saved on the phone and can be shared as a text code.
- A soundboard of 24 synthesised animal and reaction sounds and 6 lullabies. No audio files. It works with the microphone off.
- Settings: a setup check with microphone picker, a loudness setup, a delay meter, and hands-free mode with its calibration.

## Test it

```
npm test             # 78 DSP and logic tests in Node, about 10 s
npm run bench        # time per audio block for every voice
npm run calibrate    # level trim each built-in voice needs to match Normal
npm run test:e2e     # 30 browser tests in headless Chrome with a fake microphone
```

The browser tests use the Chrome already installed on the machine (`channel: "chrome"` in `playwright.config.js`).

## What has not been tested

Nothing here has run on a real phone with a real Bluetooth speaker. The automated tests cannot cover:

- whether an iPhone switches the speaker to phone-call quality when the microphone opens (Settings → Check setup is built to find out);
- the real mic-to-toy delay (Settings → Measure the delay reports it);
- how the voices and sounds actually sound through a small speaker inside stuffing;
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
