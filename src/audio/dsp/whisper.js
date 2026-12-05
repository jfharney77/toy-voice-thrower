// Whisper: replace some of the voice with noise that follows its loudness.

export class Whisper {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.mixTarget = 0;
    this.mix = 0;
    this.env = 0;
    this.attack = 1 - Math.exp(-1 / (0.005 * sampleRate));
    this.release = 1 - Math.exp(-1 / (0.05 * sampleRate));
    this.coef = 1 - Math.exp(-1 / (0.01 * sampleRate));
    this.seed = 0x9e3779b9;
    this.prevNoise = 0;
  }

  setParams(p) {
    this.mixTarget = p ? p.mix : 0;
  }

  get active() {
    return this.mixTarget > 0 || this.mix > 1e-4;
  }

  process(buf, n) {
    if (!this.active) {
      this.mix = 0;
      this.env = 0;
      return;
    }
    let { env, mix, seed, prevNoise } = this;
    for (let i = 0; i < n; i++) {
      mix += (this.mixTarget - mix) * this.coef;
      const x = buf[i];
      const a = Math.abs(x);
      env += (a - env) * (a > env ? this.attack : this.release);
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      const white = (seed >>> 0) / 2147483648 - 1;
      // First difference tilts the noise toward the breathy high end.
      const breath = white - 0.6 * prevNoise;
      prevNoise = white;
      buf[i] = x * (1 - mix) + breath * env * 1.2 * mix;
    }
    this.env = env < 1e-12 ? 0 : env;
    this.mix = mix;
    this.seed = seed;
    this.prevNoise = prevNoise;
  }
}
