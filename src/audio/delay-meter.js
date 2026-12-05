// Measures the real delay from the app to the toy and back to the mic by
// playing clicks and listening for them. The capture is analysed in memory
// and thrown away.

import { makeClick, findClickDelays, describeDelay, CLICK_COUNT, CLICK_SPACING_SEC } from "./dsp/click-delay.js";

export async function measureDelay(engine) {
  const ctx = engine.ctx;
  const sr = ctx.sampleRate;
  const click = makeClick(sr);
  const buffer = ctx.createBuffer(1, click.length, sr);
  buffer.copyToChannel(click, 0);

  const lead = 0.4;
  const total = lead + CLICK_COUNT * CLICK_SPACING_SEC + 0.3;
  const capture = engine.captureMic(total);
  const first = ctx.currentTime + lead;
  const times = [];
  const level = new GainNode(ctx, { gain: 0.6 });
  level.connect(engine.output.bus);
  for (let k = 0; k < CLICK_COUNT; k++) {
    const t = first + k * CLICK_SPACING_SEC;
    const src = new AudioBufferSourceNode(ctx, { buffer });
    src.connect(level);
    src.start(t);
    times.push(t);
  }
  let result;
  try {
    const { startFrame, samples } = await capture;
    const starts = times.map((t) => Math.round(t * sr) - startFrame);
    result = findClickDelays(samples, sr, starts, click);
  } finally {
    setTimeout(() => level.disconnect(), 500);
  }

  const facts = engine.facts();
  if (!result.ok) {
    return {
      ok: false,
      text: "Could not hear the clicks. Hold the phone about 30 cm from the toy in a quiet room, check the toy's speaker is connected and not too quiet, then try again.",
      facts,
    };
  }
  const pathMs = result.medianSec * 1000;
  const totalMs = pathMs + engine.processingMs;
  return {
    ok: true,
    pathMs,
    processingMs: engine.processingMs,
    totalMs,
    heard: result.heard,
    text: describeDelay(totalMs),
    facts,
  };
}

// Signs, visible while the mic is open, that the phone switched to call mode.
export function callModeHint(facts) {
  const rates = [facts.contextRate, facts.trackRate];
  if (rates.some((r) => r === 8000 || r === 16000 || r === 24000)) {
    return "The phone is running audio at phone-call quality. The speaker has probably switched to call mode.";
  }
  return null;
}
