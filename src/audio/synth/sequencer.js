// Plays melodies with a soft music-box voice. Notes are queued a little
// ahead of time on the audio clock so timing stays steady.

import { MIN_ATTACK } from "./toolkit.js";

const SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function noteToHz(name) {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`Bad note name: ${name}`);
  const semis = SEMITONES[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (Number(m[3]) + 1) * 12;
  return 440 * Math.pow(2, (semis - 69) / 12);
}

// Flattens a tune into timed events: [{ t, dur, hz }], seconds from the start.
export function tuneToEvents(tune) {
  const beat = 60 / tune.tempo;
  const events = [];
  let t = 0;
  for (const [name, beats] of tune.notes) {
    if (name !== "R") events.push({ t, dur: beats * beat, hz: noteToHz(name) });
    t += beats * beat;
  }
  return { events, duration: t };
}

// One music-box note: a sine with two quiet overtones, soft attack, long decay.
export function musicBoxNote(ctx, dest, when, hz, dur, level = 0.3) {
  const amp = new GainNode(ctx, { gain: 0 });
  const ring = Math.min(1.6, dur * 1.6 + 0.3);
  amp.gain.setValueAtTime(0, when);
  amp.gain.linearRampToValueAtTime(level, when + MIN_ATTACK);
  amp.gain.setTargetAtTime(0, when + MIN_ATTACK, ring / 4);
  amp.connect(dest);
  const sources = [];
  for (const [mult, g] of [[1, 1], [2, 0.22], [3, 0.06]]) {
    const osc = new OscillatorNode(ctx, { type: "sine", frequency: hz * mult });
    const og = new GainNode(ctx, { gain: g });
    osc.connect(og).connect(amp);
    osc.start(when);
    osc.stop(when + ring + 0.05);
    sources.push(osc);
  }
  sources[0].onended = () => amp.disconnect();
  return sources;
}

// Schedules a whole tune at once. Used for offline rendering in tests.
export function scheduleTune(ctx, dest, tune, when) {
  const { events, duration } = tuneToEvents(tune);
  for (const e of events) musicBoxNote(ctx, dest, when + e.t, e.hz, e.dur);
  return duration;
}

export class Sequencer {
  constructor(ctx, dest, { onStart = null, onEnd = null } = {}) {
    this.ctx = ctx;
    this.out = new GainNode(ctx, { gain: 1 });
    this.out.connect(dest);
    this.onStart = onStart;
    this.onEnd = onEnd;
    this.current = null;
    this.scheduled = []; // { hz, t } for tests and UI
  }

  get playingId() {
    return this.current ? this.current.tune.id : null;
  }

  play(tune, onDone = null) {
    this.stop(0.03);
    const { events, duration } = tuneToEvents(tune);
    const start = this.ctx.currentTime + 0.06;
    const state = { tune, events, next: 0, start, sources: [], timer: 0, onDone };
    this.current = state;
    this.scheduled = [];
    this.out.gain.cancelScheduledValues(start);
    this.out.gain.setValueAtTime(1, this.ctx.currentTime);
    const pump = () => {
      if (this.current !== state) return;
      const horizon = this.ctx.currentTime + 0.15;
      while (state.next < events.length && start + events[state.next].t < horizon) {
        const e = events[state.next++];
        const srcs = musicBoxNote(this.ctx, this.out, start + e.t, e.hz, e.dur);
        this.scheduled.push({ hz: e.hz, t: e.t });
        for (const s of srcs) {
          if (this.onStart) this.onStart();
          s.addEventListener("ended", () => this.onEnd && this.onEnd());
          state.sources.push(s);
        }
      }
      if (this.ctx.currentTime > start + duration + 0.3) {
        clearInterval(state.timer);
        this.current = null;
        if (onDone) onDone();
      }
    };
    state.timer = setInterval(pump, 25);
    pump();
  }

  stop(fade = 0.08) {
    const state = this.current;
    if (!state) return;
    this.current = null;
    clearInterval(state.timer);
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(0, t + fade);
    for (const s of state.sources) {
      try {
        s.stop(t + fade + 0.01);
      } catch {}
    }
    // Restore the level for the next tune once the fade is over.
    this.out.gain.setValueAtTime(1, t + fade + 0.02);
    if (state.onDone) state.onDone();
  }
}
