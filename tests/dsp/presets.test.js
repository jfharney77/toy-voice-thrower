import test from "node:test";
import assert from "node:assert/strict";
import { speechLike, sine, run, SR } from "../helpers/signals.js";
import { rms, peak, db, maxJump, allFinite } from "../helpers/analysis.js";
import { renderPreset } from "../helpers/preset-render.js";
import { VoiceChain } from "../../src/audio/dsp/voice-chain.js";
import {
  BUILT_IN, DEFAULT_FAVOURITES, STORAGE_KEY, VoiceLibrary, validatePreset, exportPreset, importPreset,
} from "../../src/audio/voices.js";

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};

const reference = speechLike(6, 0.4, 3);

test("there are about twenty built-in voices with unique ids", () => {
  assert.ok(BUILT_IN.length >= 20);
  assert.equal(new Set(BUILT_IN.map((p) => p.id)).size, BUILT_IN.length);
});

test("the four voices from the brief are the default favourites", () => {
  assert.deepEqual(DEFAULT_FAVOURITES, ["normal", "mouse", "bear", "robot"]);
  assert.deepEqual(new VoiceLibrary(memoryStorage()).favourites, DEFAULT_FAVOURITES);
});

test("every built-in preset validates", () => {
  for (const p of BUILT_IN) assert.doesNotThrow(() => validatePreset(p), p.id);
});

test("every built-in preset is audible, finite, unclipped and within 3 dB of Normal", () => {
  const ref = db(rms(renderPreset(BUILT_IN[0], reference), SR));
  for (const p of BUILT_IN) {
    const out = renderPreset(p, reference);
    assert.ok(allFinite(out), p.id);
    const level = db(rms(out, SR));
    assert.ok(level > -40, `${p.id} is nearly silent (${level.toFixed(1)} dB)`);
    assert.ok(Math.abs(level - ref) <= 3, `${p.id} is ${(level - ref).toFixed(1)} dB from Normal`);
    assert.ok(peak(out) < 1, `${p.id} peaks at ${peak(out).toFixed(2)}`);
  }
});

// Whisper is noise and the bit crusher is a staircase: both have large
// sample-to-sample steps by design, so they are judged against their own
// steady state instead of a fixed limit.
const rough = (p) => !!(p.whisper || p.crush);

function visit(order) {
  const chain = new VoiceChain(SR);
  chain.setPreset(BUILT_IN[0]);
  chain.setTalk(true);
  const seg = Math.floor((0.5 * SR) / 128) * 128;
  const input = sine(180, (seg * (order.length + 1)) / SR, 0.25);
  const out = new Float32Array(input.length);
  for (let i = 0, k = 0; i < input.length; i += 128) {
    if (i > 0 && i % seg === 0 && k < order.length) chain.setPreset(order[k++]);
    chain.process(input.subarray(i, i + 128), out.subarray(i, i + 128), 128);
  }
  return { out, seg };
}

test("switching between presets while talking does not click", () => {
  const smooth = BUILT_IN.filter((p) => !rough(p)).sort((a, b) => a.id.localeCompare(b.id));
  const { out } = visit([...smooth, ...smooth.reverse()]);
  assert.ok(allFinite(out));
  assert.ok(maxJump(out) < 0.1, `largest jump ${maxJump(out).toFixed(3)}`);
});

test("switching to and from noisy presets adds nothing beyond their own texture", () => {
  const order = [...BUILT_IN].sort((a, b) => a.id.localeCompare(b.id));
  const { out, seg } = visit(order);
  assert.ok(allFinite(out));
  const settle = Math.round(0.15 * SR);
  const steady = [BUILT_IN[0], ...order].map((_, i) => maxJump(out, i * seg + settle, (i + 1) * seg));
  for (let i = 1; i < steady.length; i++) {
    const transition = maxJump(out, i * seg, i * seg + settle);
    const allowed = 1.3 * Math.max(steady[i - 1], steady[i]) + 0.02;
    assert.ok(transition <= allowed, `into ${order[i - 1].id}: ${transition.toFixed(3)} > ${allowed.toFixed(3)}`);
  }
});

test("a custom preset survives storage and an export/import round trip", () => {
  const storage = memoryStorage();
  const lib = new VoiceLibrary(storage);
  const mine = lib.put({
    ...BUILT_IN.find((p) => p.id === "fairy"), id: lib.newId(), name: "Sparkle", emoji: "✨",
  });
  lib.toggleFavourite(mine.id);
  const again = new VoiceLibrary(storage);
  assert.deepEqual(again.get(mine.id), mine);
  assert.ok(again.isFavourite(mine.id));
  assert.deepEqual(importPreset(exportPreset(mine)), mine);
});

test("malformed or out-of-range imports are rejected and change nothing", () => {
  const storage = memoryStorage();
  const lib = new VoiceLibrary(storage);
  const before = JSON.stringify(lib.all());
  const bad = [
    "", "hello", "VT1:not-base64!!", "VT1:" + Buffer.from("{").toString("base64"),
    "VT1:" + Buffer.from(JSON.stringify({ id: "x", name: "X", shifter: { pitchRatio: 9, formantRatio: 1, mode: "psola" } })).toString("base64"),
    "VT1:" + Buffer.from(JSON.stringify({ id: "x", name: "X", shifter: { pitchRatio: 1, formantRatio: 1, mode: "evil" } })).toString("base64"),
    "VT1:" + Buffer.from(JSON.stringify({ id: "x", name: "X", shifter: { pitchRatio: 1, formantRatio: 1, mode: "psola" }, space: { delayMs: 100, feedback: 0.99, mix: 0.2 } })).toString("base64"),
    "VT1:" + Buffer.from(JSON.stringify({ id: "x", name: "X", shifter: { pitchRatio: 1, formantRatio: 1, mode: "psola" }, gainDb: 40 })).toString("base64"),
    "VT1:" + Buffer.from(JSON.stringify({ id: "<script>", name: "X", shifter: { pitchRatio: 1, formantRatio: 1, mode: "psola" } })).toString("base64"),
  ];
  for (const code of bad) assert.throws(() => lib.put(importPreset(code)), Error, code);
  assert.equal(JSON.stringify(lib.all()), before);
  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test("built-in voices cannot be overwritten, and corrupt storage resets cleanly", () => {
  const lib = new VoiceLibrary(memoryStorage());
  assert.throws(() => lib.put({ ...BUILT_IN[1], name: "Hacked" }));
  const storage = memoryStorage();
  storage.setItem(STORAGE_KEY, "{not json");
  const lib2 = new VoiceLibrary(storage);
  assert.equal(lib2.custom.length, 0);
  assert.deepEqual(lib2.favourites, DEFAULT_FAVOURITES);
});

test("releasing Talk silences the output within 50 ms; pressing brings it back", () => {
  const chain = new VoiceChain(SR);
  chain.setPreset(BUILT_IN.find((p) => p.id === "bear"));
  chain.setTalk(true);
  const x = sine(150, 1, 0.3);
  const a = run(chain, x);
  assert.ok(rms(a, SR / 2) > 0.05);
  chain.setTalk(false);
  const b = run(chain, x);
  assert.equal(peak(b, Math.round(0.05 * SR)), 0);
  chain.setTalk(true);
  const c = run(chain, x);
  assert.ok(rms(c, SR / 2) > 0.05);
  assert.ok(maxJump(c) < 0.1);
});
