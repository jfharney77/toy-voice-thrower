// Microphone access: asking for it with processing turned off, listing
// inputs, and reporting what the browser actually granted.

import { MIC_CONSTRAINTS, pickPreferredMic } from "./route-check.js";

export function micSupported() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

export async function listMics() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
  const all = await navigator.mediaDevices.enumerateDevices();
  return all.filter((d) => d.kind === "audioinput").map((d) => ({ deviceId: d.deviceId, label: d.label || "" }));
}

// Opens the microphone. Returns { stream, track, facts }.
export async function openMic(deviceId = null) {
  const audio = { ...MIC_CONSTRAINTS };
  if (deviceId) audio.deviceId = { exact: deviceId };
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio });
  } catch (err) {
    // The remembered device may be gone; fall back to the default once.
    if (deviceId && (err.name === "OverconstrainedError" || err.name === "NotFoundError")) {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { ...MIC_CONSTRAINTS } });
    } else throw err;
  }
  const track = stream.getAudioTracks()[0];
  const s = track.getSettings ? track.getSettings() : {};
  return {
    stream,
    track,
    facts: {
      micLabel: track.label || "",
      micId: s.deviceId || deviceId || null,
      trackRate: s.sampleRate || null,
      granted: {
        echoCancellation: s.echoCancellation,
        noiseSuppression: s.noiseSuppression,
        autoGainControl: s.autoGainControl,
      },
    },
  };
}

export async function preferredMicId(rememberedId) {
  return pickPreferredMic(await listMics(), rememberedId);
}

export function micErrorMessage(err) {
  const name = err && err.name;
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "The microphone is blocked. Allow it for this page in your browser's site settings, then try again. Sounds from the soundboard still work without it.";
  }
  if (name === "NotFoundError") return "No microphone was found on this device.";
  if (name === "NotReadableError") return "Another app is using the microphone. Close it and try again.";
  return "The microphone could not be started. Try again.";
}
