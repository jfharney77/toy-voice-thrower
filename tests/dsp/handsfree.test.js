import test from "node:test";
import assert from "node:assert/strict";
import { speechLike, silence, concat, noise, bandNoise, sine, run, SR } from "../helpers/signals.js";
import { rms, peak, db, allFinite } from "../helpers/analysis.js";
import { runLoop } from "../helpers/loop-sim.js";
import { VoiceChain, CALIBRATION_NOISE_RMS } from "../../src/audio/dsp/voice-chain.js";
import { VoiceGate } from "../../src/audio/dsp/voice-gate.js";
import { Biquad } from "../../src/audio/dsp/biquad.js";
import { computeCalibration, calibrationStillValid, MIN_MARGIN_DB } from "../../src/audio/dsp/calibration.js";
import { BUILT_IN } from "../../src/audio/voices.js";

const DELAY = Math.round(0.2 * SR);
const NORMAL = BUILT_IN[0];

function chainHandsFree(opts = {}) {
  const chain = new VoiceChain(SR);
  chain.setPreset(opts.preset || NORMAL);
  chain.setHandsFree({ enabled: true, threshold: 0.05, returnGain: 0.25, delaySec: 0.2, ...opts.hf });
  return chain;
}

// Speech with a breath every few seconds, like someone actually talking.
function talking(seconds, seed = 3) {
  const parts = [];
  let t = 0;
  let k = 0;
  while (t < seconds) {
    const len = Math.min(seconds - t, 3 + (k % 3));
    parts.push(speechLike(len, 0.4, seed + k), silence(0.5));
    t += len + 0.5;
    k++;
  }
  return concat(...parts).subarray(0, Math.round(seconds * SR));
}

test("gate: opens on speech, keeps the first syllable, closes after it", () => {
  const gate = new VoiceGate(SR);
  gate.threshold = 0.05;
  const onset = Math.round(0.5 * SR);
  const x = concat(silence(0.5), sine(200, 0.5, 0.3), silence(1));
  const out = run(gate, x);
  const d = gate.latencySamples;
  // Nothing before the onset.
  assert.equal(peak(out, 0, onset + d - 1), 0);
  // At most the first 5 ms is lost.
  const from = onset + d + Math.round(0.005 * SR);
  const want = rms(x, onset + Math.round(0.005 * SR), onset + Math.round(0.035 * SR));
  const got = rms(out, from, from + Math.round(0.03 * SR));
  assert.ok(got > 0.95 * want, `kept ${(got / want * 100).toFixed(0)}% of the onset`);
  // Closed again 500 ms after the sound ends.
  assert.equal(peak(out, Math.round(1.5 * SR) + d), 0);
});

test("gate: ignores sound below the threshold", () => {
  const gate = new VoiceGate(SR);
  gate.threshold = 0.05;
  assert.equal(peak(run(gate, noise(2, 0.02))), 0);
});

test("calibrated loop: speech passes, the echo does not come back, nothing trips", () => {
  const chain = chainHandsFree();
  const parent = concat(talking(8), silence(1.5));
  const { out } = runLoop(chain, parent, { delaySamples: DELAY, gain: 0.25 });
  assert.ok(allFinite(out));
  assert.equal(chain.tripped, null);
  assert.ok(chain.hf.enabled);
  // Speech got through at a sensible level.
  assert.ok(rms(out, 0, 8 * SR) > 0.3 * rms(parent, 0, 8 * SR));
  // Silent within 500 ms of the parent stopping.
  const latency = chain.latencySamples;
  assert.equal(peak(out, 8 * SR + latency + Math.round(0.5 * SR)), 0);
});

test("calibrated loop: output is close to what it would be with no loop at all", () => {
  const parent = concat(talking(6), silence(1));
  const solo = run(chainHandsFree(), parent);
  const { out } = runLoop(chainHandsFree(), parent, { delaySamples: DELAY, gain: 0.25 });
  const extra = db(rms(out)) - db(rms(solo));
  assert.ok(extra < 1.5, `loop added ${extra.toFixed(2)} dB`);
});

test("calibrated loop works with a pitch-shifted voice too", () => {
  const chain = chainHandsFree({ preset: BUILT_IN.find((p) => p.id === "bear") });
  const parent = concat(talking(8, 9), silence(1.5));
  const { out } = runLoop(chain, parent, { delaySamples: DELAY, gain: 0.25 });
  assert.equal(chain.tripped, null);
  assert.equal(peak(out, Math.round(9 * SR)), 0);
});

test("howl: a resonant loop gets a notch within 500 ms and stops growing", () => {
  const chain = chainHandsFree({ hf: { returnGain: 0, threshold: 0.001 } });
  chain.gate.forceOpen = true;
  // Loop gain 0.5 everywhere except a resonance at 1 kHz, where it is 1.25.
  const resonance = new Biquad().peaking(SR, 1000, 12, 8);
  const parent = concat(bandNoise(0.1, 0.05), silence(2.9));
  let notchAt = -1;
  let tripAt = -1;
  let seenAt = -1;
  const { out } = runLoop(chain, parent, {
    delaySamples: Math.round(0.02 * SR), gain: 0.5, filter: resonance,
    onBlock: (t, c) => {
      if (seenAt < 0 && c.howl.candCount > 0) seenAt = t;
      if (notchAt < 0 && c.notchCount > 0) notchAt = t;
      if (tripAt < 0 && c.tripped) tripAt = t;
    },
  });
  assert.ok(allFinite(out));
  assert.ok(notchAt > 0, "no notch was placed");
  // Count from when a single tone first dominates the output.
  assert.ok(notchAt - seenAt <= 0.5 * SR, `notch came ${((notchAt - seenAt) / SR).toFixed(2)} s after the tone appeared`);
  const atNotch = rms(out, notchAt - 2400, notchAt);
  const later = rms(out, out.length - 4800);
  assert.ok(later < atNotch, `level kept growing: ${atNotch.toFixed(4)} -> ${later.toFixed(4)}`);
  assert.equal(tripAt, -1, `tripped (${chain.tripped})`);
});

test("howl: without the suppressor the same loop grows without limit", () => {
  const chain = new VoiceChain(SR);
  chain.setPreset(NORMAL);
  chain.setTalk(true);
  const resonance = new Biquad().peaking(SR, 1000, 12, 8);
  const parent = concat(bandNoise(0.1, 0.05), silence(2.9));
  const { out } = runLoop(chain, parent, { delaySamples: Math.round(0.02 * SR), gain: 0.5, filter: resonance });
  assert.ok(rms(out, out.length - 4800) > 10 * rms(out, SR / 2, SR / 2 + 4800));
});

test("breaker: a loop the notches cannot stop trips within 1.5 s", () => {
  const chain = chainHandsFree({ hf: { returnGain: 0, threshold: 0.001 } });
  chain.gate.forceOpen = true;
  const parent = concat(bandNoise(0.2, 0.02), silence(3));
  let tripAt = -1;
  const { out } = runLoop(chain, parent, {
    delaySamples: DELAY, gain: 2,
    onBlock: (t, c) => { if (tripAt < 0 && c.tripped) tripAt = t; },
  });
  assert.ok(tripAt > 0, "never tripped");
  assert.ok(tripAt <= 1.5 * SR, `tripped after ${(tripAt / SR).toFixed(2)} s`);
  assert.equal(chain.hf.enabled, false);
  // After the trip the app is back in hold-to-talk with the button up: silent.
  assert.equal(peak(out, tripAt + Math.round(0.1 * SR)), 0);
});

test("breaker: a saturated loop at a steady level also trips", () => {
  const chain = chainHandsFree({ hf: { returnGain: 0, threshold: 0.01 } });
  // A steady tone at the mic, as when the limiter is holding a howl in place.
  run(chain, sine(900, 4, 0.2));
  assert.ok(chain.tripped, "never tripped");
});

test("echo guard: a stale calibration that lets the toy retrigger the gate trips within 3 s", () => {
  // Calibrated for a quiet return, but the toy is now right by the phone.
  const chain = chainHandsFree({ hf: { returnGain: 0.02, threshold: 0.03 } });
  const parent = concat(talking(1.5), silence(5));
  let tripAt = -1;
  const { out } = runLoop(chain, parent, {
    delaySamples: DELAY, gain: 0.95,
    onBlock: (t, c) => { if (tripAt < 0 && c.tripped) tripAt = t; },
  });
  assert.ok(tripAt > 0, "never tripped");
  assert.ok(tripAt <= (1.5 + 3) * SR, `tripped ${(tripAt / SR - 1.5).toFixed(2)} s after the parent stopped`);
  assert.equal(peak(out, tripAt + Math.round(0.1 * SR)), 0);
});

test("gate guard: staying open for more than 20 s trips", () => {
  const gate = new VoiceGate(SR);
  gate.threshold = 0.05;
  run(gate, sine(200, 21, 0.3));
  assert.equal(gate.tripped, "open-too-long");
});

test("gate guard: rapid retriggering trips", () => {
  const gate = new VoiceGate(SR, { holdMs: 50 });
  gate.threshold = 0.05;
  const parts = [];
  for (let i = 0; i < 10; i++) parts.push(sine(200, 0.15, 0.3), silence(0.15));
  run(gate, concat(...parts));
  assert.equal(gate.tripped, "retrigger");
});

test("ordinary conversation never trips any guard", () => {
  for (const seed of [1, 2, 5]) {
    const chain = chainHandsFree();
    runLoop(chain, talking(40, seed), { delaySamples: DELAY, gain: 0.2 });
    assert.equal(chain.tripped, null, `seed ${seed}: ${chain.tripped}`);
  }
});

test("muting closes the gate", () => {
  const chain = chainHandsFree({ hf: { muted: true } });
  const out = run(chain, talking(2));
  assert.equal(peak(out), 0);
});

// --- Calibration -----------------------------------------------------------

// Runs the three calibration steps against a simulated room and returns the
// loudness frames the app would collect.
function simulateCalibration({ returnGain, ambient = 0.002, talkAmp = 0.3, preset = NORMAL }) {
  const chain = new VoiceChain(SR);
  chain.setPreset(preset);
  const frames = { in: [], out: [] };
  const drain = (_, c) => {
    for (let i = 0; i < c.log.count; i++) {
      frames.in.push(c.log.in[i]);
      frames.out.push(c.log.out[i]);
    }
    c.log.count = 0;
  };
  const step = (parent, mode) => {
    frames.in.length = 0;
    frames.out.length = 0;
    chain.setCalibration(mode);
    runLoop(chain, parent, { delaySamples: DELAY, gain: returnGain, onBlock: drain });
    chain.setCalibration("off");
    runLoop(chain, silence(0.5), { delaySamples: DELAY, gain: returnGain, onBlock: drain });
    return { in: [...frames.in], out: [...frames.out] };
  };
  const room = (s, seed) => noise(s, ambient * 1.7, seed);
  const a = step(room(0.7, 21), "off");
  const n = step(room(2, 22), "noise");
  const speech = speechLike(3, talkAmp, 4);
  const amb = room(3, 23);
  for (let i = 0; i < speech.length; i++) speech[i] += amb[i];
  const t = step(speech, "measure");
  return computeCalibration({ ambient: a.in, noiseIn: n.in, noiseOut: n.out, talkIn: t.in, talkOut: t.out });
}

test("calibration measures the return gain and loop delay", () => {
  const cal = simulateCalibration({ returnGain: 0.1 });
  assert.ok(cal.ok, cal.reason);
  assert.ok(Math.abs(cal.returnGain - 0.1) / 0.1 < 0.25, `return gain ${cal.returnGain}`);
  assert.ok(Math.abs(cal.delaySec - 0.2) <= 0.03, `delay ${cal.delaySec}`);
  assert.ok(Math.abs(cal.marginDb - 20) < 3.5, `margin ${cal.marginDb}`);
  assert.ok(cal.threshold > cal.ambientRms * 5 && cal.threshold < cal.talkRms);
});

test("calibration refuses when the margin is under 12 dB", () => {
  const cal = simulateCalibration({ returnGain: 0.5 });
  assert.equal(cal.ok, false);
  assert.equal(cal.reason, "too-close");
  assert.ok(cal.marginDb < MIN_MARGIN_DB);
});

test("calibration accepts a toy too quiet to measure, and reports that", () => {
  const cal = simulateCalibration({ returnGain: 0.0005 });
  assert.ok(cal.ok);
  assert.equal(cal.heard, false);
});

test("calibration reports when it did not hear the parent", () => {
  const cal = simulateCalibration({ returnGain: 0.1, talkAmp: 0 });
  assert.equal(cal.ok, false);
  assert.equal(cal.reason, "no-speech");
});

test("a calibration result that passes really is stable in the loop", () => {
  for (const returnGain of [0.05, 0.2]) {
    const cal = simulateCalibration({ returnGain });
    assert.ok(cal.ok);
    const chain = new VoiceChain(SR);
    chain.setPreset(NORMAL);
    chain.setHandsFree({ enabled: true, threshold: cal.threshold, returnGain: cal.returnGain, delaySec: cal.delaySec });
    const parent = concat(talking(8, 6), silence(1.5));
    const { out } = runLoop(chain, parent, { delaySamples: DELAY, gain: returnGain });
    assert.equal(chain.tripped, null);
    assert.equal(peak(out, Math.round(9 * SR)), 0);
  }
});

test("raising the volume, changing mic, or picking a custom voice invalidates calibration", () => {
  const cal = { ok: true, volume: 0.5, micId: "a", presetWasCustom: false };
  const same = { volume: 0.5, micId: "a", presetBuiltIn: true };
  assert.ok(calibrationStillValid(cal, same));
  assert.ok(calibrationStillValid(cal, { ...same, volume: 0.3 }));
  assert.equal(calibrationStillValid(cal, { ...same, volume: 0.6 }), false);
  assert.equal(calibrationStillValid(cal, { ...same, micId: "b" }), false);
  assert.equal(calibrationStillValid(cal, { ...same, presetBuiltIn: false }), false);
  assert.equal(calibrationStillValid(null, same), false);
  assert.equal(calibrationStillValid({ ...cal, ok: false }, same), false);
});

test("hold-to-talk is unchanged when hands-free is off", () => {
  const chain = new VoiceChain(SR);
  chain.setPreset(NORMAL);
  const x = talking(2);
  assert.equal(peak(run(chain, x)), 0); // button up: silent
  chain.setTalk(true);
  const out = run(chain, x);
  assert.ok(rms(out) > 0.5 * rms(x));
  assert.equal(chain.latencySamples, chain.shifter.latencySamples); // no look-ahead added
});
