// Power-of-two circular delay line with fractional (linear-interpolated) reads.

export function nextPow2(n) {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

export class DelayLine {
  constructor(minSize) {
    this.size = nextPow2(Math.max(4, minSize));
    this.mask = this.size - 1;
    this.buf = new Float32Array(this.size);
    this.w = 0;
  }

  reset() {
    this.buf.fill(0);
    this.w = 0;
  }

  write(x) {
    this.buf[this.w] = x;
    this.w = (this.w + 1) & this.mask;
  }

  // Sample written `delay` writes ago; delay 0 is the most recent write.
  read(delay) {
    const pos = this.w - 1 - delay;
    const i0 = Math.floor(pos);
    const frac = pos - i0;
    const a = this.buf[i0 & this.mask];
    const b = this.buf[(i0 + 1) & this.mask];
    return a + (b - a) * frac;
  }

  readInt(delay) {
    return this.buf[(this.w - 1 - delay) & this.mask];
  }
}
