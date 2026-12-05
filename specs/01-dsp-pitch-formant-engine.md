# 01. Pitch and formant DSP engine

Size: Large.

## Goal

Replace an off-the-shelf pitch shifter with a custom `AudioWorklet` engine that shifts pitch and formants independently, with a known, small algorithmic delay.

## Why

Simple pitch shifting moves pitch and vocal-tract resonances (formants) together. Shifting up gives a chipmunk; shifting down gives a slowed-tape sound. A bear should sound like a big animal, not a slowed human, and that needs formants moved separately from pitch. Library shifters (Tone.js `PitchShift`, SoundTouch) also add delay that is hard to control, and the brief's whole budget is about 250 ms with Bluetooth taking 100–300 ms of it.

## Scope

In:
- A pure DSP core in `src/audio/dsp/`, with no Web Audio imports, that processes `Float32Array` blocks.
- A thin worklet wrapper in `src/audio/worklets/voice-processor.js`.
- Two shifting modes behind one interface, chosen per voice preset.
- Parameter smoothing so switching voices mid-speech does not click.

Out: effects other than pitch and formant (spec 02), limiter (spec 07).

## Design

### Interface

```js
class VoiceShifter {
  constructor(sampleRate)
  setParams({ pitchRatio, formantRatio, mode })  // ratios 0.5–2.0; mode "granular" | "psola"
  process(input, output)                          // equal-length Float32Arrays, any block size
  get latencySamples()
}
```

Worklet parameters arrive by `port.postMessage`, not `AudioParam`, since they change only on voice switch. Ratios are smoothed over about 20 ms.

### Mode A: granular (delay-line) shifter

Two read taps sweep through a circular buffer at a rate set by `pitchRatio`, crossfaded with a raised-cosine window, 180 degrees apart. Window about 20–30 ms. Formants move with pitch. Cheap, robust on any input, and the right sound for Mouse and Robot. Algorithmic delay is about half the window.

### Mode B: pitch-synchronous overlap-add (PSOLA)

1. Pitch detection on a sliding window with the McLeod or YIN method, limited to 70–500 Hz, with a voiced/unvoiced decision.
2. Voiced speech: place pitch marks one period apart, extract two-period Hann-windowed grains, and re-lay them at the target period. This changes pitch and keeps formants.
3. Formant shift: resample each grain by `formantRatio` before overlap-add.
4. Unvoiced speech (s, sh, f) and silence: pass through with matched delay, crossfading at voiced/unvoiced boundaries.

Algorithmic delay is set by the longest period analysed (about 14 ms at 70 Hz) plus the detection window; target at most 40 ms total.

If pitch detection confidence is low for more than a few frames, fall back to Mode A for that stretch so the output never drops out.

### Performance

- No allocation inside `process`; all buffers are allocated in the constructor.
- Budget: under 25% of one render quantum (128 frames) on a mid-range phone. Measure with `performance.now()` around the core in a Node benchmark and treat phones as several times slower.

## Files

- `src/audio/dsp/ring-buffer.js`, `granular-shifter.js`, `pitch-detector.js`, `psola-shifter.js`, `voice-shifter.js`
- `src/audio/worklets/voice-processor.js`
- `tests/dsp/*.test.js` (see spec 05)

## Acceptance criteria

- A 220 Hz sine through Mode A at ratio 1.5 measures 330 Hz within 1%.
- A synthetic vowel (pulse train through fixed formant filters) through Mode B at pitch ratio 1.5, formant ratio 1.0: fundamental moves to 1.5x within 2%, first two formant peaks stay within 5%.
- Same vowel at pitch 1.0, formant 0.8: fundamental unchanged, formant peaks drop to 0.8x within 8%.
- Reported `latencySamples` matches the measured impulse delay within one render quantum, and is at most 40 ms in either mode.
- Switching presets during a sustained tone produces no sample-to-sample jump above 0.1 full scale.
- Silence in gives silence out; no NaN or denormal output after 60 s of zeros.
- Ratio 1.0 in both modes is a clean delayed copy (correlation above 0.99 with the input).

## Risks

- PSOLA quality depends on pitch detection. Whispering, breathy speech, and a child shouting in the background will trip it. The Mode A fallback covers this; tune the confidence threshold on real recordings held in memory during a manual test, not saved.
- Worklet timing on iOS Safari is less predictable than Chrome. If the core overruns its quantum, audio glitches. Keep Mode A as the default on any device where glitches are observed.
