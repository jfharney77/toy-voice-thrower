// One end of the remote speaker link. The "talker" sends the app's finished
// output; the "speaker" plays it. The two find each other through the pairing
// service using a shared code, then the sound travels directly between them
// (WebRTC, encrypted). The pairing service never carries audio.

import { REMOTE_SERVER } from "../config.js";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
export const CODE_LENGTH = 8;

export function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH * 2));
  let out = "";
  // Rejection sampling keeps every letter equally likely.
  for (let i = 0; out.length < CODE_LENGTH; i++) {
    if (i >= bytes.length) return newCode();
    if (bytes[i] < 248) out += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return out;
}

export const cleanCode = (text) => String(text || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
export const validCode = (code) => /^[A-Z0-9]{6,12}$/.test(code);
export const showCode = (code) => (code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code);

// Where the pairing service lives: this site if it runs the bundled server,
// otherwise the address in config.js. Empty means there is none.
export function signalBase(loc = location) {
  if (loc.hostname.endsWith(".github.io") || loc.protocol === "file:") return REMOTE_SERVER.replace(/\/$/, "");
  return loc.origin;
}

export const remoteAvailable = () => !!signalBase() && typeof RTCPeerConnection === "function" && typeof EventSource === "function";

// The page address to open on the device that will be the speaker.
export function speakerLink(code, loc = location) {
  return `${loc.origin}${loc.pathname}?speaker=${code}`;
}

const DEFAULT_ICE = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];

// States: off, joining (reaching the pairing service), waiting (other device
// not there), connecting, connected, replaced (code opened elsewhere), failed.
export class RemoteLink extends EventTarget {
  constructor({ role, code, base = signalBase(), iceServers = DEFAULT_ICE }) {
    super();
    this.role = role;
    this.code = code;
    this.base = base;
    this.iceServers = iceServers;
    this.state = "off";
    this.stream = null; // talker: what to send. speaker: what arrived.
    this.pc = null;
    this.sid = null;
    this.peerPresent = false;
    this._es = null;
    this._sendChain = Promise.resolve();
    this._recvChain = Promise.resolve();
    this._pending = [];
    this._retry = null;
  }

  _set(state) {
    if (state === this.state) return;
    this.state = state;
    this.dispatchEvent(new CustomEvent("state", { detail: state }));
  }

  setStream(stream) {
    this.stream = stream;
  }

  start() {
    this.stop();
    this._set("joining");
    const es = new EventSource(`${this.base}/signal/${this.code}/${this.role}/events`);
    this._es = es;
    const data = (e) => {
      try {
        return JSON.parse(e.data);
      } catch {
        return {};
      }
    };
    es.addEventListener("hello", (e) => this._onPeer(!!data(e).peer));
    es.addEventListener("peer", (e) => this._onPeer(!!data(e).present));
    es.addEventListener("msg", (e) => {
      const m = data(e);
      this._recvChain = this._recvChain.then(() => this._onMessage(m)).catch(() => {});
    });
    es.addEventListener("replaced", () => {
      this.stop();
      this._set("replaced");
    });
    es.onerror = () => {
      if (this._es !== es) return;
      // The sound link, once made, does not need the pairing service.
      if (this.state !== "connected") this._set("joining");
      if (es.readyState === EventSource.CLOSED) {
        // The browser gave up (the service refused or is down). Try again shortly.
        es.close();
        this._es = null;
        this._set("failed");
        this._retry = setTimeout(() => this.start(), 5000);
      }
    };
  }

  stop() {
    clearTimeout(this._retry);
    if (this._es) this._es.close();
    this._es = null;
    this._closePc();
    this.peerPresent = false;
    this._set("off");
  }

  _onPeer(present) {
    this.peerPresent = present;
    if (!present) {
      this._closePc();
      this._set("waiting");
      return;
    }
    if (this.state !== "connected") this._set("connecting");
    if (this.role === "talker") this._offer();
  }

  _send(msg) {
    const url = `${this.base}/signal/${this.code}/${this.role}`;
    // One at a time, so messages arrive in the order they were sent.
    this._sendChain = this._sendChain
      .then(() => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(msg) }))
      .catch(() => {});
    return this._sendChain;
  }

  _closePc() {
    const pc = this.pc;
    this.pc = null;
    this.sid = null;
    this._pending = [];
    if (pc) {
      pc.onicecandidate = pc.onconnectionstatechange = pc.ontrack = null;
      pc.close();
    }
    if (this.role === "speaker" && this.stream) {
      this.stream = null;
      this.dispatchEvent(new CustomEvent("stream", { detail: null }));
    }
  }

  _newPc(sid) {
    this._closePc();
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.pc = pc;
    this.sid = sid;
    pc.onicecandidate = (e) => {
      if (e.candidate && this.pc === pc) this._send({ type: "candidate", sid, candidate: e.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      const s = pc.connectionState;
      if (s === "connected") this._set("connected");
      else if (s === "disconnected") this._set("connecting");
      else if (s === "failed") {
        this._set("connecting");
        // The talker starts over; the speaker waits for its new offer.
        if (this.role === "talker" && this.peerPresent) {
          clearTimeout(this._retry);
          this._retry = setTimeout(() => this.peerPresent && this.pc === pc && this._offer(), 1000);
        }
      }
    };
    pc.ontrack = (e) => {
      if (this.pc !== pc) return;
      // Ask for the shortest playback buffer the browser will give.
      try {
        if ("jitterBufferTarget" in e.receiver) e.receiver.jitterBufferTarget = 0;
        else if ("playoutDelayHint" in e.receiver) e.receiver.playoutDelayHint = 0;
      } catch {}
      this.stream = e.streams[0] || new MediaStream([e.track]);
      this.dispatchEvent(new CustomEvent("stream", { detail: this.stream }));
    };
    return pc;
  }

  async _offer() {
    if (!this.stream) return;
    const sid = Math.random().toString(36).slice(2, 10);
    const pc = this._newPc(sid);
    try {
      for (const track of this.stream.getAudioTracks()) pc.addTrack(track, this.stream);
      await pc.setLocalDescription(await pc.createOffer());
      if (this.pc !== pc) return;
      this._send({ type: "offer", sid, sdp: pc.localDescription.sdp });
    } catch {
      if (this.pc === pc) this._closePc();
    }
  }

  async _onMessage(m) {
    if (!m || typeof m.sid !== "string") return;
    if (m.type === "offer" && this.role === "speaker" && typeof m.sdp === "string") {
      const pc = this._newPc(m.sid);
      this._set("connecting");
      await pc.setRemoteDescription({ type: "offer", sdp: m.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      if (this.pc !== pc) return;
      this._send({ type: "answer", sid: m.sid, sdp: pc.localDescription.sdp });
      await this._flushCandidates(pc);
    } else if (m.type === "answer" && this.role === "talker" && m.sid === this.sid && this.pc && typeof m.sdp === "string") {
      const pc = this.pc;
      await pc.setRemoteDescription({ type: "answer", sdp: m.sdp });
      await this._flushCandidates(pc);
    } else if (m.type === "candidate" && m.sid === this.sid && this.pc && m.candidate) {
      if (this.pc.remoteDescription) await this.pc.addIceCandidate(m.candidate).catch(() => {});
      else this._pending.push(m.candidate);
    }
  }

  async _flushCandidates(pc) {
    const list = this._pending;
    this._pending = [];
    for (const c of list) if (this.pc === pc) await pc.addIceCandidate(c).catch(() => {});
  }
}

export const STATE_TEXT = {
  talker: {
    off: "Off.",
    joining: "Reaching the pairing service…",
    waiting: "Waiting for the speaker device. Open the link on it and tap Start.",
    connecting: "Found the speaker device. Connecting…",
    connected: "Connected. Your voice plays on the speaker device.",
    replaced: "This code was opened for talking on another device, so this one stopped.",
    failed: "The pairing service cannot be reached. Trying again…",
  },
  speaker: {
    off: "Stopped.",
    joining: "Reaching the pairing service…",
    waiting: "Ready. Waiting for the talking device.",
    connecting: "Found the talking device. Connecting…",
    connected: "Connected. Sound from the talking device plays here.",
    replaced: "This code was opened as a speaker on another device, so this one stopped.",
    failed: "The pairing service cannot be reached. Trying again…",
  },
};
