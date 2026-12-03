const fs = require("node:fs/promises");
const path = require("node:path");
const nso = require("../nso-data.js");

(async () => {
  const data = await nso.load();
  const output = path.join(__dirname, "../assets/nso-snapshot.json");
  await fs.writeFile(output, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`Saved ${Object.keys(data.series.livestock.values).length} provinces of NSO data to ${output}.`);
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
