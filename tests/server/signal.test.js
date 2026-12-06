import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createSignal } from "../../server/signal.js";

async function boot(opts) {
  const signal = createSignal(opts);
  const server = createServer((req, res) => {
    if (!signal.handle(req, res, new URL(req.url, "http://x"))) {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const open = [];
  // Reads one device's event stream into a list of [event, data].
  const listen = async (code, role) => {
    const ctl = new AbortController();
    const res = await fetch(`${base}/signal/${code}/${role}/events`, { signal: ctl.signal });
    const events = [];
    if (res.ok) {
      (async () => {
        const dec = new TextDecoder();
        let buf = "";
        try {
          for await (const chunk of res.body) {
            buf += dec.decode(chunk, { stream: true });
            let at;
            while ((at = buf.indexOf("\n\n")) >= 0) {
              const block = buf.slice(0, at);
              buf = buf.slice(at + 2);
              const ev = /^event: (.*)$/m.exec(block);
              const data = /^data: (.*)$/m.exec(block);
              if (ev) events.push([ev[1], JSON.parse(data[1])]);
            }
          }
        } catch {}
        events.push(["closed", {}]);
      })();
    }
    open.push(ctl);
    return { res, events, close: () => ctl.abort() };
  };
  const post = (code, role, body) =>
    fetch(`${base}/signal/${code}/${role}`, { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const close = async () => {
    for (const c of open) c.abort();
    signal.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  };
  return { base, signal, listen, post, close };
}

const until = async (fn, ms = 2000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail("timed out waiting");
};
const names = (l) => l.events.map((e) => e[0]);

test("two devices with the same code see each other and swap messages", async () => {
  const s = await boot();
  try {
    const talker = await s.listen("ABCD2345", "talker");
    await until(() => talker.events.length === 1);
    assert.deepEqual(talker.events[0], ["hello", { peer: false }]);
    const speaker = await s.listen("ABCD2345", "speaker");
    await until(() => speaker.events.length === 1 && talker.events.length === 2);
    assert.deepEqual(speaker.events[0], ["hello", { peer: true }]);
    assert.deepEqual(talker.events[1], ["peer", { present: true }]);

    const r = await s.post("ABCD2345", "talker", { type: "offer", sid: "x", sdp: "v=0" });
    assert.deepEqual(await r.json(), { delivered: true });
    await until(() => speaker.events.length === 2);
    assert.deepEqual(speaker.events[1], ["msg", { type: "offer", sid: "x", sdp: "v=0" }]);
    // Nothing echoes back to the sender.
    assert.equal(talker.events.length, 2);

    speaker.close();
    await until(() => talker.events.length === 3);
    assert.deepEqual(talker.events[2], ["peer", { present: false }]);
    talker.close();
    await until(() => s.signal.rooms.size === 0);
  } finally {
    await s.close();
  }
});

test("a different code hears nothing", async () => {
  const s = await boot();
  try {
    const a = await s.listen("AAAAAAAA", "talker");
    const b = await s.listen("BBBBBBBB", "speaker");
    await until(() => a.events.length === 1 && b.events.length === 1);
    assert.deepEqual(b.events[0], ["hello", { peer: false }]);
    const r = await s.post("AAAAAAAA", "talker", { type: "offer", sid: "x" });
    assert.deepEqual(await r.json(), { delivered: false });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(b.events.length, 1);
  } finally {
    await s.close();
  }
});

test("a second device in the same role takes over and the first is told", async () => {
  const s = await boot();
  try {
    const first = await s.listen("ABCD2345", "speaker");
    await until(() => first.events.length === 1);
    const second = await s.listen("ABCD2345", "speaker");
    await until(() => names(first).includes("closed"));
    assert.deepEqual(names(first), ["hello", "replaced", "closed"]);
    const talker = await s.listen("ABCD2345", "talker");
    await until(() => second.events.length === 2);
    assert.deepEqual(second.events[1], ["peer", { present: true }]);
    assert.equal(s.signal.rooms.size, 1);
    talker.close();
  } finally {
    await s.close();
  }
});

test("rejects bad codes, roles, bodies and senders that are not connected", async () => {
  const s = await boot({ maxBody: 200 });
  try {
    assert.equal((await fetch(`${s.base}/signal/abc/talker/events`)).status, 404);
    assert.equal((await fetch(`${s.base}/signal/ABCD2345/spy/events`)).status, 404);
    assert.equal((await s.post("ABCD2345", "talker", { a: 1 })).status, 409);
    const t = await s.listen("ABCD2345", "talker");
    await until(() => t.events.length === 1);
    assert.equal((await s.post("ABCD2345", "speaker", { a: 1 })).status, 409);
    assert.equal((await s.post("ABCD2345", "talker", "not json")).status, 400);
    assert.equal((await s.post("ABCD2345", "talker", "[1]")).status, 400);
    assert.equal((await s.post("ABCD2345", "talker", { big: "x".repeat(500) })).status, 413);
    assert.equal((await (await fetch(`${s.base}/signal/health`)).json()).ok, true);
  } finally {
    await s.close();
  }
});

test("limits connection attempts and the number of rooms", async () => {
  const s = await boot({ connectsPerMin: 3, maxRooms: 2 });
  try {
    await s.listen("AAAAAAAA", "talker");
    await s.listen("BBBBBBBB", "talker");
    const full = await s.listen("CCCCCCCC", "talker");
    assert.equal(full.res.status, 503);
    const limited = await s.listen("AAAAAAAA", "speaker");
    assert.equal(limited.res.status, 429);
  } finally {
    await s.close();
  }
});
