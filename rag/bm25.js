"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const lunr = require("lunr");
const lexicon = require("./lexicon.js");

const VERSION = "1.0.0";
const DEFAULT_DIR = path.join(__dirname, "../knowledge/processed");
const FIELDS = { text: 1, section: 1.5, title: 0.5, topics: 0.5 };
const hash = (text) => crypto.createHash("sha256").update(text).digest("hex");

function normalize(value) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

function tokens(value) {
  return [...new Set(lunr.tokenizer(normalize(value)).map((t) => t.toString())
    .filter((t) => lunr.stopWordFilter(new lunr.Token(t))))];
}

function expand(query) {
  const original = tokens(query);
  const normalized = ` ${normalize(query)} `;
  const matchedGroups = lexicon.groups.filter((group) => group.some((phrase) => normalized.includes(` ${normalize(phrase)} `)));
  const added = [...new Set(matchedGroups.flatMap((group) => group.flatMap(tokens)))].filter((t) => !original.includes(t));
  return { original, added, matchedGroups };
}

function buildIndex(directory = DEFAULT_DIR) {
  const chunksText = fs.readFileSync(path.join(directory, "chunks.jsonl"), "utf8");
  const sourceManifest = JSON.parse(fs.readFileSync(path.join(directory, "manifest.json"), "utf8"));
  if (hash(chunksText) !== sourceManifest.chunks_sha256) throw new Error("Chunk corpus fingerprint mismatch. Rebuild knowledge chunks first.");
  const chunks = chunksText.trim().split(/\r?\n/).map(JSON.parse);
  if (!chunks.length || chunks.length !== sourceManifest.chunk_count || new Set(chunks.map((c) => c.id)).size !== chunks.length) {
    throw new Error("Chunk corpus is empty, incomplete or contains duplicate IDs.");
  }
  const index = lunr(function () {
    this.ref("id");
    this.b(0.75);
    this.k1(1.2);
    for (const [field, boost] of Object.entries(FIELDS)) this.field(field, { boost });
    for (const chunk of chunks) {
      if (!chunk.id || typeof chunk.text !== "string" || !chunk.section_path?.length || !chunk.source_url) throw new Error("Chunk lacks evidence metadata.");
      this.add({ id: chunk.id, text: normalize(chunk.text), section: normalize(chunk.section_path.join(" ")),
        title: normalize(chunk.title), topics: normalize(chunk.topics.join(" ")) });
    }
  });
  const indexText = JSON.stringify(index.toJSON()) + "\n";
  const manifest = {
    schema_version: "1.0", builder_version: VERSION, engine: "lunr", engine_version: lunr.version,
    ranking: "BM25 with field boosts; Lunr vector scoring", parameters: { k1: 1.2, b: 0.75, fields: FIELDS },
    normalization: "English lowercase, diacritic normalization, alphanumeric tokenization, Lunr stopwords and Porter stemming",
    lexicon_version: lexicon.version, lexicon_sha256: hash(JSON.stringify(lexicon)),
    chunks_sha256: hash(chunksText), index_sha256: hash(indexText), chunk_count: chunks.length,
    document_count: new Set(chunks.map((c) => c.document_id)).size,
    scope: "Offline lexical retrieval only. Scores are not probabilities or evidence sufficiency judgments.",
  };
  fs.writeFileSync(path.join(directory, "bm25-index.json"), indexText);
  fs.writeFileSync(path.join(directory, "bm25-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  return manifest;
}

function loadIndex(directory = DEFAULT_DIR) {
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, "bm25-manifest.json"), "utf8"));
  const chunksText = fs.readFileSync(path.join(directory, "chunks.jsonl"), "utf8");
  const indexText = fs.readFileSync(path.join(directory, "bm25-index.json"), "utf8");
  if (manifest.engine_version !== lunr.version || manifest.builder_version !== VERSION ||
      manifest.chunks_sha256 !== hash(chunksText) || manifest.index_sha256 !== hash(indexText) ||
      manifest.lexicon_sha256 !== hash(JSON.stringify(lexicon))) {
    throw new Error("BM25 artifacts are stale or damaged. Run npm run build:bm25.");
  }
  const chunks = chunksText.trim().split(/\r?\n/).map(JSON.parse);
  const byId = new Map(chunks.map((c) => [c.id, c]));
  if (chunks.length !== manifest.chunk_count || byId.size !== chunks.length) throw new Error("Chunk count or IDs do not match the index.");
  const index = lunr.Index.load(JSON.parse(indexText));
  const vocabulary = new Set(Object.keys(index.invertedIndex));

  function search(query, { limit = 5, country = "Mongolia", expandSynonyms = true } = {}) {
    if (typeof query !== "string" || query.length > 2000) throw new TypeError("Query must be a string of at most 2000 characters.");
    if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw new RangeError("Limit must be an integer between 1 and 20.");
    if (country !== null && (typeof country !== "string" || !country.trim())) throw new TypeError("Country must be a name or null.");
    const plan = expand(query);
    const unmatched = plan.original.filter((token) => {
      const stem = lunr.stemmer(new lunr.Token(token)).toString();
      return !vocabulary.has(stem);
    });
    const status = { query, original_terms: plan.original, expanded_terms: expandSynonyms ? plan.added : [],
      unmatched_original_terms: unmatched, country,
      evidence_status: "Candidates only; lexical matches do not establish that the question can be answered." };
    if (!plan.original.length) return { ...status, results: [] };
    const ranked = index.query((q) => {
      for (const token of plan.original) q.term(token, { boost: 1 });
      if (expandSynonyms) for (const token of plan.added) q.term(token, { boost: 0.35 });
    });
    const results = ranked.map((hit) => {
      const chunk = byId.get(hit.ref);
      if (!chunk) throw new Error("Index references an unknown chunk.");
      return { ...chunk, score: hit.score, matched_terms: Object.keys(hit.matchData.metadata).sort() };
    }).filter((c) => country === null || normalize(c.country) === normalize(country) || normalize(c.country) === "global")
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id, "en")).slice(0, limit);
    return { ...status, results };
  }
  return { manifest, search };
}

module.exports = { buildIndex, loadIndex, normalize, expand, hash, DEFAULT_DIR };
