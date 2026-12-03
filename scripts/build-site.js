"use strict";
// Only browser assets enter the static deployment. Server code, .env, test data
// and the raw retrieval corpus are never copied to the public directory.
const fs = require("node:fs");
const path = require("node:path");
const output = path.join(__dirname, "../public");
fs.mkdirSync(output, { recursive: true });
for (const name of ["index.html", "app.js", "styles.css", "satellite.js", "satellite.css", "reports.js", "reports.css", "reports-data.js", "nso-data.js", "poverty-data.js", "risk-data.js", "assets"]) {
  fs.cpSync(path.join(__dirname, "..", name), path.join(output, name), { recursive: true });
}
console.log("Static site built in public/; API handlers are deployed separately.");
