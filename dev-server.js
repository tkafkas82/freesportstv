// Local preview without the Vercel CLI: `node dev-server.js` -> http://localhost:4760 (set PORT to change)
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { exec } from "node:child_process";
import handler from "./api/events.js";

const PORT = Number(process.env.PORT) || 4760;  // 3000 is taken by GreekTV
const URL_ = `http://localhost:${PORT}`;

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".svg": "image/svg+xml",
  ".png": "image/png", ".webmanifest": "application/manifest+json" };
const root = fileURLToPath(new URL(".", import.meta.url));

http.createServer(async (req, res) => {
  if (req.url.startsWith("/api/events")) {
    res.setHeader("Access-Control-Allow-Origin", "*");  // lets a double-clicked index.html (file://) read it
    res.status = c => { res.statusCode = c; return res; };
    res.json = o => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(o)); };
    return handler(req, res);
  }
  const path = normalize(join(root, decodeURIComponent(req.url.split("?")[0]) === "/" ? "index.html" : decodeURIComponent(req.url.split("?")[0])));
  if (!path.startsWith(normalize(root))) { res.statusCode = 403; return res.end(); }
  try { res.setHeader("Content-Type", TYPES[extname(path)] || "application/octet-stream"); res.end(await readFile(path)); }
  catch { res.statusCode = 404; res.end("not found"); }
}).listen(PORT, () => {
  console.log(`Free Sports TV: ${URL_}  (close this window to stop)`);
  // start.bat passes --open: open the browser only once the server is actually listening.
  if (process.argv.includes("--open")) exec(`start "" ${URL_}`);
}).on("error", async e => {
  process.exitCode = 1;
  if (e.code !== "EADDRINUSE") return console.error(e);
  // Open the browser only if what's on the port is this app, not some other one.
  const mine = await fetch(`${URL_}/manifest.webmanifest`).then(r => r.json()).then(m => m.name === "Free Sports TV").catch(() => false);
  if (mine) { console.log("Free Sports TV is already running."); exec(`start "" ${URL_}`); process.exitCode = 0; }
  else console.log(`Port ${PORT} is used by another app. Run with a different port, e.g.:  set PORT=4761 && node dev-server.js --open`);
});
