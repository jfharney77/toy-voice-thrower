// Plays soundboard sounds into the output bus (before the volume control
// and limiter), and keeps count of what is still sounding.

import { Kit } from "./synth/toolkit.js";
import { Sequencer } from "./synth/sequencer.js";
import { ANIMALS } from "./sounds/animals.js";
import { REACTIONS } from "./sounds/reactions.js";
import { MELODIES } from "./sounds/melodies.js";

export const GROUPS = [
  { id: "animals", name: "Animals", sounds: ANIMALS },
  { id: "reactions", name: "Reactions", sounds: REACTIONS },
  { id: "songs", name: "Songs", sounds: MELODIES },
];

export const ALL_SOUNDS = [...ANIMALS, ...REACTIONS];

// Level every sound is trimmed to stay under, before the volume control.
// A normal speaking voice into the mic peaks around here too.
export const SOUND_PEAK_MAX = 0.5;
// Overall trim applied on top of each sound's own `gain`.
export const SOUND_TRIM = 0.4;

// Renders one sound into any context (live or offline). Returns its Kit.
export function renderSound(ctx, dest, sound, when, opts = {}) {
  const trim = new GainNode(ctx, { gain: sound.gain * SOUND_TRIM });
  trim.connect(dest);
  const kit = new Kit(ctx, trim, when, opts);
  sound.play(kit);
  kit.trim = trim;
  return kit;
}

export class Soundboard {
  constructor(ctx, dest) {
    this.ctx = ctx;
    this.out = new GainNode(ctx, { gain: 1 });
    this.out.connect(dest);
    this.active = 0; // sources currently alive
    this.playing = new Map(); // sound id -> kit
    const track = { onStart: () => this.active++, onEnd: () => this.active-- };
    this.track = track;
    this.sequencer = new Sequencer(ctx, this.out, track);
    this.onChange = null;
  }

  isPlaying(id) {
    return this.playing.has(id) || this.sequencer.playingId === id;
  }

  play(sound) {
    this._unduck();
    const when = this.ctx.currentTime + 0.02;
    const kit = renderSound(this.ctx, this.out, sound, when, this.track);
    this.playing.set(sound.id, kit);
    this._changed();
    setTimeout(() => {
      if (this.playing.get(sound.id) === kit) {
        this.playing.delete(sound.id);
        this._changed();
      }
      kit.trim.disconnect();
    }, (kit.end + 0.15) * 1000);
  }

  // Tapping a tune that is playing stops it.
  toggleMelody(tune) {
    this._unduck();
    if (this.sequencer.playingId === tune.id) this.sequencer.stop();
    else this.sequencer.play(tune, () => this._changed());
    this._changed();
  }

  // Talk takes priority: fade everything out quickly.
  duck() {
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(0, t + 0.05);
    this.sequencer.stop(0.05);
    for (const kit of this.playing.values()) kit.stop(t + 0.06);
    this.playing.clear();
    this._changed();
  }

  _unduck() {
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(1, t);
  }

  _changed() {
    if (this.onChange) this.onChange();
  }
}
