// Main screen wiring. One page, no accounts, nothing recorded. Sound stays on
// this device unless the remote speaker is switched on.

import { Engine } from "./audio/engine.js";
import { VoiceLibrary } from "./audio/voices.js";
import { Soundboard } from "./audio/soundboard.js";
import { HandsFreeController, TRIP_TEXT } from "./audio/hands-free.js";
import { listMics, micErrorMessage, micSupported } from "./audio/devices.js";
import { pickPreferredMic, looksBluetooth, assessRoute } from "./audio/route-check.js";
import { loadSettings, saveSettings } from "./settings.js";
import { $, bindHold } from "./ui/dom.js";
import { renderVoiceStrip, openVoices } from "./ui/voices.js";
import { openSoundboard } from "./ui/soundboard.js";
import { openSettings, openSetupCheck, openHandsFreeSetup } from "./ui/settings.js";
import { openSpeakerView } from "./ui/speaker.js";
import { RemoteTalker } from "./remote/talker.js";
import { STATE_TEXT, cleanCode, validCode, remoteAvailable } from "./remote/link.js";

const params = new URLSearchParams(location.search);
const TEST = params.has("test");

const settings = loadSettings();
const library = new VoiceLibrary(localStorage);
const engine = new Engine({ loopDelayMs: TEST ? Number(params.get("loop") || 0) : 0 });

const els = {
  talk: $("#talk"), talkLabel: $("#talk-label"), talkEmoji: $("#talk-emoji"), hint: $("#hint"),
  strip: $("#voice-strip"), volume: $("#volume"), handsfree: $("#handsfree"),
  banner: $("#banner"), bannerText: $("#banner-text"), bannerAction: $("#banner-action"), bannerClose: $("#banner-close"),
  wake: $("#wake"),
};

const app = {
  engine, library, settings, soundboard: null, handsFree: null, test: TEST,
  save: () => saveSettings(settings),
  preset: () => library.get(settings.voiceId) || library.get("normal"),
  banner, clearBanner, ensureEngine, ensureMic, selectVoice, refresh, setMicWanted, openSpeaker,
};

app.remote = new RemoteTalker({ engine, settings, save: app.save, iceServers: TEST ? [] : undefined });
app.remote.addEventListener("change", refresh);

app.handsFree = new HandsFreeController(engine, () => ({
  volume: settings.volume,
  micId: engine.mic ? engine.mic.facts.micId : null,
  presetBuiltIn: !!app.preset().builtIn,
}));

// --- Banner ------------------------------------------------------------------

let bannerAction = null;
function banner(text, action = null) {
  els.bannerText.textContent = text;
  bannerAction = action;
  els.bannerAction.hidden = !action;
  if (action) els.bannerAction.textContent = action.label;
  els.banner.hidden = false;
}
function clearBanner() {
  els.banner.hidden = true;
  bannerAction = null;
}
els.bannerClose.addEventListener("click", clearBanner);
els.bannerAction.addEventListener("click", () => {
  const a = bannerAction;
  clearBanner();
  if (a) a.run();
});

// --- Engine and microphone ---------------------------------------------------

async function ensureEngine() {
  const first = !engine.ready;
  await engine.start();
  if (first) {
    engine.setVolume(settings.volume);
    engine.setPreset(app.preset());
    app.soundboard = new Soundboard(engine.ctx, engine.output.bus);
    if (settings.remoteOn && remoteAvailable() && !app.remote.on) app.remote.start();
  }
  refresh();
}

let micStarting = null;
async function ensureMic({ deviceId = settings.micId } = {}) {
  if (engine.micOn && deviceId === settings.micId) return true;
  if (micStarting) return micStarting;
  micStarting = (async () => {
    try {
      if (!micSupported() && !engine.loopDelayMs) {
        banner("This page cannot use the microphone here. Open it over HTTPS in Safari or Chrome.");
        return false;
      }
      await ensureEngine();
      let facts = await engine.startMic(deviceId);
      // If the phone picked the toy's own microphone, switch to a better one.
      if (!deviceId && looksBluetooth(facts.micLabel)) {
        const better = pickPreferredMic(await listMics(), null);
        if (better && better !== facts.micId) facts = await engine.startMic(better);
      }
      clearBanner();
      const route = assessRoute({ ...engine.facts() });
      if (route.callModeSuspected || route.bluetoothMic) {
        banner(route.warnings[0].text, { label: "Check setup", run: () => openSetupCheck(app) });
      }
      refresh();
      return true;
    } catch (err) {
      banner(err && err.name ? micErrorMessage(err) : err.message || "The microphone could not be started.");
      refresh();
      return false;
    } finally {
      micStarting = null;
    }
  })();
  return micStarting;
}

function setMicWanted(on) {
  settings.micWanted = on;
  app.save();
  if (!on) {
    app.handsFree.disable();
    engine.stopMic();
  }
  refresh();
}

engine.addEventListener("micended", () => {
  app.handsFree.disable();
  banner("The microphone stopped. It may have been unplugged or taken by another app.", { label: "Turn on", run: () => ensureMic() });
  refresh();
});
engine.addEventListener("fault", () => banner("The sound engine hit a glitch and muted itself for a moment."));
engine.addEventListener("trip", () => {
  banner(TRIP_TEXT, { label: "Set up again", run: () => openHandsFreeSetup(app) });
  refresh();
});
engine.addEventListener("state", refresh);
engine.addEventListener("talk", refresh);

let levelShown = 0;
engine.addEventListener("status", () => {
  const live = engine.talking || (app.handsFree.enabled && engine.gateOpen);
  const target = live ? Math.min(1, Math.sqrt(engine.level) * 2.2) : 0;
  levelShown += (target - levelShown) * 0.6;
  els.talk.style.setProperty("--level", levelShown.toFixed(3));
  const open = app.handsFree.enabled && engine.gateOpen;
  if (open !== els.talk.classList.contains("live")) refresh();
});

// --- Talk button -------------------------------------------------------------

const hold = bindHold(els.talk, {
  onDown: async () => {
    if (app.handsFree.enabled) {
      app.handsFree.setMuted(!app.handsFree.muted);
      refresh();
      return;
    }
    if (!engine.micOn || !engine.running) {
      // First press turns the microphone on; the next one talks.
      settings.micWanted = true;
      app.save();
      const wasFirstRun = !settings.setupDone;
      const ok = await ensureMic();
      if (ok && wasFirstRun && !TEST) openSetupCheck(app);
      return;
    }
    if (app.soundboard) app.soundboard.duck();
    engine.setTalk(true);
  },
  onUp: () => engine.setTalk(false),
});

function refresh() {
  const hf = app.handsFree.enabled;
  const micOn = engine.micOn && engine.running;
  const t = els.talk;
  t.classList.toggle("off", !micOn);
  t.classList.toggle("muted", hf && app.handsFree.muted);
  t.classList.toggle("live", hf && !app.handsFree.muted && engine.gateOpen);
  t.setAttribute("aria-pressed", String(hf ? !app.handsFree.muted : engine.talking));
  let label = "Hold to talk";
  let emoji = app.preset().emoji;
  if (!micOn) {
    label = "Turn on microphone";
    emoji = "🎤";
  } else if (hf) {
    label = app.handsFree.muted ? "Muted. Tap to listen" : engine.gateOpen ? "Speaking" : "Listening. Tap to mute";
  } else if (engine.talking) label = "Talking";
  els.talkLabel.textContent = label;
  els.talkEmoji.textContent = emoji;
  const remote = app.remote.on;
  els.hint.textContent = remote && app.remote.state !== "connected"
    ? `Remote speaker: ${STATE_TEXT.talker[app.remote.state]}`
    : !micOn
      ? remote
        ? "Remote speaker connected. Turn on the microphone to talk."
        : "The toy speaks through whichever Bluetooth speaker your phone is connected to."
      : hf
        ? "Speak close to the phone. The toy talks when you do."
        : `Hold the button and speak. ${app.preset().name} voice${remote ? ", playing on your remote speaker" : ""}.`;
  els.hint.dataset.remote = remote ? app.remote.state : "";
  els.handsfree.setAttribute("aria-checked", String(hf));
  els.wake.hidden = !(engine.ready && !engine.running && !document.hidden);
  renderVoiceStrip(app, els.strip, () => openVoices(app));
}

function selectVoice(id) {
  if (!library.get(id)) return;
  settings.voiceId = id;
  app.save();
  engine.setPreset(app.preset());
  if (app.handsFree.revalidate()) banner("Hands-free was switched off because the voice changed. Set it up again to use it with this voice.");
  refresh();
}

// --- Volume, hands-free, sheets ---------------------------------------------

els.volume.value = String(settings.volume);
els.volume.addEventListener("input", () => {
  settings.volume = Number(els.volume.value);
  engine.setVolume(settings.volume);
  app.save();
  if (app.handsFree.revalidate()) {
    banner("Hands-free was switched off because the volume went up. Set it up again at this volume.", { label: "Set up", run: () => openHandsFreeSetup(app) });
    refresh();
  }
});

els.handsfree.addEventListener("click", async () => {
  if (app.handsFree.enabled) {
    app.handsFree.disable();
    refresh();
    return;
  }
  if (app.remote.on) {
    banner("Hands-free does not work with a remote speaker. Hold the button to talk.");
    return;
  }
  if (!(await ensureMic())) return;
  if (app.handsFree.valid) {
    app.handsFree.enable();
    refresh();
  } else openHandsFreeSetup(app);
});

$("#sounds-btn").addEventListener("click", async () => {
  try {
    await ensureEngine();
    openSoundboard(app);
  } catch (err) {
    banner(err.message);
  }
});
$("#settings-btn").addEventListener("click", () => openSettings(app));

// --- Sleeping and waking -----------------------------------------------------

let micBeforeSleep = false;
document.addEventListener("visibilitychange", async () => {
  if (!engine.ready) return;
  if (document.hidden) {
    hold.release();
    app.handsFree.disable();
    if (app.soundboard) app.soundboard.duck();
    micBeforeSleep = (await engine.sleep()) || micBeforeSleep;
  } else {
    try {
      await engine.start();
      if (micBeforeSleep && settings.micWanted) await ensureMic();
      micBeforeSleep = false;
    } catch {
      // Needs a tap; the wake overlay handles it.
    }
  }
  refresh();
});

els.wake.addEventListener("click", async () => {
  try {
    await engine.start();
    if (settings.micWanted && micBeforeSleep) await ensureMic();
    micBeforeSleep = false;
  } catch (err) {
    banner(err.message);
  }
  refresh();
});

// --- Speaker mode ------------------------------------------------------------

function openSpeaker(code) {
  if (app.remote.on) app.remote.stop();
  app.handsFree.disable();
  engine.stopMic();
  settings.speakerCode = code;
  app.save();
  $("#app").hidden = true;
  openSpeakerView(app, code, {
    onExit: () => {
      settings.speakerCode = "";
      app.save();
      if (params.has("speaker")) {
        params.delete("speaker");
        history.replaceState(null, "", location.pathname + (params.size ? `?${params}` : ""));
      }
      $("#app").hidden = false;
      refresh();
    },
  });
}

refresh();

const bootSpeaker = cleanCode(params.get("speaker")) || settings.speakerCode;
if (validCode(bootSpeaker) && remoteAvailable()) openSpeaker(bootSpeaker);

if (TEST) window.__vt = app;
