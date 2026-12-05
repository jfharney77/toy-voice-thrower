// Voice presets: the built-in library, validation, and storage of custom
// voices and favourites. No Web Audio in here, so it runs in Node tests too.

export const TONE_LOW_HZ = 250;
export const TONE_HIGH_HZ = 3500;

const v = (id, name, emoji, parts) => ({
  id, name, emoji, builtIn: true,
  shifter: { pitchRatio: 1, formantRatio: 1, mode: "granular" },
  ring: null, vibrato: null, crush: null, whisper: null, tone: null, space: null,
  gainDb: 0,
  ...parts,
});

// gainDb values come from `npm run calibrate`, which measures every preset on
// the same speech-like signal and trims it to match Normal.
export const BUILT_IN = [
  v("normal", "Normal", "🙂", {}),
  v("mouse", "Mouse", "🐭", {
    shifter: { pitchRatio: 1.75, formantRatio: 1, mode: "granular" },
    tone: { lowShelfDb: -4, highShelfDb: 2, peakHz: 1000, peakDb: 0 },
    gainDb: -0.8,
  }),
  v("bear", "Bear", "🐻", {
    shifter: { pitchRatio: 0.72, formantRatio: 0.82, mode: "psola" },
    tone: { lowShelfDb: 4, highShelfDb: -3, peakHz: 1000, peakDb: 0 },
    gainDb: 1.1,
  }),
  v("robot", "Robot", "🤖", {
    ring: { hz: 55, mix: 0.85 },
    crush: { rateHz: 11000, bits: 8, mix: 0.6 },
    gainDb: 4.5,
  }),
  v("giant", "Giant", "🗿", {
    shifter: { pitchRatio: 0.6, formantRatio: 0.7, mode: "psola" },
    tone: { lowShelfDb: 5, highShelfDb: -4, peakHz: 1000, peakDb: 0 },
    space: { delayMs: 90, feedback: 0.25, mix: 0.15 },
    gainDb: 1.1,
  }),
  v("fairy", "Fairy", "🧚", {
    shifter: { pitchRatio: 1.6, formantRatio: 1.25, mode: "psola" },
    vibrato: { rateHz: 6, depthMs: 0.5 },
    tone: { lowShelfDb: -3, highShelfDb: 3, peakHz: 1000, peakDb: 0 },
    space: { delayMs: 60, feedback: 0.3, mix: 0.12 },
    gainDb: 0.2,
  }),
  v("dragon", "Dragon", "🐲", {
    shifter: { pitchRatio: 0.65, formantRatio: 0.75, mode: "psola" },
    ring: { hz: 32, mix: 0.4 },
    tone: { lowShelfDb: 3, highShelfDb: -2, peakHz: 1000, peakDb: 0 },
    gainDb: 4.7,
  }),
  v("kitten", "Kitten", "🐱", {
    shifter: { pitchRatio: 1.5, formantRatio: 1.35, mode: "psola" },
    gainDb: 1.5,
  }),
  v("puppy", "Puppy", "🐶", {
    shifter: { pitchRatio: 1.3, formantRatio: 1.15, mode: "psola" },
    gainDb: 1.7,
  }),
  v("wizard", "Old Wizard", "🧙", {
    shifter: { pitchRatio: 0.85, formantRatio: 0.95, mode: "psola" },
    vibrato: { rateHz: 5.5, depthMs: 1.2 },
    tone: { lowShelfDb: 1, highShelfDb: -3, peakHz: 1000, peakDb: 0 },
    gainDb: 1.8,
  }),
  v("baby", "Baby", "👶", {
    shifter: { pitchRatio: 1.45, formantRatio: 1.3, mode: "psola" },
    tone: { lowShelfDb: -2, highShelfDb: 0, peakHz: 1000, peakDb: 0 },
    gainDb: 1.9,
  }),
  v("alien", "Alien", "👽", {
    shifter: { pitchRatio: 1.2, formantRatio: 1, mode: "granular" },
    ring: { hz: 140, mix: 0.6 },
    vibrato: { rateHz: 9, depthMs: 0.8 },
    gainDb: 4.9,
  }),
  v("ghost", "Ghost", "👻", {
    shifter: { pitchRatio: 0.9, formantRatio: 1, mode: "granular" },
    vibrato: { rateHz: 4, depthMs: 2.5 },
    whisper: { mix: 0.45 },
    space: { delayMs: 140, feedback: 0.4, mix: 0.25 },
    gainDb: 2.4,
  }),
  v("monster", "Monster", "👹", {
    shifter: { pitchRatio: 0.6, formantRatio: 1, mode: "granular" },
    ring: { hz: 40, mix: 0.3 },
    tone: { lowShelfDb: 3, highShelfDb: -3, peakHz: 1000, peakDb: 0 },
    gainDb: 2.5,
  }),
  v("pirate", "Pirate", "🏴‍☠️", {
    shifter: { pitchRatio: 0.8, formantRatio: 0.9, mode: "psola" },
    ring: { hz: 26, mix: 0.2 },
    tone: { lowShelfDb: 3, highShelfDb: -1, peakHz: 1000, peakDb: 0 },
    gainDb: 3.4,
  }),
  v("duck", "Duck", "🦆", {
    shifter: { pitchRatio: 1.35, formantRatio: 1.7, mode: "psola" },
    tone: { lowShelfDb: -6, highShelfDb: 0, peakHz: 1800, peakDb: 5 },
    gainDb: -0.4,
  }),
  v("toy-robot", "Toy Robot", "🦾", {
    shifter: { pitchRatio: 1.25, formantRatio: 1, mode: "granular" },
    ring: { hz: 90, mix: 0.5 },
    crush: { rateHz: 6000, bits: 6, mix: 1 },
    gainDb: 4.3,
  }),
  v("walkie", "Walkie-Talkie", "📻", {
    crush: { rateHz: 8000, bits: 8, mix: 1 },
    tone: { lowShelfDb: -12, highShelfDb: -9, peakHz: 1800, peakDb: 6 },
    gainDb: -1.0,
  }),
  v("whisper", "Whisper", "🤫", {
    whisper: { mix: 0.85 },
    gainDb: -0.3,
  }),
  v("cave", "Echo Cave", "🕳️", {
    shifter: { pitchRatio: 0.95, formantRatio: 1, mode: "granular" },
    space: { delayMs: 180, feedback: 0.45, mix: 0.3 },
    gainDb: 0,
  }),
];

export const DEFAULT_FAVOURITES = ["normal", "mouse", "bear", "robot"];
export const MAX_FAVOURITES = 6;
export const STORAGE_KEY = "vt.presets.v1";

// Allowed ranges. Every slider in the designer and every imported value is
// held to these, so no setting can produce painful output on its own.
export const RANGES = {
  shifter: { pitchRatio: [0.5, 2], formantRatio: [0.5, 2] },
  ring: { hz: [20, 300], mix: [0, 1] },
  vibrato: { rateHz: [2, 12], depthMs: [0, 5] },
  crush: { rateHz: [2000, 24000], bits: [4, 16], mix: [0, 1] },
  whisper: { mix: [0, 1] },
  tone: { lowShelfDb: [-12, 12], highShelfDb: [-12, 12], peakHz: [300, 4000], peakDb: [-12, 12] },
  space: { delayMs: [20, 400], feedback: [0, 0.7], mix: [0, 0.5] },
  gainDb: [-12, 12],
};

const inRange = (x, [lo, hi]) => typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi;

// Returns a clean copy of a preset, or throws with a plain-language reason.
export function validatePreset(p) {
  if (!p || typeof p !== "object" || Array.isArray(p)) throw new Error("Not a voice.");
  const out = {
    id: String(p.id || ""),
    name: String(p.name || "").trim().slice(0, 24),
    emoji: String(p.emoji || "🎭").slice(0, 8),
    builtIn: false,
  };
  if (!/^[a-z0-9-]{1,40}$/.test(out.id)) throw new Error("The voice has a bad id.");
  if (!out.name) throw new Error("The voice needs a name.");
  for (const stage of ["shifter", "ring", "vibrato", "crush", "whisper", "tone", "space"]) {
    const src = p[stage];
    if (src === null || src === undefined) {
      if (stage === "shifter") throw new Error("The voice is missing its pitch settings.");
      out[stage] = null;
      continue;
    }
    if (typeof src !== "object") throw new Error(`The ${stage} settings are not valid.`);
    const clean = {};
    for (const [key, range] of Object.entries(RANGES[stage])) {
      if (!inRange(src[key], range)) throw new Error(`The ${stage} ${key} value is out of range.`);
      clean[key] = src[key];
    }
    if (stage === "shifter") {
      if (src.mode !== "granular" && src.mode !== "psola") throw new Error("The pitch mode is not valid.");
      clean.mode = src.mode;
    }
    out[stage] = clean;
  }
  const gainDb = p.gainDb === undefined ? 0 : p.gainDb;
  if (!inRange(gainDb, RANGES.gainDb)) throw new Error("The level trim is out of range.");
  out.gainDb = gainDb;
  return out;
}

const toBase64 = (s) =>
  typeof btoa === "function" ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, "utf8").toString("base64");
const fromBase64 = (s) =>
  typeof atob === "function" ? decodeURIComponent(escape(atob(s))) : Buffer.from(s, "base64").toString("utf8");

export function exportPreset(p) {
  const { builtIn, ...rest } = validatePreset({ ...p, id: p.id || "voice" });
  return "VT1:" + toBase64(JSON.stringify(rest));
}

export function importPreset(code) {
  const text = String(code || "").trim();
  if (!text.startsWith("VT1:")) throw new Error("That is not a voice code.");
  let data;
  try {
    data = JSON.parse(fromBase64(text.slice(4)));
  } catch {
    throw new Error("That voice code is damaged.");
  }
  return validatePreset(data);
}

// Library: built-ins plus custom voices and favourites kept in storage.
export class VoiceLibrary {
  constructor(storage = null) {
    this.storage = storage;
    this.custom = [];
    this.favourites = [...DEFAULT_FAVOURITES];
    this.load();
  }

  load() {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      const custom = [];
      for (const p of Array.isArray(data.custom) ? data.custom : []) {
        try {
          custom.push(validatePreset(p));
        } catch {
          // Drop anything that no longer validates.
        }
      }
      this.custom = custom;
      if (Array.isArray(data.favourites)) {
        const favs = data.favourites.filter((id) => this.get(id)).slice(0, MAX_FAVOURITES);
        if (favs.length) this.favourites = favs;
      }
    } catch {
      this.custom = [];
      this.favourites = [...DEFAULT_FAVOURITES];
    }
  }

  save() {
    if (!this.storage) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify({ custom: this.custom, favourites: this.favourites }));
    } catch {
      // Storage full or blocked: the voice still works for this visit.
    }
  }

  all() {
    return [...BUILT_IN, ...this.custom];
  }

  get(id) {
    return BUILT_IN.find((p) => p.id === id) || this.custom.find((p) => p.id === id) || null;
  }

  isFavourite(id) {
    return this.favourites.includes(id);
  }

  toggleFavourite(id) {
    if (this.isFavourite(id)) {
      if (this.favourites.length > 1) this.favourites = this.favourites.filter((f) => f !== id);
    } else if (this.favourites.length < MAX_FAVOURITES) {
      this.favourites.push(id);
    } else {
      return false;
    }
    this.save();
    return true;
  }

  newId() {
    let id;
    do id = "my-" + Math.random().toString(36).slice(2, 8);
    while (this.get(id));
    return id;
  }

  // Add a new custom voice or replace one with the same id.
  put(preset) {
    const clean = validatePreset(preset);
    if (BUILT_IN.some((p) => p.id === clean.id)) throw new Error("Built-in voices cannot be replaced.");
    const i = this.custom.findIndex((p) => p.id === clean.id);
    if (i >= 0) this.custom[i] = clean;
    else this.custom.push(clean);
    this.save();
    return clean;
  }

  remove(id) {
    this.custom = this.custom.filter((p) => p.id !== id);
    this.favourites = this.favourites.filter((f) => f !== id);
    if (!this.favourites.length) this.favourites = [...DEFAULT_FAVOURITES];
    this.save();
  }
}
