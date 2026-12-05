// Renders a preset the way the app does, without a browser: the worklet chain
// followed by pure copies of the native tone filters. The echo stage is left
// out; it is a small part of the level.

import { VoiceChain } from "../../src/audio/dsp/voice-chain.js";
import { Biquad } from "../../src/audio/dsp/biquad.js";
import { TONE_LOW_HZ, TONE_HIGH_HZ } from "../../src/audio/voices.js";
import { run, SR } from "./signals.js";

export function renderPreset(preset, input, { ignoreGain = false } = {}) {
  const chain = new VoiceChain(SR);
  chain.setPreset(ignoreGain ? { ...preset, gainDb: 0 } : preset);
  chain.setTalk(true);
  const out = run(chain, input);
  if (preset.tone) {
    new Biquad().lowShelf(SR, TONE_LOW_HZ, preset.tone.lowShelfDb).process(out);
    new Biquad().peaking(SR, preset.tone.peakHz, 1, preset.tone.peakDb).process(out);
    new Biquad().highShelf(SR, TONE_HIGH_HZ, preset.tone.highShelfDb).process(out);
  }
  return out;
}
