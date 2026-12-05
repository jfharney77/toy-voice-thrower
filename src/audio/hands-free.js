// Hands-free mode: runs the three-step calibration, decides whether the
// result is safe enough, and switches the worklet's voice gate on and off.

import { computeCalibration, calibrationStillValid, MIN_MARGIN_DB } from "./dsp/calibration.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export const REASONS = {
  "too-close": "The toy is too loud or too close to the phone for hands-free. Move it further away or turn it down, then try again.",
  "no-speech": "I could not hear you clearly. Try again and speak at the level you plan to use.",
  "no-noise": "The test sound did not play. Check that the toy's speaker is connected.",
  cancelled: "Setup was stopped.",
};

export const TRIP_TEXT =
  "Hands-free turned itself off because the toy's sound was looping back into the phone. Hold the button to talk, or move the toy further away and set hands-free up again.";

export class HandsFreeController {
  // context(): { volume, micId, presetBuiltIn }
  constructor(engine, context) {
    this.engine = engine;
    this.context = context;
    this.cal = null;
    this.enabled = false;
    this.muted = false;
    this.busy = false;
    this._cancel = false;
    engine.addEventListener("trip", () => {
      this.enabled = false;
    });
  }

  get valid() {
    return calibrationStillValid(this.cal, this.context());
  }

  cancel() {
    this._cancel = true;
  }

  async _collect(ms, mode) {
    const frames = { in: [], out: [] };
    const onStatus = (e) => {
      frames.in.push(...e.detail.in);
      frames.out.push(...e.detail.out);
    };
    this.engine.addEventListener("status", onStatus);
    this.engine.setCalibration(mode);
    await wait(ms);
    this.engine.setCalibration("off");
    // Keep listening briefly: the toy's sound arrives late.
    await wait(mode === "noise" ? 600 : 150);
    this.engine.removeEventListener("status", onStatus);
    if (this._cancel) throw new Error("cancelled");
    return frames;
  }

  // onStep("quiet" | "noise" | "talk"). Resolves with the calibration result.
  async calibrate(onStep = () => {}) {
    if (this.busy) return null;
    this.busy = true;
    this._cancel = false;
    this.disable();
    this.engine.setTalk(false);
    try {
      onStep("quiet");
      await wait(250);
      const ambient = await this._collect(800, "off");
      onStep("noise");
      const noise = await this._collect(2000, "noise");
      onStep("talk");
      const talk = await this._collect(3500, "measure");
      const result = computeCalibration({
        ambient: ambient.in, noiseIn: noise.in, noiseOut: noise.out, talkIn: talk.in, talkOut: talk.out,
      });
      const ctx = this.context();
      this.cal = { ...result, volume: ctx.volume, micId: ctx.micId, presetWasCustom: !ctx.presetBuiltIn };
      return this.cal;
    } catch (err) {
      this.engine.setCalibration("off");
      if (err.message === "cancelled") return { ok: false, reason: "cancelled" };
      throw err;
    } finally {
      this.busy = false;
    }
  }

  enable() {
    if (!this.valid) return false;
    this.muted = false;
    this.enabled = true;
    this.engine.setHandsFree({
      enabled: true, muted: false,
      threshold: this.cal.threshold, returnGain: this.cal.returnGain, delaySec: this.cal.delaySec,
    });
    return true;
  }

  disable() {
    if (!this.enabled) return;
    this.enabled = false;
    this.engine.setHandsFree({ enabled: false });
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.enabled) this.engine.setHandsFree({ muted: this.muted });
  }

  // Call after the volume, voice or microphone changes. Returns true if
  // hands-free had to be switched off.
  revalidate() {
    if (this.enabled && !this.valid) {
      this.disable();
      return true;
    }
    return false;
  }
}

export function describeCalibration(cal) {
  if (!cal) return "";
  if (!cal.ok) return REASONS[cal.reason] || "Setup did not work. Try again.";
  const margin = Math.round(cal.marginDb);
  const heard = cal.heard ? `The toy's sound reaches the phone about ${Math.round(cal.delaySec * 1000)} ms after it is sent.` : "The phone could barely hear the toy, which is ideal.";
  return `Hands-free is ready. ${heard} Safety margin: ${margin} dB (at least ${MIN_MARGIN_DB} needed).`;
}
