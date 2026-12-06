// Serves the app's files and the pairing service for the remote speaker.
//
// Local development: http://localhost:8080 (localhost counts as secure, so
// the microphone works). On a host that sets PORT, it listens publicly; the
// host is expected to put HTTPS in front.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createSignal } from "../server/signal.js";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const port = Number(process.env.PORT || process.argv[2] || 8080);
const host = process.env.HOST || (process.env.PORT ? "0.0.0.0" : "127.0.0.1");
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json",
};
const HIDDEN = /(^|\/)(node_modules|tests|server|scripts|specs|\.)/;

const signal = createSignal();

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    if (signal.handle(req, res, url)) return;
    let path = decodeURIComponent(url.pathname);
    if (path.endsWith("/")) path += "index.html";
    const file = normalize(join(root, path));
    if (!file.startsWith(root) || HIDDEN.test(path.slice(1)) || !types[extname(file)]) throw new Error("not served");
    const data = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)], "cache-control": "no-store" });
    res.end(data);
  } catch {
    if (res.headersSent) return res.end();
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
  }
}).listen(port, host, () => console.log(`Toy Voice running at http://${host === "0.0.0.0" ? "localhost" : host}:${port}`));
