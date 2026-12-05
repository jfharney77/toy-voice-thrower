// Works out, from what the browser reports, whether the phone is using the
// right microphone and whether Bluetooth has dropped into phone-call quality.
// Pure functions: the labels and numbers come from devices.js.

export const MIC_CONSTRAINTS = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
  channelCount: 1,
};

const BLUETOOTH = /bluetooth|hands[\s-]?free|headset|airpods|buds|\bbt\b|\bsco\b|wireless/i;
const BUILT_IN = /built[\s-]?in|internal|iphone|ipad|phone|bottom|front|back|default/i;
const CALL_RATES = new Set([8000, 16000, 24000]);

export const looksBluetooth = (label) => BLUETOOTH.test(label || "");

// devices: [{ deviceId, label }] audio inputs. Returns the deviceId to use,
// or null for the browser default.
export function pickPreferredMic(devices, rememberedId = null) {
  if (!devices || !devices.length) return null;
  if (rememberedId && devices.some((d) => d.deviceId === rememberedId)) return rememberedId;
  const builtIn = devices.find((d) => BUILT_IN.test(d.label || "") && !looksBluetooth(d.label));
  if (builtIn) return builtIn.deviceId;
  const notBluetooth = devices.find((d) => d.label && !looksBluetooth(d.label));
  return notBluetooth ? notBluetooth.deviceId : null;
}

// facts: { contextRate, trackRate, micLabel, granted: {echoCancellation,...}, answers: {fromToy, muffled} }
export function assessRoute(facts) {
  const warnings = [];
  const callRate = CALL_RATES.has(facts.contextRate) || CALL_RATES.has(facts.trackRate);
  const btMic = looksBluetooth(facts.micLabel);
  const answers = facts.answers || {};

  if (btMic) {
    warnings.push({
      code: "bluetooth-mic",
      text: "The phone is listening through the toy's own microphone. Choose the phone's microphone instead; it will sound better.",
    });
  }
  if (callRate || answers.muffled === true) {
    warnings.push({
      code: "call-mode",
      text: "The speaker seems to have switched to phone-call quality, which sounds tinny. This happens on some phones when a web page uses the microphone.",
    });
  }
  if (answers.fromToy === false) {
    warnings.push({
      code: "not-toy",
      text: "The sound did not come from the toy. Connect the speaker in your phone's Bluetooth settings, then check again.",
    });
  }
  const g = facts.granted || {};
  if (g.echoCancellation === true || g.noiseSuppression === true || g.autoGainControl === true) {
    warnings.push({
      code: "processing",
      text: "The phone is applying its own voice processing to the microphone. Voices may sound slightly delayed or odd.",
    });
  }
  return {
    ok: warnings.length === 0,
    callModeSuspected: callRate || answers.muffled === true,
    bluetoothMic: btMic,
    warnings,
  };
}

export function adviceFor(result) {
  const tips = [];
  if (result.bluetoothMic) tips.push("Pick the phone's own microphone from the list.");
  if (result.callModeSuspected) {
    tips.push("Try sounds from the soundboard with the microphone turned off; they do not need the mic.");
    tips.push("A wired headset microphone can keep the speaker in music quality.");
    tips.push("On iPhone this can be a limit of the phone itself. An Android phone may behave better.");
  }
  return tips;
}
