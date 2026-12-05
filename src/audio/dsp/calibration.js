// Hands-free calibration maths. Works on 10 ms RMS frames reported by the
// voice chain during three steps: quiet room, test noise through the toy,
// and the parent speaking with the output muted.

export const MIN_MARGIN_DB = 12;

const meanSquare = (a, from = 0, to = a.length) => {
  let s = 0;
  for (let i = from; i < to; i++) s += a[i] * a[i];
  return s / Math.max(1, to - from);
};

const median = (a) => {
  const s = Array.from(a).sort((x, y) => x - y);
  return s.length ? s[s.length >> 1] : 0;
};

export function computeCalibration({ ambient, noiseIn, noiseOut, talkIn, talkOut, frameMs = 10 }) {
  const ambientRms = Math.sqrt(meanSquare(ambient));

  // Test noise: when did it start, how loud was it sent, how loud did it come back?
  let outMax = 0;
  for (const v of noiseOut) outMax = Math.max(outMax, v);
  if (outMax <= 0) return { ok: false, reason: "no-noise" };
  let start = -1;
  let end = -1;
  for (let i = 0; i < noiseOut.length; i++) {
    if (noiseOut[i] > 0.5 * outMax) {
      if (start < 0) start = i;
      end = i;
    }
  }
  const outLevel = median(noiseOut.slice(start, end + 1));
  const during = Array.from(noiseIn.slice(start, Math.min(noiseIn.length, end + 1))).sort((x, y) => y - x);
  const inSteady = median(during.slice(0, Math.max(1, during.length >> 1)));
  const heard = inSteady > Math.max(ambientRms * 2, 1e-5);

  let delaySec = 0.25;
  let returnGain;
  if (heard) {
    const half = ambientRms + 0.5 * (inSteady - ambientRms);
    let arrive = start;
    while (arrive < noiseIn.length && noiseIn[arrive] < half) arrive++;
    delaySec = ((arrive - start) * frameMs) / 1000;
    returnGain = Math.sqrt(Math.max(0, inSteady * inSteady - ambientRms * ambientRms)) / outLevel;
  } else {
    // The toy is too quiet at the phone to measure. Assume the worst case
    // that would still have gone unnoticed.
    returnGain = (Math.max(ambientRms * 2, 1e-5)) / outLevel;
  }

  // Parent speaking: level, and how much the voice chain changes it.
  let talkMax = 0;
  for (const v of talkIn) talkMax = Math.max(talkMax, v);
  const floor = Math.max(ambientRms * 3, talkMax * 0.3);
  let active = 0, inSq = 0, outSq = 0;
  for (let i = 0; i < talkIn.length; i++) {
    outSq += talkOut[i] * talkOut[i];
    if (talkIn[i] > floor) {
      active++;
      inSq += talkIn[i] * talkIn[i];
    }
  }
  if (active < 300 / frameMs || talkMax < ambientRms * 4) {
    return { ok: false, reason: "no-speech", ambientRms, returnGain, delaySec, heard };
  }
  const talkRms = Math.sqrt(inSq / active);
  const chainGain = Math.sqrt(outSq / (meanSquare(talkIn) * talkIn.length + 1e-20));

  const loopGain = returnGain * chainGain;
  const marginDb = Math.min(60, -20 * Math.log10(Math.max(loopGain, 1e-6)));
  const ok = marginDb >= MIN_MARGIN_DB;
  return {
    ok,
    reason: ok ? null : "too-close",
    marginDb,
    loopGain,
    returnGain,
    chainGain,
    delaySec,
    heard,
    ambientRms,
    talkRms,
    threshold: Math.max(ambientRms * 6, talkRms * 0.5),
  };
}

// A calibration stops being trustworthy when anything that raises the loop
// gain changes. Lowering the volume only makes things safer.
export function calibrationStillValid(cal, { volume, micId, presetBuiltIn }) {
  if (!cal || !cal.ok) return false;
  if (volume > cal.volume + 1e-6) return false;
  if (micId !== cal.micId) return false;
  if (!presetBuiltIn && !cal.presetWasCustom) return false;
  return true;
}
