const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
if (fs.existsSync(path.join(__dirname, ".env"))) process.loadEnvFile(path.join(__dirname, ".env"));
const reportsHandler = require("./api/reports.js");
const nsoHandler = require("./api/nso.js");
const chatHandler = require("./api/chat.js");

const root = __dirname;
const port = Number(process.env.PORT || 8000);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".geojson": "application/geo+json", ".svg": "image/svg+xml", ".png": "image/png", ".md": "text/plain" };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/reports") return reportsHandler(req, res);
  if (url.pathname === "/api/nso") return nsoHandler(req, res);
  if (url.pathname === "/api/chat") return chatHandler(req, res);
  let filename;
  try { filename = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end(); return; }
  filename = filename === "/" ? "/index.html" : filename;
  const resolved = path.resolve(root, "." + filename);
  if (!resolved.startsWith(root + path.sep) || filename.split("/").some((part) => part.startsWith(".")) || ["/server.js", "/package.json"].includes(filename) || filename.startsWith("/api/")) {
    res.writeHead(404).end("Not found"); return;
  }
  fs.stat(resolved, (error, stat) => {
    if (error || !stat.isFile()) { res.writeHead(404).end("Not found"); return; }
    res.writeHead(200, { "Content-Type": `${types[path.extname(resolved)] || "application/octet-stream"}; charset=utf-8`, "Cache-Control": "no-cache" });
    fs.createReadStream(resolved).on("error", () => res.destroy()).pipe(res);
  });
});
server.on("error", (error) => {
  console.error(error.code === "EADDRINUSE" ? `Port ${port} is in use. Run with PORT=${port + 1} node server.js.` : error.message);
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () => console.log(`Dzud Response Desk: http://localhost:${port}`));
