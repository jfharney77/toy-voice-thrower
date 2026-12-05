// Feeds a processor's output back into its input through a delay, a gain and
// an optional filter, the way a toy speaker near the phone's mic does.

export function runLoop(proc, parent, { delaySamples, gain, filter = null, block = 128, onBlock = null }) {
  const n = parent.length;
  const out = new Float32Array(n);
  const mic = new Float32Array(n);
  const ret = new Float32Array(block);
  if (delaySamples < block) throw new Error("loop delay must be at least one block");
  for (let i = 0; i < n; i += block) {
    const len = Math.min(block, n - i);
    for (let k = 0; k < len; k++) {
      const j = i + k - delaySamples;
      ret[k] = j >= 0 ? out[j] : 0;
    }
    if (filter) filter.process(ret, len);
    for (let k = 0; k < len; k++) mic[i + k] = parent[i + k] + gain * ret[k];
    proc.process(mic.subarray(i, i + len), out.subarray(i, i + len), len);
    if (onBlock) onBlock(i + len, proc);
  }
  return { out, mic };
}
