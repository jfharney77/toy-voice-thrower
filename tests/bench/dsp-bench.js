// Times the voice chain per 128-frame render quantum for every preset, and
// the limiter. Fails if any is over budget on this machine. Phones are
// several times slower, so the budget is a small share of the 2.67 ms quantum.

import { VoiceChain } from "../../src/audio/dsp/voice-chain.js";
import { Limiter } from "../../src/audio/dsp/limiter.js";
import { BUILT_IN } from "../../src/audio/voices.js";
import { speechLike, SR } from "../helpers/signals.js";

const QUANTUM_MS = (128 / SR) * 1000;
const BUDGET = 0.06; // 6% of a quantum here leaves room for a phone 4x slower at 25%
const input = speechLike(4, 0.4, 3);
const out = new Float32Array(128);
let failed = false;

function time(label, proc) {
  for (let pass = 0; pass < 2; pass++) {
    const t0 = performance.now();
    let blocks = 0;
    for (let i = 0; i + 128 <= input.length; i += 128, blocks++) proc.process(input.subarray(i, i + 128), out, 128);
    const per = (performance.now() - t0) / blocks;
    if (pass === 1) {
      const share = per / QUANTUM_MS;
      const over = share > BUDGET;
      failed ||= over;
      console.log(`${label.padEnd(22)} ${(per * 1000).toFixed(1).padStart(6)} µs/block  ${(share * 100).toFixed(1).padStart(5)}% of a quantum${over ? "  OVER BUDGET" : ""}`);
    }
  }
}

for (const p of BUILT_IN) {
  const chain = new VoiceChain(SR);
  chain.setPreset(p);
  chain.setTalk(true);
  time(p.id, chain);
}
{
  const chain = new VoiceChain(SR);
  chain.setPreset(BUILT_IN.find((p) => p.id === "bear"));
  chain.setHandsFree({ enabled: true, threshold: 0.02, returnGain: 0.1, delaySec: 0.2 });
  time("bear + hands-free", chain);
}
time("limiter", new Limiter(SR));
process.exit(failed ? 1 : 0);
