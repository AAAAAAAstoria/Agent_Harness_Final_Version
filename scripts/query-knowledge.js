"use strict";

const { loadIndex } = require("../rag/bm25.js");
const args = process.argv.slice(2);
try {
  const options = {};
  let json = false;
  const parts = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--json") json = true;
    else if (arg === "--no-expansion") options.expandSynonyms = false;
    else if (arg === "--all-countries") options.country = null;
    else if (arg === "--limit" || arg === "--country") {
      const value = args[++i];
      if (!value) throw new Error(`${arg} needs a value.`);
      options[arg === "--limit" ? "limit" : "country"] = arg === "--limit" ? Number(value) : value;
    } else if (arg.startsWith("--")) throw new Error(`Unknown option: ${arg}`);
    else parts.push(arg);
  }
  if (!parts.length) throw new Error('Usage: node scripts/query-knowledge.js "cash assistance targeting criteria" [--limit 5] [--country Mongolia] [--json] [--no-expansion]');
  const result = loadIndex().search(parts.join(" "), options);
  if (json) console.log(JSON.stringify(result, null, 2));
  else {
    console.log(`Query: ${result.query}\nScope: ${result.country || "All countries"} (global guidance included)\nExpanded terms: ${result.expanded_terms.join(", ") || "None"}\nTerms absent from index: ${result.unmatched_original_terms.join(", ") || "None"}\n${result.evidence_status}\n`);
    if (!result.results.length) console.log("No matching evidence. No answer has been inferred.");
    result.results.forEach((c, i) => {
      console.log(`${i + 1}. ${c.title}\nID: ${c.id}\nBM25 score: ${c.score.toFixed(4)} (not confidence)\nSection: ${c.section_path.join(" > ")}\nPDF pages: ${c.pdf_pages.join(", ") || "Not applicable"}\nSource: ${c.citation_url}\nType: ${c.document_type} | Published: ${c.publication_date || "Not specified"}\n${c.text}\n`);
    });
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
