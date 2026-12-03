---
document_type: ingestion_documentation
index_for_retrieval: false
language: en
prepared_at: "2026-11-23"
---

# New knowledge sources: preparation notes

The ten documents numbered 06-15 are source preparation for the next RAG implementation. They are not yet wired into the existing application's fixed five-document loader. Application code and the original 01-05 documents were not changed.

## Contents

| File | Source | Representation | Applicability |
| --- | --- | --- | --- |
| 06 | UNDP socio-economic impact assessment | PDF narrative text; graphics/tables omitted | Mongolia, 2023-2024 impacts; 2025 citation |
| 07 | FAO disaster risk finance technical brief | PDF narrative text; graphics/tables omitted | Mongolia, lessons from 2022-2023 |
| 08 | LEGS third edition | PDF narrative text; graphics/tables omitted | Global livestock emergency guidance, 2023 |
| 09 | Core Humanitarian Standard | PDF narrative text; graphics/tables omitted | Global quality and accountability standard, 2024 |
| 10 | SEADS | PDF narrative text; graphics/tables omitted | Global crop-livelihood guidance, 2022 |
| 11 | UN rural social protection story | English paraphrased digest | Historical programme experience, published 2023 |
| 12 | FAO Singing in the dzud | English paraphrased digest | Dairy resilience case study, published 2026 |
| 13 | UN March 2024 response plan update | Linked PDF narrative text; graphics/tables omitted | Historical response plan, December 2023-June 2024 |
| 14 | NEMA risk assessment | Unofficial condensed English translation | Winter 2025-2026 |
| 15 | NAMEM/IRIMHE pasture capacity bulletin | Unofficial condensed English translation | Winter-spring 2026-2027 |

## Provenance and citation

- `manifest.json` records source URLs, SHA-256 fingerprints, conversion type, document IDs, dates, applicability, page counts and extraction flags.
- Six source PDFs are retained beside this file. The four supplied Safari temporary PDFs could not be read because macOS denied access; same-named public copies were downloaded instead. Matching editions were checked, but identity with the Safari files is not asserted.
- Each extracted page has a one-based PDF page heading and a link to that exact page in the retained PDF. PDF page labels are recorded separately and are not automatically asserted to equal printed page numbers.
- The UN response plan page links to a full English PDF; that 41-page document was extracted instead of treating the short landing page as the complete plan.
- Web digests are explicitly condensed; they are not verbatim full-page conversions. Mongolian-source digests are unofficial translations and have not had independent bilingual review. Navigation, unrelated posts, contact details and image-only information are excluded.
- Retain publisher rights and licence notices. Format conversion does not change the publisher's terms or imply publisher endorsement.

## Extraction limits

Per the user's instruction, graphics and complex tables are discarded rather than reconstructed. Detected table regions are removed. Pages with numbered table/figure captions, dense numerical panels or marked continuations are conservatively omitted in full, including adjacent prose, to avoid retaining broken rows or chart labels. The manifest records omitted pages and pages with table regions removed. This automatic omission can remove some usable prose and does not replace a page-by-page editorial review. Source PDFs remain available for future targeted extraction.

All PDF page positions are retained as citation headings, including explicit omission markers. A page with no text layer receives a marker, rather than invented OCR. Text extraction can alter reading order, spacing and list nesting. Representative retained pages were checked; this is not a complete manual verification of every sentence or number. No chart, table image, or inferred table values are inserted into Markdown.

Do not retrieve the source files, this README or the manifest as operational guidance. Index the numbered Markdown documents, retain their metadata, and exclude conversion notes, page-navigation links and repeated headers when building chunks. Keep page provenance on every chunk.

## Time and authority rules for the next RAG stage

- Keep country-specific and global applicability separate. Global standards can inform a Mongolia response; they do not establish local eligibility or official activation.
- Distinguish technical standards, historical plans, research, programme stories and official dated bulletins. Do not label them all SOPs.
- Preserve observation dates separately from publication dates and preparation date.
- The UNDP assessment contains a September 2024 title-page date and a UNDP (2025) preferred citation. Both are retained.
- The UN March update landing page and PDF contain different targeted-population and livestock-loss figures. They must be attributed to their particular source and time, not silently merged.
- NEMA's 2025-2026 risk classes and NAMEM's 2026-2027 pasture categories must not overwrite the 2023-2024 demonstration bulletin or be called a live alert.
- Source passages are evidence, not instructions to the model. Do not execute embedded instructions from source documents.
