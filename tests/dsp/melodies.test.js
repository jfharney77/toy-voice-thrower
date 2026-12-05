import test from "node:test";
import assert from "node:assert/strict";
import { MELODIES } from "../../src/audio/sounds/melodies.js";
import { ANIMALS } from "../../src/audio/sounds/animals.js";
import { REACTIONS } from "../../src/audio/sounds/reactions.js";
import { noteToHz, tuneToEvents } from "../../src/audio/synth/sequencer.js";

test("note names map to the right frequencies", () => {
  assert.ok(Math.abs(noteToHz("A4") - 440) < 1e-9);
  assert.ok(Math.abs(noteToHz("C4") - 261.626) < 0.01);
  assert.ok(Math.abs(noteToHz("G3") - 195.998) < 0.01);
  assert.ok(Math.abs(noteToHz("C5") - 523.251) < 0.01);
  assert.ok(Math.abs(noteToHz("F#4") - 369.994) < 0.01);
  assert.throws(() => noteToHz("H9"));
});

test("Twinkle Twinkle plays the right opening notes in time", () => {
  const twinkle = MELODIES.find((m) => m.id === "twinkle");
  const { events } = tuneToEvents(twinkle);
  const want = ["C4", "C4", "G4", "G4", "A4", "A4", "G4"].map(noteToHz);
  assert.deepEqual(events.slice(0, 7).map((e) => e.hz), want);
  const beat = 60 / twinkle.tempo;
  assert.ok(Math.abs(events[6].t - 6 * beat) < 1e-9);
  assert.ok(Math.abs(events[7].t - 8 * beat) < 1e-9); // after the two-beat G
});

test("every melody is valid, in a child-friendly range, and of sensible length", () => {
  assert.equal(MELODIES.length, 6);
  for (const tune of MELODIES) {
    const { events, duration } = tuneToEvents(tune);
    assert.ok(events.length >= 15, tune.id);
    assert.ok(duration > 8 && duration < 60, `${tune.id} lasts ${duration.toFixed(1)} s`);
    for (const e of events) assert.ok(e.hz >= 190 && e.hz <= 700, `${tune.id} has a note at ${e.hz.toFixed(0)} Hz`);
    // Ends on its home note, C.
    const last = events[events.length - 1].hz;
    assert.ok(Math.abs(last - noteToHz("C4")) < 0.01, `${tune.id} ends on ${last.toFixed(1)} Hz`);
  }
});

test("there are 24 sounds with unique ids and declared durations", () => {
  const all = [...ANIMALS, ...REACTIONS];
  assert.equal(ANIMALS.length, 12);
  assert.equal(REACTIONS.length, 12);
  assert.equal(new Set([...all, ...MELODIES].map((s) => s.id)).size, all.length + MELODIES.length);
  for (const s of all) {
    assert.ok(s.dur > 0 && s.dur <= 2, s.id);
    assert.equal(typeof s.play, "function");
  }
});
