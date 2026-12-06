// Settings and the guided checks: setup check with mic picker, loudness
// setup, delay meter and hands-free calibration.

import { h, openSheet, copyText } from "./dom.js";
import { listMics } from "../audio/devices.js";
import { assessRoute, adviceFor, looksBluetooth } from "../audio/route-check.js";
import { startCeilingNoise, playChime } from "../audio/test-sounds.js";
import { measureDelay, callModeHint } from "../audio/delay-meter.js";
import { describeCalibration } from "../audio/hands-free.js";
import { openRemote } from "./remote.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function factsText(facts) {
  return Object.entries(facts)
    .map(([k, v]) => `${k}: ${v !== null && typeof v === "object" ? JSON.stringify(v) : v}`)
    .join("\n");
}

function copyButton(getText) {
  const btn = h("button", { class: "pill quiet", type: "button", text: "Copy details", onclick: async () => {
    btn.textContent = (await copyText(getText())) ? "Copied" : "Could not copy";
    setTimeout(() => (btn.textContent = "Copy details"), 1500);
  } });
  return btn;
}

export function openSettings(app) {
  const micState = h("p", { class: "muted" });
  const micBtn = h("button", { class: "pill", type: "button" });
  const drawMic = () => {
    const on = app.engine.micOn;
    micState.textContent = on
      ? `On: ${app.engine.mic.facts.micLabel || "default microphone"}. It is released whenever you leave the app.`
      : "Off. Sounds still work. Some phones play sounds through the toy in better quality while the microphone is off.";
    micBtn.textContent = on ? "Turn microphone off" : "Turn microphone on";
  };
  micBtn.addEventListener("click", async () => {
    if (app.engine.micOn) app.setMicWanted(false);
    else {
      app.settings.micWanted = true;
      app.save();
      await app.ensureMic();
    }
    drawMic();
  });
  drawMic();

  const item = (title, text, label, run, id) => h("div", { class: "card" },
    h("h3", { text: title }), h("p", { class: "muted", text }),
    h("div", { class: "row" }, h("button", { class: "pill", type: "button", text: label, id, onclick: run })));

  const sheet = openSheet("Settings", [
    h("div", { class: "card" }, h("h3", { text: "Microphone" }), micState, h("div", { class: "row" }, micBtn)),
    item("Check setup", "Confirms the phone is using its own microphone and the toy's speaker.", "Check setup", () => openSetupCheck(app), "open-setup"),
    item("Set a safe loudness", "Plays the loudest sound the app can make so you can set your phone's volume for little ears.", "Set loudness", () => openLoudness(app), "open-loudness"),
    item("Measure the delay", "Plays a few clicks through the toy and times how long they take to come back.", "Measure delay", () => openDelayMeter(app), "open-delay"),
    item("Hands-free", "Lets you talk without holding the button. Needs a short setup with the toy in place.", "Set up hands-free", () => openHandsFreeSetup(app), "open-handsfree"),
    item("Remote speaker", "Talk on one device and have the toy's voice play on another, such as a phone left beside the toy.", "Remote speaker", () => openRemote(app), "open-remote"),
    h("div", { class: "card" },
      h("h3", { text: "Privacy" }),
      h("p", { class: "muted", text: "Your voice goes from the microphone to the speaker and nowhere else. Nothing is recorded or saved. Nothing is sent over the internet unless you turn on the remote speaker, which sends the changed voice directly to your other device." })),
    h("div", { class: "card" },
      h("h3", { text: "Start over" }),
      h("p", { class: "muted", text: "Removes your saved voices and settings from this phone." }),
      h("div", { class: "row" }, h("button", { class: "pill quiet", type: "button", text: "Reset app", onclick: () => {
        if (!confirm("Remove your saved voices and settings from this phone?")) return;
        localStorage.removeItem("vt.settings.v1");
        localStorage.removeItem("vt.presets.v1");
        location.reload();
      } }))),
  ], { id: "settings-sheet", onClose: () => app.refresh() });
  return sheet;
}

// --- Setup check -------------------------------------------------------------

export async function openSetupCheck(app) {
  const body = h("div", { class: "stack" });
  const answers = {};
  let lastFacts = {};
  const sheet = openSheet("Check setup", body, {
    id: "setup-sheet",
    onClose: () => {
      app.settings.setupDone = true;
      app.save();
      app.refresh();
    },
  });

  const showMic = async () => {
    body.replaceChildren(h("p", { text: "Starting the microphone…" }));
    if (!(await app.ensureMic())) {
      body.replaceChildren(
        h("p", { class: "notice", text: "The microphone is not available, so this check cannot run. Sounds from the soundboard still work." }),
        h("button", { class: "pill primary", type: "button", text: "Try again", onclick: showMic }));
      return;
    }
    const devices = await listMics();
    const facts = app.engine.facts();
    const select = h("select", { "aria-label": "Microphone", id: "mic-select" },
      ...devices.map((d, i) => h("option", {
        value: d.deviceId,
        text: (d.label || `Microphone ${i + 1}`) + (looksBluetooth(d.label) ? " (the toy's own mic)" : ""),
      })));
    if (facts.micId) select.value = facts.micId;
    const note = h("p", { class: "muted" });
    const drawNote = () => {
      const f = app.engine.facts();
      note.textContent = looksBluetooth(f.micLabel)
        ? "This is the toy's own microphone; the phone's mic will sound better."
        : "The phone's own microphone is the best choice.";
      note.className = looksBluetooth(f.micLabel) ? "notice" : "muted";
    };
    select.addEventListener("change", async () => {
      app.settings.micId = select.value;
      app.save();
      const ok = await app.ensureMic({ deviceId: select.value });
      if (!ok) note.textContent = "That microphone could not be used. Some phones do not let a web page choose.";
      else {
        const got = app.engine.facts().micId;
        if (got && got !== select.value) {
          note.textContent = "The phone kept its own choice of microphone. Some phones do not let a web page choose.";
          select.value = got;
        } else drawNote();
      }
      app.handsFree.revalidate();
    });
    drawNote();
    body.replaceChildren(
      h("p", { text: "Which microphone should listen to you?" }),
      devices.length ? select : h("p", { class: "muted", text: "This phone does not list its microphones; it will use its default." }),
      note,
      h("button", { class: "pill primary", type: "button", text: "Next: play a test sound", id: "setup-next", onclick: chimeStep }));
  };

  const chimeStep = async () => {
    const status = h("p", { text: "Listen to the toy. A chime will play twice." });
    body.replaceChildren(status);
    try {
      const hadMic = app.engine.micOn;
      if (!app.engine.loopDelayMs) app.engine.stopMic();
      await wait(500);
      status.textContent = "First chime, with the microphone off…";
      await wait(playChime(app.engine) * 1000 + 300);
      if (hadMic) await app.ensureMic();
      await wait(800);
      status.textContent = "Second chime, with the microphone on…";
      await wait(playChime(app.engine) * 1000 + 300);
    } catch (err) {
      status.textContent = err.message;
    }
    ask("Did the sound come from the toy?", "fromToy", () =>
      ask("Did the second chime sound muffled or tinny compared with the first?", "muffled", result));
  };

  const ask = (question, key, next) => {
    body.replaceChildren(
      h("p", { text: question }),
      h("div", { class: "row" },
        h("button", { class: "pill", type: "button", text: "Yes", dataset: { answer: "yes" }, onclick: () => { answers[key] = true; next(); } }),
        h("button", { class: "pill", type: "button", text: "No", dataset: { answer: "no" }, onclick: () => { answers[key] = false; next(); } }),
        h("button", { class: "pill quiet", type: "button", text: "Play again", onclick: chimeStep })));
  };

  const result = () => {
    lastFacts = { ...app.engine.facts(), answers, userAgent: navigator.userAgent };
    const r = assessRoute(lastFacts);
    const tips = adviceFor(r);
    body.replaceChildren(
      r.ok
        ? h("p", { class: "ok-note", id: "setup-result", text: "All good. The phone is using its own microphone and the toy's speaker at full quality." })
        : h("div", { class: "stack", id: "setup-result" }, ...r.warnings.map((w) => h("p", { class: "notice", dataset: { warning: w.code }, text: w.text }))),
      tips.length ? h("div", { class: "card" }, h("h3", { text: "Things to try" }), ...tips.map((t) => h("p", { class: "muted", text: t }))) : null,
      h("pre", { class: "facts", text: factsText(lastFacts) }),
      h("div", { class: "row" },
        h("button", { class: "pill primary", type: "button", text: "Done", onclick: () => sheet.close() }),
        r.bluetoothMic ? h("button", { class: "pill", type: "button", text: "Choose microphone", onclick: showMic }) : null,
        copyButton(() => factsText(lastFacts))));
  };

  await showMic();
}

// --- Loudness setup ----------------------------------------------------------

export async function openLoudness(app) {
  let noise = null;
  const stop = () => {
    if (noise) noise.stop();
    noise = null;
  };
  const btn = h("button", { class: "pill primary", type: "button", text: "Play the test sound", id: "loudness-play" });
  const status = h("p", { class: "muted" });
  btn.addEventListener("click", async () => {
    if (noise) {
      stop();
      btn.textContent = "Play the test sound";
      status.textContent = "";
      return;
    }
    try {
      await app.ensureEngine();
      if (app.soundboard) app.soundboard.duck();
      noise = startCeilingNoise(app.engine);
      btn.textContent = "Stop";
      status.textContent = "Fading in. Use your phone's volume buttons until this is no louder than you talking normally.";
    } catch (err) {
      status.textContent = err.message;
    }
  });
  openSheet("Set a safe loudness", [
    h("p", { text: "Put the toy at arm's length, then play the test sound. It is the loudest the app will ever be, whatever the volume slider says." }),
    btn, status,
    h("p", { class: "muted", text: "This is a guide only. The app cannot measure how loud the toy is at your child's ear, and changing your phone's volume later changes it. Keep the toy at talking level; it is often right beside your child's head." }),
    h("button", { class: "pill", type: "button", text: "That sounds right", onclick: (e) => {
      app.settings.loudnessDone = true;
      app.save();
      e.target.closest("dialog").close();
    } }),
  ], { id: "loudness-sheet", onClose: stop });
}

// --- Delay meter -------------------------------------------------------------

export function openDelayMeter(app) {
  const out = h("div", { class: "stack", id: "delay-result" });
  let last = null;
  const btn = h("button", { class: "pill primary", type: "button", text: "Measure", id: "delay-run" });
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    out.replaceChildren(h("p", { text: "Listening for five clicks…" }));
    try {
      if (!(await app.ensureMic())) throw new Error("The microphone is needed for this measurement.");
      app.handsFree.disable();
      const r = await measureDelay(app.engine);
      last = r;
      const hint = callModeHint(r.facts);
      out.replaceChildren(
        r.ok ? h("p", { class: "big-number", dataset: { totalMs: String(Math.round(r.totalMs)) }, text: `${Math.round(r.totalMs)} ms` }) : null,
        h("p", { class: r.ok ? "" : "notice", id: "delay-text", text: r.text }),
        r.ok ? h("p", { class: "muted", text: `Speaker, Bluetooth and microphone: ${Math.round(r.pathMs)} ms. Voice changing inside the app: ${Math.round(r.processingMs)} ms.` }) : null,
        hint ? h("p", { class: "notice", text: hint }) : null,
        h("pre", { class: "facts", text: factsText(r.facts) }),
        copyButton(() => factsText({ ...(last.ok ? { totalMs: Math.round(last.totalMs), pathMs: Math.round(last.pathMs) } : { result: "clicks not heard" }), ...last.facts, userAgent: navigator.userAgent })));
    } catch (err) {
      out.replaceChildren(h("p", { class: "notice", text: err.message }));
    }
    btn.disabled = false;
    btn.textContent = "Measure again";
  });
  openSheet("Measure the delay", [
    h("p", { text: "Hold the phone about 30 cm from the toy in a quiet room. Five soft clicks will play through the toy." }),
    btn, out,
    h("p", { class: "muted", text: "The clicks are analysed on this phone and then discarded." }),
  ], { id: "delay-sheet" });
}

// --- Hands-free setup --------------------------------------------------------

export function openHandsFreeSetup(app) {
  const hf = app.handsFree;
  const status = h("p", { id: "hf-status" });
  const meter = h("div", { class: "meter" }, h("span"));
  const start = h("button", { class: "pill primary", type: "button", text: "Start setup", id: "hf-start" });
  const onStatus = () => {
    meter.firstChild.style.width = `${Math.min(100, Math.sqrt(app.engine.level) * 220)}%`;
  };
  app.engine.addEventListener("status", onStatus);

  const STEPS = {
    quiet: "Stay quiet for a moment…",
    noise: "A test sound is playing through the toy…",
    talk: "Now say a sentence at the quiet level you will use, close to the phone. The toy stays silent for this part.",
  };

  start.addEventListener("click", async () => {
    start.disabled = true;
    try {
      if (!(await app.ensureMic())) throw new Error("The microphone is needed for hands-free.");
      const cal = await hf.calibrate((step) => (status.textContent = STEPS[step]));
      status.textContent = describeCalibration(cal);
      status.dataset.ok = String(!!(cal && cal.ok));
      if (cal && cal.ok) {
        hf.enable();
        app.clearBanner();
        app.refresh();
        start.textContent = "Run setup again";
        done.hidden = false;
      } else start.textContent = "Try again";
    } catch (err) {
      status.textContent = err.message;
    }
    start.disabled = false;
  });
  const done = h("button", { class: "pill", type: "button", text: "Done", hidden: true, onclick: () => sheet.close() });

  const sheet = openSheet("Hands-free", [
    h("p", { text: "The microphone opens when you speak and closes when you stop. Put the toy where it will be used and hold the phone as you will hold it, then start." }),
    h("p", { class: "muted", text: "If your child cries or shouts near the phone, the toy may repeat it. Tap the big button to mute. Raising the volume or changing microphone means doing this setup again." }),
    meter, status, h("div", { class: "row" }, start, done),
  ], {
    id: "hf-sheet",
    onClose: () => {
      hf.cancel();
      app.engine.removeEventListener("status", onStatus);
      app.refresh();
    },
  });
}
