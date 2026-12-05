# 02. Voice designer and character library

Size: Large. Depends on 01.

## Goal

Grow from four fixed voices to a library of about twenty characters built from a shared effect chain, plus a designer screen for making and saving custom voices. This settles the brief's open question about extra voices.

## Why

Pitch alone gives two characters, high and low. Distinct characters come from combining pitch, formant, modulation, and tone. A data-driven chain makes each new voice a few lines of configuration.

## Scope

In:
- An effect chain where every stage is optional and parameterised.
- A preset format and about twenty built-in presets.
- A designer screen with sliders, live preview while holding Talk, save, rename, delete.
- Custom presets stored in `localStorage`; export and import as a text code for moving between phones.

Out: sharing presets online, recording samples of voices.

## Design

### Effect chain

Fixed order, each stage bypassed when its amount is zero:

1. **Shifter** (spec 01): `pitchRatio`, `formantRatio`, `mode`.
2. **Ring modulator**: multiply by a sine at `ringHz` (30–300 Hz), wet/dry mix. Robot and alien voices.
3. **Vibrato / tremble**: modulated short delay, `rateHz` (2–12), `depthMs` (0–5). Ghost, old-wizard, nervous-mouse voices.
4. **Bit crusher**: sample-rate reduction and bit-depth reduction. Toy-robot and walkie-talkie voices.
5. **Tone**: low shelf, high shelf, and one peaking band using `BiquadFilterNode`.
6. **Space**: a short feedback-delay reverb or slap echo, `mix` capped low; a small speaker inside stuffing is already muffled, and reverb costs intelligibility.
7. **Whisper**: mix the voice with noise shaped by the voice's envelope.

Stages 2, 3, 4, 7 live in the same worklet as the shifter to avoid extra node latency. Stages 5 and 6 are native nodes.

### Preset format

```js
{
  id: "bear", name: "Bear", emoji: "🐻", builtIn: true,
  shifter: { pitchRatio: 0.72, formantRatio: 0.82, mode: "psola" },
  ring: null, vibrato: null, crush: null, whisper: null,
  tone: { lowShelfDb: 4, highShelfDb: -3 },
  space: null,
  gainDb: 0
}
```

`gainDb` is a per-preset trim so all voices come out at similar loudness. Set it by measuring RMS on a reference input in tests (spec 05), not by ear. The limiter (spec 07) still caps the result.

### Built-in library

Normal, Mouse, Bear, Robot from the brief, plus about sixteen more, for example: Giant, Fairy, Dragon, Kitten, Puppy, Old Wizard, Baby, Alien, Ghost, Monster, Pirate, Duck, Toy Robot, Walkie-Talkie, Whisper, Echo Cave. All names are generic character types. No voices imitating a named character from a film, show, or game.

### Screens

- **Voice row** becomes a horizontally scrolling strip of emoji buttons with a pinned favourites section (up to six). Long-press to favourite.
- **Designer**: opened from an Edit button. Sliders grouped by stage with a bypass toggle each, a Talk button so the parent can hear changes on the toy, Save as new, Reset.
- All slider ranges are clamped to values that cannot produce painful output on their own (for example, ring mix at most 100%, reverb feedback below 0.7).

### Storage

`localStorage` key `vt.presets.v1`, holding custom presets and the favourites list. Export produces a base64 JSON string; import validates every field against the allowed ranges and rejects anything else.

## Files

- `src/audio/dsp/ring-mod.js`, `vibrato.js`, `bit-crusher.js`, `whisper.js`
- `src/audio/voices.js` (preset definitions, validation, storage)
- `src/audio/chain.js` (builds the graph from a preset)
- `src/ui/voice-strip.js`, `src/ui/designer.js`

## Acceptance criteria

- Every built-in preset loads, passes validation, and produces non-silent, non-clipping output from the reference test input.
- Loudness of all built-in presets on the reference input is within 3 dB of Normal.
- Switching between any two presets while talking produces no click (same jump limit as spec 01).
- A custom preset survives a page reload and an export/import round trip unchanged.
- Importing malformed or out-of-range data shows an error and changes nothing.
- The four voices from the brief are the default favourites on first run, so the first screen still matches the brief.

## Risks

- Twenty voices can drift toward sounding alike. Review the set on the actual toy speaker, which has little bass, and cut any two that cannot be told apart.
- Total chain delay grows with stages. Recheck spec 05's latency numbers after this lands.
