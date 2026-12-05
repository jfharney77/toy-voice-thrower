# 04. Hands-free mode with feedback suppression

Size: Large. Depends on 07 and 08.

## Goal

An optional mode where the parent talks without holding the button, for when their hands are busy holding the toy or the baby. The mic opens when the parent speaks and closes when they stop, and the app stops the toy's own sound from looping back through the mic.

## Why

The brief makes hold-to-talk the default because an open mic near the speaker howls. Hold-to-talk stays the default. But a parent animating a toy with one hand and holding a child with the other has no free thumb, and this is the main situation the app is for.

## How the loop behaves here

With about 200 ms of Bluetooth delay, the loop is usually a repeating, re-pitched echo before it becomes a howl: the toy speaks, the mic hears the toy, the app shifts it again and sends it back. The defence is that the parent's mouth is centimetres from the phone and the toy is further away, so the parent's voice is much louder at the mic than the toy's. A calibrated level gate separates the two. A howl detector is the backstop.

## Design

### 1. Calibration (required before hands-free can be enabled)

1. Ask the parent to place the toy where it will be used and hold the phone as they will hold it.
2. Play 2 s of band-limited noise at the current volume through the toy. Measure mic RMS: this is the **return level**.
3. Ask the parent to say a sentence at their intended quiet speaking level. Measure mic RMS: this is the **talk level**.
4. Margin = talk level minus return level, in dB.
   - 12 dB or more: enable hands-free, set the gate threshold at return level + 6 dB.
   - Under 12 dB: refuse, and say why in plain words ("The toy is too loud or too close to the phone for hands-free. Move it further away or turn it down.").
5. Calibration is invalidated when volume rises, the voice changes to one with higher gain, or the mic device changes.

### 2. Voice gate (worklet, before the shifter)

- Envelope follower on the mic signal, 5 ms attack, 50 ms release.
- Opens when the envelope exceeds the threshold for 20 ms; closes after it stays below for 250 ms.
- A 30 ms look-ahead buffer so the first syllable is not clipped. This adds 30 ms of delay in hands-free mode only; show that in the latency readout.
- 10 ms fades on open and close.

### 3. Howl detector and notch bank (backstop)

- Every 50 ms, take an FFT of the output. A howl candidate is a narrow peak at least 15 dB above the spectrum median, persisting and growing across five consecutive frames, while the gate is open.
- On detection, place a narrow notch (`BiquadFilterNode`, Q about 30) at that frequency. Up to four notches, released after 10 s without recurrence.
- If a fifth is needed, or output level keeps rising for 1 s, trip the breaker: mute, drop to hold-to-talk, and tell the parent.

### 4. Runaway echo guard

Track the gate's open time. If it stays open for more than 20 s continuously, or reopens within 300 ms of closing more than six times in a row (the signature of the toy retriggering the gate at roughly the Bluetooth delay), trip the breaker.

### UI

- A Hands-free toggle below the Talk button, off by default, off again on every page load.
- While active, the Talk button becomes a large mute/unmute control showing a live level ring and the gate state (listening / speaking).
- A clear banner when the breaker trips.

## Files

- `src/audio/dsp/voice-gate.js`, `howl-detector.js`
- `src/audio/worklets/gate-processor.js`
- `src/audio/hands-free.js` (calibration flow, breaker state machine)
- `src/ui/hands-free.js`

## Acceptance criteria

Tested offline with a simulated loop (output fed back to input through a delay and gain; see spec 05):

- With return gain 12 dB below talk level and 200 ms delay, a speech-like test signal passes with no more than its first 5 ms lost, and output decays to silence within 500 ms after the input stops.
- With loop gain above unity and the gate forced open, the howl detector places a notch within 500 ms and output level stops growing; if it cannot, the breaker trips within 1.5 s.
- With return level above the threshold, the runaway guard trips within 3 s.
- Calibration refuses when the margin is under 12 dB.
- Raising volume after calibration disables hands-free until recalibrated.
- Hold-to-talk behaviour is unchanged when hands-free is off.

## Risks

- This can only be approximated offline. Real rooms, real speakers, and a parent whose speaking level drifts will behave differently. Needs a session with the real toy before it is trusted.
- A crying or shouting child near the phone will open the gate. The app would then relay the child through the toy. The mute control is the answer; say so in the hands-free intro text.
- Browser echo cancellation (`echoCancellation: true`) might seem like a shortcut, but the output is pitch-shifted and delayed by Bluetooth, which such cancellers are not built for, and it may add processing delay. Try it during the real-device session as a comparison and keep it only if it measurably helps.
