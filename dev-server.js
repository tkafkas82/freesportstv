// Local preview without the Vercel CLI: `node dev-server.js` -> http://localhost:3000
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { exec } from "node:child_process";
import handler from "./api/events.js";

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
}).listen(3000, () => {
  console.log("Free Sports TV: http://localhost:3000  (close this window to stop)");
  // start.bat passes --open: open the browser only once the server is actually listening.
  if (process.argv.includes("--open")) exec('start "" http://localhost:3000');
}).on("error", e => {
  if (e.code === "EADDRINUSE") { console.log("Port 3000 is already in use - the app is probably already running."); exec('start "" http://localhost:3000'); }
  else console.error(e);
  process.exitCode = 1;
});
