// Speaker mode: this device only plays what the talking device sends. It
// never turns on its own microphone, so a phone keeps sending the sound to
// its Bluetooth speaker the way it does for music.

import { h } from "./dom.js";
import { RemoteLink, STATE_TEXT, showCode } from "../remote/link.js";

function wavUrl(samples, rate = 24000) {
  const buf = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at, s) => [...s].forEach((c, i) => buf.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  buf.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  buf.setUint32(16, 16, true);
  buf.setUint16(20, 1, true);
  buf.setUint16(22, 1, true);
  buf.setUint32(24, rate, true);
  buf.setUint32(28, rate * 2, true);
  buf.setUint16(32, 2, true);
  buf.setUint16(34, 16, true);
  text(36, "data");
  buf.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) buf.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}

// Two soft notes, at the same peak level the talking side is limited to.
function chime(rate = 24000) {
  const out = new Float32Array(rate * 0.9);
  [[660, 0], [880, 0.3]].forEach(([freq, at]) => {
    for (let i = 0; i < rate * 0.6; i++) {
      const t = i / rate;
      out[Math.floor(at * rate) + i] += 0.12 * Math.sin(2 * Math.PI * freq * t) * Math.min(1, t / 0.01) * Math.exp(-t * 6);
    }
  });
  return out;
}

export function openSpeakerView(app, code, { onExit }) {
  const opts = { role: "speaker", code };
  if (app.test) opts.iceServers = [];
  const link = new RemoteLink(opts);
  const audio = h("audio", { playsinline: true });
  const status = h("p", { class: "speaker-status", id: "speaker-status", role: "status", text: "Connect this device to the toy's speaker, then tap Start." });
  const start = h("button", { class: "pill primary big", type: "button", id: "speaker-start", text: "Start" });
  const hear = h("button", { class: "pill primary big", type: "button", id: "speaker-hear", text: "Tap to hear", hidden: true });
  const test = h("button", { class: "pill", type: "button", id: "speaker-test", text: "Play a test sound" });
  const stop = h("button", { class: "pill quiet", type: "button", id: "speaker-stop", text: "Stop and go back" });
  let started = false;
  let wakeLock = null;
  let silentUrl = null;
  let chimeUrl = null;

  const keepAwake = async () => {
    try {
      if (started && !document.hidden && "wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen");
    } catch {}
  };

  const play = async () => {
    try {
      await audio.play();
      hear.hidden = true;
    } catch {
      // The browser wants a tap before it will play.
      hear.hidden = !link.stream;
    }
  };

  const draw = () => {
    status.textContent = STATE_TEXT.speaker[link.state];
    view.dataset.state = link.state;
    start.hidden = started && link.state !== "replaced" && link.state !== "off";
  };
  link.addEventListener("state", draw);
  link.addEventListener("stream", (e) => {
    audio.removeAttribute("src");
    audio.srcObject = e.detail;
    if (e.detail) play();
    else hear.hidden = true;
  });

  start.addEventListener("click", async () => {
    started = true;
    start.hidden = true;
    // Tell an iPhone this is playback, like music: it keeps using the
    // Bluetooth speaker and ignores the silent switch.
    try {
      if (navigator.audioSession) navigator.audioSession.type = "playback";
    } catch {}
    // Playing something from this tap lets the page start the real sound
    // later, whenever the talking device connects.
    try {
      silentUrl ||= wavUrl(new Float32Array(2400));
      audio.srcObject = null;
      audio.src = silentUrl;
      await audio.play();
    } catch {}
    link.start();
    keepAwake();
  });
  hear.addEventListener("click", play);
  test.addEventListener("click", () => {
    chimeUrl ||= wavUrl(chime());
    new Audio(chimeUrl).play().catch(() => {});
  });

  const onVisible = () => {
    if (document.hidden || !started) return;
    keepAwake();
    if (link.state === "off") link.start();
    else if (link.stream) play();
  };
  document.addEventListener("visibilitychange", onVisible);

  stop.addEventListener("click", () => {
    document.removeEventListener("visibilitychange", onVisible);
    link.stop();
    audio.srcObject = null;
    if (wakeLock) wakeLock.release().catch(() => {});
    if (silentUrl) URL.revokeObjectURL(silentUrl);
    if (chimeUrl) URL.revokeObjectURL(chimeUrl);
    view.remove();
    onExit();
  });

  const view = h("section", { class: "speaker-view", id: "speaker-view", "aria-label": "Toy speaker" },
    h("div", { class: "speaker-emoji", "aria-hidden": "true", text: "🔊" }),
    h("h1", { text: "Toy speaker" }),
    status,
    h("div", { class: "stack speaker-actions" }, start, hear, test),
    h("p", { class: "muted", text: `Code ${showCode(code)}. Keep this page open with the screen on. The microphone on this device stays off.` }),
    stop,
    audio);
  document.body.append(view);
  if (app.test) window.__vtSpeaker = { link, audio };
  return view;
}
