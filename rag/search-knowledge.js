"use strict";

const { loadIndex } = require("./bm25.js");
let retriever;

const definition = {
  type: "function",
  function: {
    name: "search_knowledge",
    description: "Search the Mongolia dzud SOP and humanitarian reference library. Use concise English keywords even for questions in other languages. Returns original evidence passages, source URLs, pages, dates and review caveats. Matches alone do not prove a claim.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "English search terms for the question or a missing piece of evidence." },
        limit: { type: "integer", minimum: 1, maximum: 6, description: "Number of passages, default 5." },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
};

function searchKnowledge(args) {
  if (!args || typeof args !== "object" || Array.isArray(args) ||
      Object.keys(args).some((key) => !["query", "limit"].includes(key)) ||
      typeof args.query !== "string" || !args.query.trim() || args.query.length > 2000 ||
      (args.limit !== undefined && (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 6))) {
    throw new TypeError("search_knowledge requires a nonempty query (at most 2000 characters) and limit 1–6.");
  }
  retriever ||= loadIndex();
  return retriever.search(args.query, { limit: args.limit ?? 5, country: "Mongolia" });
}

module.exports = { definition, searchKnowledge };
