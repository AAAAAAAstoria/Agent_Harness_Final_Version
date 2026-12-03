# Dzud Response Desk

A Mongolia dzud evidence and action desk with a satellite map, a NEMA 2025–2026 provincial risk overlay, ReliefWeb reports and a server-side, tool-based retrieval assistant.

The visitor opens the site and asks a question. No visitor API key or settings are required.

## Chat architecture

```text
Browser POST /api/chat
  → Yun API model requests search_knowledge(query, limit)
  → server searches the BM25 index (15 documents / 582 passages)
  → original passages + dates + pages + source IDs return to the model
  → model generates a cited answer
  → browser displays the answer and clickable evidence sources
```

The server uses the OpenAI-compatible Chat Completions protocol. `YUN_API_KEY`, `YUN_API_BASE_URL` and `YUN_MODEL` come from server environment variables. The key never goes into browser requests or source code. The default tested model is `gpt-4.1-mini` on `https://api.zyai.online/v1`. Other models must support Chat Completions function calling, including a named `tool_choice`.

A request allows at most three model turns: required retrieval, optional further retrieval, then a final answer. Retrieval is limited to Mongolia and global guidance, at most six passages per search. Source IDs refer to passages actually returned in that request. Unknown IDs and answers that skip retrieval or fail to cite retrieved evidence are rejected. This checks citation identity, not the truth or completeness of every generated claim. Evidence includes historical plans and legacy project summaries; their dates and review caveats remain visible. Failures produce an error, never a disguised template answer.

Follow-up conversation is bounded and kept in the current page only. Selecting a ReliefWeb report sends its ID; the backend loads that report's evidence itself. Map selections still control province statistics and report ordering without sending NSO figures to the model.

## Local development

Requires Node.js 22 or later and the `lunr` dependency. From the project directory:

```bash
pnpm install --frozen-lockfile
cp .env.example .env
```

Fill `YUN_API_KEY` in `.env`; the base URL and tested model are already shown in the example. Do not upload `.env`. Run:

```bash
node server.js
```

Open `http://localhost:8000`, rather than opening `index.html` as a file. If needed, use `PORT=8012 node server.js` and open that port. The server reads `.env` locally; Vercel reads its dashboard environment variables.

Useful commands:

```bash
node --test tests/*.test.js
node scripts/build-site.js
node scripts/check-yun.js --models
node scripts/check-yun.js "What are the targeting criteria for cash assistance in Mongolia?"
node scripts/query-knowledge.js "cash assistance targeting criteria" --json
node scripts/build-bm25-index.js
```

The model checks use the real configured account and consume API usage. No key is printed. `search_knowledge` lives in `rag/search-knowledge.js`; the tool orchestration and HTTP handler live in `api/chat.js`.

## Deploy once, update through GitHub

See [DEPLOYMENT.md](./DEPLOYMENT.md) for the Chinese walkthrough.

1. Upload this project to GitHub, including `api/`, `rag/`, `knowledge/processed/`, `scripts/`, the lockfile and `vercel.json`. Keep `.env`, `node_modules/` and generated `public/` out of Git.
2. In Vercel, import that GitHub repository. Framework: **Other**, project root: repository root. `vercel.json` sets the build command and static output directory.
3. Set the three environment variables for Production (and Preview if needed): `YUN_API_KEY`, `YUN_API_BASE_URL=https://api.zyai.online/v1`, `YUN_MODEL=gpt-4.1-mini`.
4. Deploy and open the production `.vercel.app` URL. Verify a question produces an LLM answer with clickable sources, then open the URL in a signed-out/private browser before sending it to the teacher.
5. Future commits to the connected production branch (normally `main`) trigger automatic production deployments. Environment-variable changes require a new deployment.

The static build copies only browser files and `assets/` to `public/`. API functions deploy separately. `api/chat.js` explicitly includes `knowledge/processed/**` so serverless retrieval can read its index and corpus. It has a 120-second execution budget; its upstream deadline is 105 seconds. If the project uses legacy non-Fluid function limits, enable Fluid Compute or adjust the budget to the account's supported limit.

Official Vercel references: [GitHub integration](https://vercel.com/docs/git/vercel-for-github), [configuration](https://vercel.com/docs/project-configuration/vercel-json), [Node.js functions](https://vercel.com/docs/functions/runtimes/node-js), [function duration](https://vercel.com/docs/functions/configuring-functions/duration).

## Map and source boundaries

The satellite slider covers 1 December 2023 through 30 April 2024. NASA GIBS MODIS Terra snow colors show the NDSI detection index, not snow-covered area percentages, snow depth or a dzud rating. Cloud and missing-data pixels do not imply snow-free land. The risk overlay uses NEMA's winter 2025–2026 assessment, published 20 November 2025, for all 21 aimags. Red = Very high, orange = High, yellow = Medium, green = Low. Ulaanbaatar is unrated and transparent. Changing the satellite date does not change seasonal risk colors.

NSO livestock and herder-household values are annual stock counts, not losses. Livestock values in thousands are converted to heads; herder-household values remain in thousands. Poverty is the fixed 2020 provincial estimate from Figure 1.22(a) of the NSO / World Bank Mongolia 2020 Poverty Report, not a current impact indicator. Sources, units and dates are preserved in the snapshots and metadata.

ReliefWeb `/api/reports` uses the approved appname `WV-MongoliaAgentHarness-ri6eg`. It fetches English Mongolia dzud reports, caches successful responses for five minutes and preserves dates and explicit place mentions. Saved report evidence is labeled when live refresh fails. A place mention is not a province-level measurement; national totals are never allocated to provinces. `/api/nso` caches annual figures for 24 hours. The map and reports can use bundled snapshots when upstream services fail; chat requires the configured backend and model service.

Leaflet 1.9.4 and its BSD license are bundled locally. Province boundaries are geoBoundaries gbOpen MNG ADM1, from OpenStreetMap/Wambacher under ODbL 1.0. NASA, boundary, NSO, World Bank and ReliefWeb source attribution remains on the page. `assets/monitoring-sources.json` records layer and boundary provenance.
