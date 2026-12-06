// The talking side of the remote speaker: sends the app's finished output to
// the paired device and keeps this device's own speaker quiet meanwhile.

import { RemoteLink, newCode, validCode } from "./link.js";

export class RemoteTalker extends EventTarget {
  constructor({ engine, settings, save, iceServers }) {
    super();
    this.engine = engine;
    this.settings = settings;
    this.save = save;
    this.iceServers = iceServers;
    this.link = null;
  }

  get on() {
    return !!this.link;
  }

  get state() {
    return this.link ? this.link.state : "off";
  }

  get code() {
    if (!validCode(this.settings.remoteCode)) {
      this.settings.remoteCode = newCode();
      this.save();
    }
    return this.settings.remoteCode;
  }

  // The engine must already be running (start it from a tap first).
  start() {
    if (this.link) this.link.stop();
    const opts = { role: "talker", code: this.code };
    if (this.iceServers) opts.iceServers = this.iceServers;
    this.link = new RemoteLink(opts);
    this.link.setStream(this.engine.output.remoteStream());
    this.link.addEventListener("state", () => this.dispatchEvent(new CustomEvent("change")));
    this.engine.output.setLocal(false);
    this.settings.remoteOn = true;
    this.save();
    this.link.start();
    this.dispatchEvent(new CustomEvent("change"));
  }

  stop() {
    if (this.link) this.link.stop();
    this.link = null;
    if (this.engine.output) this.engine.output.setLocal(true);
    this.settings.remoteOn = false;
    this.save();
    this.dispatchEvent(new CustomEvent("change"));
  }

  // A new code cuts off any device still holding the old one.
  renew() {
    this.settings.remoteCode = newCode();
    this.save();
    if (this.link) this.start();
    else this.dispatchEvent(new CustomEvent("change"));
  }
}
