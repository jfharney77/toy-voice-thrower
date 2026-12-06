# Toy Voice Thrower: improvement specs

Ten improvements on top of the baseline app described in `../voice-thrower-brief.md`. The baseline (Talk button, four voices, volume slider) is not built yet; every spec here assumes it exists or is built alongside.

## Assumed baseline layout

The specs share one layout so they do not conflict. It is a static site with no build step and no dependencies at runtime: plain ES modules, served from any HTTPS host.

```
index.html
styles.css
src/
  app.js                 UI wiring, state
  audio/
    engine.js            AudioContext, mic capture, graph assembly, talk gate
    voices.js            voice preset definitions
    worklets/            AudioWorklet processors
    dsp/                 pure DSP classes (no Web Audio imports), testable in Node
  ui/                    one module per screen/panel
tests/
```

Signal chain, in order: mic → talk gate → voice effect chain → master volume → safety limiter → output. Anything that makes sound (soundboard, test tones) joins before master volume so the limiter always has the last word.

Rules from the brief that every spec keeps: single page, no accounts, no server, no recording to disk, audio never leaves the phone except to the speaker.

## The ten

Size is a rough guess at implementation effort, including tests and iteration. Large means a long multi-file session; small means a short one.

| # | Spec | Size | Depends on |
|---|------|------|------------|
| 01 | [Pitch and formant DSP engine](01-dsp-pitch-formant-engine.md) | Large | baseline |
| 02 | [Voice designer and character library](02-voice-designer-and-library.md) | Large | 01 |
| 03 | [Procedural soundboard](03-procedural-soundboard.md) | Large | 07 |
| 04 | [Hands-free mode with feedback suppression](04-hands-free-feedback-suppression.md) | Large | 07, 08 |
| 05 | [Test and latency measurement harness](05-test-and-latency-harness.md) | Large | baseline; grows with 01–04 |
| 06 | [Installable offline PWA](06-pwa-offline-install.md) | Small | baseline |
| 07 | [Hearing-safe output limiter](07-hearing-safe-limiter.md) | Small | baseline |
| 08 | [Setup check and mic picker](08-setup-check-and-mic-picker.md) | Small | baseline |
| 09 | [Type-to-talk](09-type-to-talk.md) | Small | baseline |
| 10 | [Toy profiles and talk-button ergonomics](10-toy-profiles-and-talk-ergonomics.md) | Small | baseline |

## Status

Built and tested: the baseline app, 01, 02, 03, 04, 05, 07, 08. Not built: 06, 09, 10.

Added without a spec: a remote speaker (talk on one device, play on another over WebRTC), described in `../README.md`. It needs a small pairing server, so it sets aside the brief's "no server" rule; the server never receives audio.

Where the build differs from the spec as written:

- **01.** Mode A is a single delay-line tap with pitch-synchronous splices, not two overlapping taps: the two-tap version put pure tones up to 4% off pitch. In Mode B, unvoiced sound passes straight through with matched delay instead of falling back to Mode A. Reported latency (14 ms Mode A, 29 ms Mode B) is exact for the pass-through path; voiced speech in Mode B arrives up to one pitch period later.
- **02.** Whisper and the bit crusher have large sample-to-sample steps by design, so the click test judges them against their own steady state instead of the fixed 0.1 limit.
- **04.** The gate, notches and guards live in the voice worklet; there is no separate `gate-processor.js`. The gate threshold is the larger of a fixed level and five times the predicted return of the toy's own recent output, which holds up better than the fixed "return level + 6 dB". The runaway guard compares the loudness pattern at the mic with the output one loop-delay earlier. The rising-level breaker looks for four quarter-second rises adding up to 12 dB, so gaps in an echo do not hide it. A loud click can still open the gate briefly.
- **05.** Browser tests run in installed Chrome only; WebKit is not run. Sound renders are checked in the browser with `OfflineAudioContext`.
- **08.** The iOS Audio Session experiment is not implemented; it needs a real iPhone to judge.

## Suggested order

1. Baseline, then **08** immediately: it answers the brief's "test early" questions about iPhone routing on a real phone.
2. **07** before anything louder than a voice is added.
3. **05** scaffolding, then **01** developed against it.
4. **06**, **10**, **09** in any order.
5. **02**, **03**, **04** last; each builds on the earlier ones.

## Left out on purpose

The ESP32 Wi-Fi speaker from the brief. A page served over HTTPS cannot open a plain `ws://` connection to a device on the home network, and a page served by the ESP32 over plain HTTP cannot use the microphone. Getting past that needs a trusted TLS certificate on the board. It is worth a spec only if Bluetooth proves too slow in the measurements from 05 and 08.
