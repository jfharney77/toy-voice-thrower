import test from "node:test";
import assert from "node:assert/strict";
import { noise, SR } from "../helpers/signals.js";
import { makeClick, findClickDelays, describeDelay, CLICK_COUNT, CLICK_SPACING_SEC } from "../../src/audio/dsp/click-delay.js";
import { assessRoute, pickPreferredMic, adviceFor } from "../../src/audio/route-check.js";
import { Biquad } from "../../src/audio/dsp/biquad.js";

function simulateCapture({ delaySec, level = 0.05, noiseAmp = 0.005, muffled = false, sr = SR }) {
  const click = makeClick(sr);
  const total = Math.round((0.3 + CLICK_COUNT * CLICK_SPACING_SEC + 0.7) * sr);
  const capture = noise(total / sr, noiseAmp, 5, sr);
  const starts = [];
  for (let k = 0; k < CLICK_COUNT; k++) {
    const start = Math.round((0.3 + k * CLICK_SPACING_SEC) * sr);
    starts.push(start);
    const at = start + Math.round(delaySec * sr);
    for (let i = 0; i < click.length; i++) capture[at + i] += level * click[i];
    // A quieter wall reflection 12 ms later.
    for (let i = 0; i < click.length; i++) capture[at + Math.round(0.012 * sr) + i] += 0.3 * level * click[i];
  }
  if (muffled) new Biquad().bandpass(sr, 1500, 0.7).process(capture);
  return { capture, starts, click };
}

test("delay meter reports a known 180 ms path within 5 ms", () => {
  const { capture, starts, click } = simulateCapture({ delaySec: 0.18 });
  const r = findClickDelays(capture, SR, starts, click);
  assert.ok(r.ok);
  assert.ok(Math.abs(r.medianSec - 0.18) < 0.005, `measured ${r.medianSec}`);
});

test("delay meter works across the plausible range and through a muffled speaker", () => {
  for (const delaySec of [0.02, 0.11, 0.3, 0.45]) {
    for (const muffled of [false, true]) {
      const { capture, starts, click } = simulateCapture({ delaySec, muffled });
      const r = findClickDelays(capture, SR, starts, click);
      assert.ok(r.ok, `${delaySec} muffled=${muffled}`);
      assert.ok(Math.abs(r.medianSec - delaySec) < 0.005, `${delaySec}: measured ${r.medianSec}`);
    }
  }
});

test("delay meter says it could not hear the clicks instead of guessing", () => {
  const { capture, starts, click } = simulateCapture({ delaySec: 0.2, level: 0 });
  const r = findClickDelays(capture, SR, starts, click);
  assert.equal(r.ok, false);
  assert.equal(r.medianSec, null);
  const faint = simulateCapture({ delaySec: 0.2, level: 0.0005, noiseAmp: 0.02 });
  assert.equal(findClickDelays(faint.capture, SR, faint.starts, faint.click).ok, false);
});

test("delay is described in plain words against the 250 ms target", () => {
  assert.match(describeDelay(180), /feel live/);
  assert.match(describeDelay(310), /About 310 ms.*slightly behind/);
  assert.match(describeDelay(520), /noticeably behind/);
});

test("route check: a 16 kHz input raises the call-mode warning", () => {
  const r = assessRoute({ contextRate: 48000, trackRate: 16000, micLabel: "iPhone Microphone" });
  assert.equal(r.callModeSuspected, true);
  assert.ok(r.warnings.some((w) => w.code === "call-mode"));
  assert.ok(adviceFor(r).length > 0);
});

test("route check: a Bluetooth microphone is flagged", () => {
  for (const micLabel of ["JBL Go 3 Hands-Free", "Bluetooth headset", "AirPods"]) {
    const r = assessRoute({ contextRate: 48000, trackRate: 48000, micLabel });
    assert.ok(r.bluetoothMic, micLabel);
  }
});

test("route check: a clean setup has no warnings, and answers count", () => {
  const clean = { contextRate: 48000, trackRate: 48000, micLabel: "Built-in Microphone",
    granted: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } };
  assert.ok(assessRoute({ ...clean, answers: { fromToy: true, muffled: false } }).ok);
  assert.ok(assessRoute({ ...clean, answers: { fromToy: true, muffled: true } }).callModeSuspected);
  assert.ok(assessRoute({ ...clean, answers: { fromToy: false } }).warnings.some((w) => w.code === "not-toy"));
  assert.ok(assessRoute({ ...clean, granted: { echoCancellation: true } }).warnings.some((w) => w.code === "processing"));
});

test("mic choice: remembered, then built-in, then anything not Bluetooth", () => {
  const devices = [
    { deviceId: "bt", label: "Tiny Speaker Hands-Free" },
    { deviceId: "usb", label: "USB Audio" },
    { deviceId: "phone", label: "Built-in Microphone" },
  ];
  assert.equal(pickPreferredMic(devices, "usb"), "usb");
  assert.equal(pickPreferredMic(devices, "gone"), "phone");
  assert.equal(pickPreferredMic(devices.slice(0, 2)), "usb");
  assert.equal(pickPreferredMic([devices[0]]), null);
  assert.equal(pickPreferredMic([]), null);
});
