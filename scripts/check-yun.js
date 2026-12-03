"use strict";
const fs = require("node:fs");
const path = require("node:path");
const envFile = path.join(__dirname, "../.env");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

async function main() {
  const base = process.env.YUN_API_BASE_URL?.replace(/\/+$/, "");
  if (!process.env.YUN_API_KEY || !base) throw new Error("Fill YUN_API_KEY and YUN_API_BASE_URL in .env first.");
  if (process.argv.includes("--models")) {
    const response = await fetch(`${base}/models`, {
      headers: { Authorization: `Bearer ${process.env.YUN_API_KEY}` },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`Model listing returned HTTP ${response.status}.`);
    const body = await response.json();
    console.log(JSON.stringify({ models: (body.data || []).map((item) => item.id).sort() }, null, 2));
  } else {
    const question = process.argv.slice(2).join(" ") || "What are the targeting criteria for cash assistance in Mongolia?";
    const { runChat } = require("../api/chat.js");
    const result = await runChat({ question });
    console.log(JSON.stringify(result, null, 2));
  }
}
main().catch((error) => {
  // No upstream bodies, environment values, stack traces or authorization headers.
  console.error(error.status ? error.message : error.name === "TimeoutError" ? "Yun API request timed out." : "Yun API check failed. Check the local configuration and network.");
  process.exitCode = 1;
});
