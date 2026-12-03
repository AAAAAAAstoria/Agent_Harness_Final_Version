const { buildUrl, normalizeResponse } = require("../reports-data.js");

let cached = null;
let expiresAt = 0;
let pending = null;

async function getReports() {
  if (cached && Date.now() < expiresAt) return { ...cached, cached: true };
  if (!pending) {
    pending = (async () => {
      const response = await fetch(buildUrl(), { signal: AbortSignal.timeout(18000) });
      if (!response.ok) throw new Error(`ReliefWeb returned HTTP ${response.status}.`);
      cached = normalizeResponse(await response.json());
      expiresAt = Date.now() + 300000;
      return { ...cached, cached: false };
    })().finally(() => { pending = null; });
  }
  return pending;
}

async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.statusCode = 405;
    return res.end(JSON.stringify({ error: "Method not allowed." }));
  }
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  try {
    const result = await getReports();
    res.setHeader("Cache-Control", "public, max-age=60, s-maxage=300");
    res.statusCode = 200;
    res.end(JSON.stringify(result));
  } catch {
    // Keep the last successful observation timestamp when serving stale evidence.
    res.setHeader("Cache-Control", "no-store");
    res.statusCode = cached ? 200 : 502;
    res.end(JSON.stringify(cached
      ? { ...cached, stale: true, warning: "Live refresh failed. Showing the last successful response." }
      : { error: "ReliefWeb is unavailable. Please retry." }));
  }
}

module.exports = handler;
module.exports.getReports = getReports;
