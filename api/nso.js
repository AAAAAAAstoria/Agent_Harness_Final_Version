const nso = require("../nso-data.js");

let cached = null;
let expiresAt = 0;
let pending = null;

async function getNso() {
  if (cached && Date.now() < expiresAt) return cached;
  if (!pending) {
    pending = nso.load().then((result) => {
      cached = result;
      expiresAt = Date.now() + 86400000;
      return result;
    }).finally(() => { pending = null; });
  }
  return pending;
}

async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.statusCode = 405;
    return res.end(JSON.stringify({ error: "Method not allowed." }));
  }
  try {
    const data = await getNso();
    res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400");
    res.statusCode = 200;
    res.end(JSON.stringify(data));
  } catch {
    res.setHeader("Cache-Control", "no-store");
    res.statusCode = cached ? 200 : 502;
    res.end(JSON.stringify(cached ? { ...cached, stale: true } : { error: "NSO data is temporarily unavailable." }));
  }
}

module.exports = handler;
module.exports.getNso = getNso;
