# 03. Procedural soundboard

Size: Large. Depends on 07.

## Goal

A grid of one-tap sounds the toy can make without the parent speaking: animal noises, giggles and reactions, and short melodies. Every sound is synthesised in code with Web Audio. There are no audio files.

## Why

- Sounds have no "real voice heard first" problem from the brief, because the parent stays silent.
- Playing sounds does not need the microphone. On iPhone that may avoid the phone-call Bluetooth mode the brief warns about, so the soundboard can work at full quality even if live voice does not. Confirm this on a real iPhone in spec 08's check.
- Synthesised sounds keep the app tiny and fully offline, and avoid licensing questions about sound files.

## Scope

In:
- A small synthesis toolkit and about 24 sounds in three groups.
- A soundboard panel reachable from the main screen without leaving the Talk button.
- A short melody sequencer and a handful of traditional public-domain tunes.

Out: user-recorded sounds (the brief rules out recording), long music playback, any audio files.

## Design

### Synthesis toolkit (`src/audio/synth/`)

Small composable helpers that each return nodes scheduled on the shared `AudioContext`:

- `tone({ type, freq, at, dur })` with frequency and gain envelopes via `AudioParam` automation.
- `noise({ colour, at, dur })` from a pre-generated buffer.
- `formantVoice({ f0Curve, vowel, at, dur })`: sawtooth or pulse source through three band-pass filters at vowel formant frequencies. This is the basis of every voice-like sound.
- `envelope(param, points)` for attack/decay/sustain/release shapes.
- `chirp`, `fmPair` for bird and bell tones.

Each sound is a function `play(ctx, destination, when)` that builds its nodes, schedules them, and lets them be garbage-collected after they stop. All sounds connect before master volume, so the volume slider and limiter apply.

### Sounds

- **Animals**: cat meow, dog woof, duck quack, cow moo, sheep baa, owl hoot, bird tweet, frog ribbit, lion roar (gentle), bee buzz, horse neigh, mouse squeak.
- **Reactions**: giggle, yawn, sneeze, snore, kiss, hiccup, "uh-oh" contour, "wheee" slide, surprised gasp, humming "mm-hmm", sleepy sigh, raspberry.
- **Melodies**: Twinkle Twinkle Little Star, Brahms' Lullaby, Row Row Row Your Boat, Frère Jacques, Hush Little Baby, Mary Had a Little Lamb. All are traditional or long out of copyright. Played with a soft music-box voice (sine plus a quiet octave partial, fast attack, long decay).

Sounds have small random variation (pitch within a few percent, timing jitter) so repeated taps do not sound mechanical.

### Melody sequencer

Tunes are data: arrays of `[noteName, beats]` plus tempo. A scheduler queues notes about 100 ms ahead using `ctx.currentTime`. Tapping a playing melody stops it with a short fade. One melody at a time.

### Loudness rules

- No sound has an attack faster than about 5 ms at full level; nothing should startle.
- Each sound's peak and RMS are measured in tests (spec 05) and trimmed to sit at or below the Normal voice's level.
- Roar, sneeze, and buzz are deliberately gentle versions.

### UI

A bottom sheet with three tabs (Animals, Reactions, Songs) of large emoji tiles. The tile pulses while its sound plays. The Talk button stays visible and takes priority: pressing Talk fades any playing sound in 50 ms.

## Files

- `src/audio/synth/toolkit.js`, `formant-voice.js`, `sequencer.js`
- `src/audio/sounds/animals.js`, `reactions.js`, `melodies.js`
- `src/ui/soundboard.js`

## Acceptance criteria

- Every sound renders in an `OfflineAudioContext` without error, is non-silent, ends within its declared duration, and leaves no node running afterwards.
- Peak level of every sound, before the limiter, is at or below the Normal-voice reference.
- No sound's first 5 ms exceeds 25% of its peak.
- Melodies play the correct note sequence (assert on scheduled frequencies) and stop cleanly when tapped.
- Tapping ten tiles quickly does not glitch or accumulate nodes (node count returns to baseline within 5 s).
- The soundboard works with microphone permission denied.
- The repository contains no audio files.

## Risks

- Convincing animal sounds from simple synthesis take iteration; some will sound cartoonish. That suits a toy, but cut any that are unrecognisable when played through the real speaker.
- This is the spec most dependent on listening. Offline tests check levels and structure, not whether a meow sounds like a cat. Plan a listening pass with the user.
