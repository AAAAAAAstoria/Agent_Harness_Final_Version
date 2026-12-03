# Knowledge chunk preparation

The project now includes offline chunk preparation and a serialized BM25 lexical index. Neither changes the web application, calls an LLM, or implements tool calling.

## BM25 index and local queries

Install Node.js 22 or later, then run from the project root:

```sh
npm install
npm run build:bm25
npm run query:knowledge -- "cash assistance targeting criteria"
npm run query:knowledge -- "livestock feed preparedness" --limit 3 --json
npm test
```

The exact Lunr 2.3.9 dependency and `pnpm-lock.yaml` are included; `pnpm install --frozen-lockfile` is also supported. No API key or network access is required for index building or queries after installing dependencies. Rebuild chunks first if source documents change, then rebuild BM25. The loader checks corpus, index, engine and lexicon fingerprints and refuses stale artifacts.

`rag/bm25.js` exports `loadIndex().search(question, options)` for later Node.js backend use. Building creates `knowledge/processed/bm25-index.json` and `bm25-manifest.json`. Source texts and citations are read unchanged from `chunks.jsonl`. The frontend is not loading this index yet.

Ranking uses [Lunr's BM25-based scoring](https://lunrjs.com/guides/searching.html) with k1=1.2, b=0.75 and field boosts: body 1, section 1.5, title 0.5, topics 0.5. Normalization folds English case/diacritics and punctuation; Lunr removes stopwords and applies Porter stemming. The serialized index is loaded using the library's supported [prebuilt-index API](https://lunrjs.com/guides/index_prebuilding.html). This is lexical retrieval, not embeddings or semantic search.

`rag/lexicon.js` defines nine small, explicit synonym groups. Phrase matching adds query terms at a lower boost (0.35); original terms retain boost 1. Expansion is not recursive and does not modify evidence. For example, `cash assistance` expands toward `cash transfer`. These are retrieval aids, not assertions of operational equivalence between the terms.

Queries are literal natural-language text, not executable Lunr query syntax. Multiple terms use OR matching. By default, results include Mongolia and Global sources; `--country` selects another named scope plus Global, and `--all-countries` disables filtering. Country filtering is applied to the complete ranked list before truncation. This means BM25 corpus statistics remain global; they are not recomputed per country. `--no-expansion` disables synonyms. Limits range from 1 to 20.

Results include scores, matched terms, terms absent from the index, full evidence text, source URLs and all chunk provenance. Scores are relevance rankings, not confidence, disaster probabilities or proof that an answer exists. A question about bitcoin prices may still return a passage containing the word price; the tool explicitly labels all results as candidate evidence. No-match results are empty. Dates remain source metadata: historical reports are not made current by retrieval. There is no semantic reranking, evidence-sufficiency classifier or automatic refusal yet. The separate 15-20-question relevance evaluation remains the next step; current tests are structural checks and a few retrieval smoke checks, not that complete evaluation.

## Rebuild

Use Python 3.10 or later:

```sh
python3 -m pip install -r scripts/requirements-knowledge.txt
python3 scripts/build_knowledge_chunks.py
python3 -m unittest discover -s tests -p 'test_chunking.py'
```

Run from the project root. No network access or API key is needed after installing the two parsing dependencies. Python is used for offline preparation only; the later Node.js backend can load the resulting JSONL directly.

## Outputs

- `knowledge/processed/chunks.jsonl`: one evidence chunk per line, including its unique ID and provenance.
- `knowledge/processed/manifest.json`: corpus fingerprint, source inventory, exclusion counts and chunk sizes.
- `knowledge/processed/preview.md`: one inspection sample per source. Samples are not ranked search results.

Only the 15 numbered Markdown source files are loaded. Monitoring JSON, PDFs, source manifests, READMEs and processed artifacts are not indexed as evidence. PDFs are read only for publisher-supplied bookmarks. No text is recovered from omitted graphics or tables.

## Boundaries and citations

Authored Markdown headings define sections. For PDF conversions, exact source-heading matches against PDF bookmarks add chapter and section paths. Root bookmarks supply chapter context across pages. Explicit commitment, principle and standard headings are recognized. CHS commitments keep their numbered requirements together where possible. A document without reliable chapter headings uses a clearly marked `pdf_page_fallback`; this is a page locator, not an invented chapter. PDF page labels are distinct from one-based viewer page numbers.

Sections up to 750 words stay intact. Longer sections are packed around a 450-word target at paragraph/list boundaries. A single oversized paragraph or list is retained and flagged rather than truncated. Introduction paragraphs ending in a colon stay with their following block. Omission markers force a chunk boundary so evidence is not joined across missing content. This favors source integrity over a strict size cap; it cannot restore procedures already lost during PDF conversion.

IDs include the document ID and a content digest of the section, pages and text, plus an occurrence discriminator for identical chunks. Rebuilding identical inputs is deterministic. Unrelated section additions do not renumber existing chunks. Changes to chunk text, headings, page locations or boundary configuration can legitimately change IDs. Source hashes separately identify the exact document revision.

Every chunk retains exact Markdown line spans, section origin, PDF pages and page labels, source URL, local PDF locator where available, publisher, publication date, event period, version, country, source type, conversion status and review limitations. A source URL is a provenance link, not proof that the content has been independently verified. The original five short project summaries remain explicitly labeled as legacy summaries, not certified publisher transcripts. Translated digests remain labeled unofficial, and dated historical sources are not live alerts.

## Exclusions and limits

Conversion instructions, provenance navigation, explicit omitted-content markers, repeated headers/footers, page numbers, recognized reference/contents sections, publication boilerplate and Markdown tables are excluded. The first narrative pages were checked in the supplied conversions and are recorded in the manifest; preceding covers, credits, contents and abbreviation pages are excluded. Revisit this configuration when replacing a PDF with a different edition. Raw PDF prose has imperfect line breaks and some headings are not recoverable with certainty; the system records fallback locators rather than inventing titles. Exclusion rules are conservative and may remove useful short fragments. Chunk checks validate provenance and structure, not factual correctness. BM25 and synonym expansion are now implemented; the separate 15-20-question retrieval evaluation and model/tool integration remain next steps.
