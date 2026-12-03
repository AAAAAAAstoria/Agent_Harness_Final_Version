"use strict";

const { buildIndex } = require("../rag/bm25.js");
try {
  const result = buildIndex();
  console.log(JSON.stringify({ engine: result.engine, documents: result.document_count, chunks: result.chunk_count,
    index_sha256: result.index_sha256 }, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
