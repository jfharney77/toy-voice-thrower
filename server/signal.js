// Pairing service for the remote speaker. Two devices that share a code swap
// the short connection messages WebRTC needs to find each other. No audio
// ever passes through here: once paired, sound goes straight between devices.
//
//   GET  /signal/<code>/<role>/events   server-sent events for one device
//   POST /signal/<code>/<role>          JSON message, forwarded to the other device
//   GET  /signal/health
//
// role is "talker" or "speaker". Nothing is stored; rooms live in memory and
// vanish when both devices leave.

const CODE_RE = /^[A-Z0-9]{6,12}$/;
const ROLES = ["talker", "speaker"];
const other = (role) => (role === "talker" ? "speaker" : "talker");

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400",
};

export function createSignal({ maxRooms = 500, maxBody = 16384, connectsPerMin = 40, postsPerMin = 900, pingMs = 20000 } = {}) {
  const rooms = new Map(); // code -> { talker: res|null, speaker: res|null }
  let hits = new Map(); // ip -> { connects, posts }
  const sweep = setInterval(() => (hits = new Map()), 60000);
  const ping = setInterval(() => {
    for (const room of rooms.values()) for (const role of ROLES) if (room[role]) room[role].write(": ping\n\n");
  }, pingMs);
  sweep.unref();
  ping.unref();

  const allowed = (req, kind, limit) => {
    const ip = req.headers["x-real-ip"] || req.socket.remoteAddress || "?";
    const h = hits.get(ip) || { connects: 0, posts: 0 };
    hits.set(ip, h);
    return ++h[kind] <= limit;
  };

  const json = (res, status, body) => {
    res.writeHead(status, { ...CORS, "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
  };

  const emit = (res, event, data) => res && res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  function listen(req, res, code, role) {
    if (!allowed(req, "connects", connectsPerMin)) return json(res, 429, { error: "Too many attempts. Wait a minute." });
    let room = rooms.get(code);
    if (!room) {
      if (rooms.size >= maxRooms) return json(res, 503, { error: "The pairing service is full. Try again later." });
      room = { talker: null, speaker: null };
      rooms.set(code, room);
    }
    // A second device in the same role takes over; the first is told to stop.
    const old = room[role];
    if (old) {
      emit(old, "replaced", {});
      old.end();
    }
    room[role] = res;
    res.writeHead(200, { ...CORS, "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" });
    res.write("retry: 2000\n\n");
    emit(res, "hello", { peer: !!room[other(role)] });
    emit(room[other(role)], "peer", { present: true });
    req.on("close", () => {
      if (room[role] !== res) return; // already replaced
      room[role] = null;
      emit(room[other(role)], "peer", { present: false });
      if (!room.talker && !room.speaker && rooms.get(code) === room) rooms.delete(code);
    });
  }

  function forward(req, res, code, role) {
    if (!allowed(req, "posts", postsPerMin)) return json(res, 429, { error: "Too many messages." });
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > maxBody) {
        json(res, 413, { error: "Message too large." });
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => {
      if (res.writableEnded) return;
      let msg;
      try {
        msg = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return json(res, 400, { error: "Not JSON." });
      }
      if (!msg || typeof msg !== "object" || Array.isArray(msg)) return json(res, 400, { error: "Not a message." });
      const room = rooms.get(code);
      // Only a device that is itself listening in this room may send to it.
      if (!room || !room[role]) return json(res, 409, { error: "Not connected." });
      const to = room[other(role)];
      emit(to, "msg", msg);
      json(res, 200, { delivered: !!to });
    });
  }

  // Returns true if the request was a signalling request and has been handled.
  function handle(req, res, url) {
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] !== "signal") return false;
    if (req.method === "OPTIONS") {
      res.writeHead(204, CORS);
      res.end();
      return true;
    }
    if (parts.length === 2 && parts[1] === "health" && req.method === "GET") {
      json(res, 200, { ok: true });
      return true;
    }
    const [, code, role, tail] = parts;
    if (!CODE_RE.test(code || "") || !ROLES.includes(role)) {
      json(res, 404, { error: "Not found." });
      return true;
    }
    if (req.method === "GET" && tail === "events" && parts.length === 4) listen(req, res, code, role);
    else if (req.method === "POST" && parts.length === 3) forward(req, res, code, role);
    else json(res, 404, { error: "Not found." });
    return true;
  }

  return { handle, rooms, close: () => { clearInterval(sweep); clearInterval(ping); } };
}
