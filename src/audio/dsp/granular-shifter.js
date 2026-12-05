// Mode A: delay-line pitch shifter. One tap reads a circular buffer at a
// changing delay, which resamples the sound (formants move with pitch). When
// the delay drifts too far from its centre the tap jumps back, with a short
// crossfade. On voiced sound the jump is a whole number of pitch periods, so
// the splice is in phase and inaudible. At ratio 1 it is a clean delayed copy.

import { DelayLine } from "./ring-buffer.js";
import { PitchDetector } from "./pitch-detector.js";

export class GranularShifter {
  constructor(sampleRate, { centreMs = 14, jumpMs = 12, fadeMs = 4 } = {}) {
    this.sampleRate = sampleRate;
    this.centre = Math.round((sampleRate * centreMs) / 1000);
    this.jump0 = Math.round((sampleRate * jumpMs) / 1000);
    this.fadeLen = Math.round((sampleRate * fadeMs) / 1000);
    this.line = new DelayLine(4 * this.centre);
    this.det = new PitchDetector(sampleRate);
    this.ratio = 1;
    this.wetStep = 1 / (0.01 * sampleRate);
    this.reset();
  }

  get latencySamples() {
    return this.centre;
  }

  reset() {
    this.line.reset();
    this.det.reset();
    this.delay = this.centre;
    this.oldDelay = this.centre;
    this.fade = 0; // samples left in the current crossfade
    this.fadeVoiced = false;
    this.halfJump = this.jump0 / 2;
    this.wet = Math.abs(this.ratio - 1) > 1e-3 ? 1 : 0;
  }

  setRatios(pitchRatio) {
    this.ratio = pitchRatio;
  }

  _splice(direction) {
    const det = this.det;
    let jump = this.jump0;
    this.fadeVoiced = det.voiced;
    if (det.voiced && det.period > 0) {
      jump = Math.max(1, Math.round(this.jump0 / det.period)) * det.period;
    }
    this.oldDelay = this.delay;
    this.delay += direction * jump;
    this.halfJump = jump / 2;
    this.fade = this.fadeLen;
  }

  process(input, output, n = input.length) {
    const line = this.line;
    const centre = this.centre;
    const drift = 1 - this.ratio;
    const wetTarget = Math.abs(drift) > 1e-3 ? 1 : 0;
    let wet = this.wet;
    for (let i = 0; i < n; i++) {
      const x = input[i];
      line.write(x);
      this.det.push(x);
      if (wet < wetTarget) wet = Math.min(wetTarget, wet + this.wetStep);
      else if (wet > wetTarget) wet = Math.max(wetTarget, wet - this.wetStep);

      const dry = line.readInt(centre);
      let y = dry;
      if (wet > 0) {
        let shifted = line.read(this.delay);
        if (this.fade > 0) {
          const g = this.fade / this.fadeLen; // weight of the old tap
          const old = line.read(this.oldDelay);
          if (this.fadeVoiced) shifted = shifted + g * (old - shifted);
          else shifted = shifted * Math.cos(g * 1.5707963) + old * Math.sin(g * 1.5707963);
          this.oldDelay += drift;
          this.fade--;
        }
        y = dry + wet * (shifted - dry);
        this.delay += drift;
        if (this.fade === 0) {
          if (drift < 0 && this.delay <= centre - this.halfJump) this._splice(1);
          else if (drift > 0 && this.delay >= centre + this.halfJump) this._splice(-1);
        }
      } else {
        this.delay = centre;
        this.fade = 0;
      }
      output[i] = y;
    }
    this.wet = wet;
  }
}
