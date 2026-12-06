// Small settings store in localStorage. Everything stays on the phone.

const KEY = "vt.settings.v1";
const DEFAULTS = { volume: 0.35, micId: null, voiceId: "normal", setupDone: false, loudnessDone: false, micWanted: true, remoteOn: false, remoteCode: "", speakerCode: "" };

export function loadSettings(storage = globalThis.localStorage) {
  try {
    const data = JSON.parse(storage.getItem(KEY) || "{}");
    const out = { ...DEFAULTS };
    for (const k of Object.keys(DEFAULTS)) {
      if (typeof data[k] === typeof DEFAULTS[k] || (DEFAULTS[k] === null && (data[k] === null || typeof data[k] === "string"))) {
        out[k] = data[k];
      }
    }
    out.volume = Math.min(1, Math.max(0, out.volume));
    return out;
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings, storage = globalThis.localStorage) {
  try {
    storage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private mode or full storage: settings last for this visit only.
  }
}
