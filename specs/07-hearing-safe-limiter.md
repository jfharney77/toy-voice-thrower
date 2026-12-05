# 07. Hearing-safe output limiter

Size: Small. Do this before any spec that adds new sound sources.

## Goal

Guarantee a ceiling on what the app sends to the speaker, whatever the voice, effect, or input. A volume slider with a low maximum is not enough alone: a parent's sudden laugh, a resonant effect, or a feedback squeal can all exceed the level the slider was set for.

## Why

The brief's safety section asks for conversation-level volume because the toy is often next to the child's head. The app cannot know the real loudness in the room, since that depends on the speaker and the phone's own volume. It can make sure its own output never jumps above a fixed digital level, and help the parent set the phone volume once.

## Design

### Final stage of the chain

mic/sounds → … → master volume → **limiter** → destination. Nothing connects to the destination except the limiter.

1. **Limiter worklet** (`limiter-processor.js`): look-ahead peak limiter, 3 ms look-ahead, instant attack via the look-ahead, 100 ms release, ceiling −12 dBFS by default. A native `DynamicsCompressorNode` is not used as the guarantee because its attack lets short peaks through.
2. **Hard clip at the ceiling** after the limiter, as a mathematical guarantee. It should never engage audibly if the limiter works.
3. **Slow loudness cap**: a 400 ms RMS follower that pulls gain down if sustained level exceeds −20 dBFS RMS, so a parent leaning in and talking loudly gets turned down, not just peak-limited.

### Volume slider

- Range maps to −30 dB … 0 dB of pre-limiter gain, perceptually even steps.
- Starts at a low default on first run; the last value is remembered.
- Gain changes ramp over 30 ms.

### One-time loudness setup

The digital ceiling means nothing if the phone's volume is at maximum. A short guided step, also reachable from Settings:

1. Put the toy at arm's length.
2. The app plays a steady, speech-shaped noise at the ceiling level, starting silent and fading in over 2 s.
3. "Use your phone's volume buttons until this is no louder than you talking normally." 
4. Done. Remind the parent that changing the phone volume later changes this.

The app states plainly that it cannot measure loudness at the child's ear and that this step is a guide only.

### Startle protection

- Talk gate opens with a 15 ms fade.
- On any engine error or NaN detected in the limiter input, output is muted and the engine restarts.

## Files

- `src/audio/dsp/limiter.js`, `src/audio/worklets/limiter-processor.js`
- `src/audio/output.js` (master volume, limiter, sole owner of `ctx.destination`)
- `src/ui/loudness-setup.js`

## Acceptance criteria

Unit tests on the pure limiter class:

- No output sample ever exceeds the ceiling, for full-scale sine, full-scale square, impulses, and noise 20 dB over the ceiling.
- A signal 6 dB under the ceiling passes unchanged apart from the 3 ms delay.
- A sudden +20 dB step is brought under the ceiling with no overshoot.
- Sustained loud input settles to at most −20 dBFS RMS within 1 s.
- NaN or Infinity input yields silence, not NaN.

In the browser:

- With the slider at maximum and the loudest preset, the post-limiter tap never exceeds the ceiling.
- A code search shows exactly one connection to `ctx.destination`.

## Risks

- Speech synthesis from spec 09 does not pass through Web Audio, so this limiter cannot cap it. Spec 09 handles that with its own volume setting.
- The limiter adds 3 ms of delay. Acceptable against the 250 ms budget.
- This protects against the app misbehaving. It does not replace the brief's physical safety advice about speaker choice and supervision.
