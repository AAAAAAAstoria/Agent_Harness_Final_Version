"""Offline section-aware evidence preparation; no search or LLM calls."""

from collections import Counter
from dataclasses import dataclass, replace
import hashlib
import json
from pathlib import Path
import re
import unicodedata

import yaml
from pypdf import PdfReader

VERSION = "1.0.0"
TARGET_WORDS = 450
MAX_WORDS = 750
ADMIN = re.compile(r"^(?:conversion and citation notes|contents|table of contents|list of (?:figures|tables)|praise for this book|references(?: and further reading)?|recommended reading|bibliography|index|acknowledg\w*(?: and contributors)?|copyright|general disclaimers|abbreviations(?: and acronyms)?)$", re.I)
PAGE = re.compile(r"^PDF page (\d+)$")
# Verified against the supplied conversions: covers, credits, contents and
# abbreviation lists precede these first narrative PDF pages.
NARRATIVE_START = {"06_": 14, "07_": 7, "08_": 15, "09_": 4, "10_": 8, "13_": 2}


def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()


def norm(text):
    return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKC", text).lower()).strip()


@dataclass(frozen=True)
class Block:
    text: str
    start: int
    end: int
    level: int = 0
    page: int | None = None
    page_label: str | None = None


def parse(text):
    lines = text.splitlines()
    if not lines or lines[0] != "---":
        raise ValueError("Missing YAML front matter")
    end = lines.index("---", 1)
    meta = yaml.safe_load("\n".join(lines[1:end]))
    if not isinstance(meta, dict):
        raise ValueError("Front matter must be a mapping")
    meta = {str(k).lower().replace(" ", "_"): v for k, v in meta.items()}
    blocks = []
    i = end + 1
    page = label = None
    while i < len(lines):
        if not lines[i].strip():
            i += 1
            continue
        h = re.match(r"^(#{1,6})\s+(.+?)\s*$", lines[i])
        if h:
            match = PAGE.fullmatch(h[2])
            if match:
                page, label = int(match[1]), None
            blocks.append(Block(h[2], i+1, i+1, len(h[1]), page, label))
            i += 1
            continue
        j = i + 1
        while j < len(lines) and lines[j].strip() and not re.match(r"^#{1,6}\s+", lines[j]):
            j += 1
        value = "\n".join(lines[i:j])
        if value.startswith("PDF page label: "):
            label = value.removeprefix("PDF page label: ")
        blocks.append(Block(value, i+1, j, 0, page, label))
        i = j
    return meta, blocks


def bookmarks(pdf):
    if pdf is None:
        return []
    reader = PdfReader(pdf)
    output = []

    def walk(nodes, parents=()):
        previous = parents
        for node in nodes:
            if isinstance(node, list):
                walk(node, previous)
            else:
                page = reader.get_destination_page_number(node)
                if page is None or page < 0:
                    raise ValueError(f"Invalid PDF bookmark: {node.title}")
                previous = parents + (" ".join(str(node.title).split()),)
                output.append({"page": page+1, "path": previous})

    walk(reader.outline)
    return output


def pack(blocks, target=TARGET_WORDS, maximum=MAX_WORDS):
    """Never split a paragraph or list. Keep introductions with following blocks."""
    if sum(len(b.text.split()) for b in blocks) <= maximum:
        return [blocks] if blocks else []
    groups, group, size = [], [], 0
    for block in blocks:
        count = len(block.text.split())
        if group and not group[-1].text.endswith(":") and (size >= target or size+count > maximum):
            groups.append(group)
            group, size = [], 0
        group.append(block)
        size += count
    if group:
        groups.append(group)
    return groups


def chunk_document(path):
    path = Path(path)
    original = path.read_text(encoding="utf-8")
    raw, blocks = parse(original)
    title = raw.get("title") or next((b.text for b in blocks if b.level == 1), path.stem)
    legacy = "document_id" not in raw
    meta = {
        "document_id": raw.get("document_id", path.stem), "filename": path.name,
        "title": title, "source_url": raw.get("source_url"),
        "publisher": raw.get("publisher", raw.get("source")),
        "country": raw.get("country", "Global" if "world_vision" in path.name else "Unspecified"),
        "publication_date": str(raw.get("publication_date", "")) or None,
        "version": raw.get("edition", raw.get("version", raw.get("conversion_version"))),
        "event_period": raw.get("event_period"),
        "document_type": raw.get("document_type", "project_sop_summary"),
        "conversion_type": raw.get("conversion_type", "legacy_project_summary"),
        "source_language": raw.get("source_language", "en"), "language": raw.get("language", "en"),
        "topics": raw.get("topics", []), "coverage": raw.get("coverage"),
        "review_status": raw.get("review_status", "Legacy project summary; source fidelity and version not independently verified."),
        "retrieval_role": raw.get("retrieval_role", "Project summary; verify against original source."),
        "source_conflict_note": raw.get("source_conflict_note"),
        "is_live_alert": False, "legacy_summary": legacy,
        "document_sha256": sha(original), "local_source_pdf": raw.get("local_source_pdf"),
    }
    if not isinstance(meta["source_url"], str) or not meta["source_url"].startswith(("http://", "https://")):
        raise ValueError(f"Missing source link: {path.name}")
    pdf = path.parent / meta["local_source_pdf"] if meta["local_source_pdf"] else None
    outline = bookmarks(pdf)
    roots = [e for e in outline if len(e["path"]) == 1]
    first_page = next((page for prefix,page in NARRATIVE_START.items() if path.name.startswith(prefix)), 1)
    per_page = {}
    for block in blocks:
        if block.page and not block.level:
            per_page.setdefault(block.page, []).append(block)
    counts = Counter()
    for entries in per_page.values():
        counts.update({norm(b.text) for b in entries[:4]+entries[-3:] if len(b.text.split()) <= 18})
    furniture = {t for t,c in counts.items() if c >= 4}
    excluded = Counter()
    sections, active = [], []
    section, origin = (title,), "document_title"
    chapter, admin, md_path = None, False, []

    def flush():
        nonlocal active
        if active:
            sections.append((section, origin, active))
            active = []

    for block in blocks:
        text = block.text.strip()
        if block.level and PAGE.fullmatch(text):
            root = next((e for e in reversed(roots) if e["page"] <= block.page), None)
            if root and root["path"][0] != chapter:
                flush()
                chapter = root["path"][0]
                section, origin = (chapter,), "pdf_bookmark"
                admin = bool(ADMIN.fullmatch(chapter))
            if not roots and not path.name.startswith("09_"):
                flush()
                section, origin, admin = (title, text), "pdf_page_fallback", False
            elif not roots and admin:
                admin = False
            excluded["page_navigation"] += 1
            continue
        if block.level == 1:
            continue
        if block.page and block.page < first_page:
            excluded["pdf_front_matter"] += 1
            continue
        if text.startswith(("[Page omitted:", "[No extractable text", "[Detected table content omitted.")):
            flush()
            excluded["omission_marker"] += 1
            continue
        if text.startswith(("PDF page label:", "[View original PDF page", "Source citation:", "Original source:")):
            excluded["provenance_navigation"] += 1
            continue
        if re.fullmatch(r"(?:\d+|[ivxlcdm]+)", text, re.I) or norm(text) in furniture or norm(text) == norm(title):
            excluded["header_footer"] += 1
            continue
        if re.match(r"^(?:https?://\S+|www\.\S+)\s*(?:\d+)?$", text):
            excluded["standalone_url"] += 1
            continue
        if re.search(r"copyright|all rights reserved|ISBN\s|preferred citation:", text, re.I):
            excluded["publication_boilerplate"] += 1
            continue
        if not block.level and ADMIN.fullmatch(" ".join(text.split())):
            flush()
            admin = True
            excluded["administrative_heading"] += 1
            continue
        if re.search(r"(?m)^\s*\|?\s*:?-{3,}:?\s*\|", text):
            flush()
            excluded["table"] += 1
            continue
        matching = [e for e in outline if e["page"] == block.page and norm(e["path"][-1]) == norm(text)]
        candidate = None
        candidate_origin = None
        if matching:
            candidate, candidate_origin = matching[0]["path"], "pdf_bookmark"
        elif block.level:
            md_path = [(level,t) for level,t in md_path if level < block.level] + [(block.level,text)]
            candidate, candidate_origin = (title,) + tuple(t for _,t in md_path), "markdown_heading"
        elif len(text.split()) <= 40 and not text.endswith((".", ";")) and re.match(r"^(?:Commitment\s+\d+|(?:SEADS\s+|LEGS\s+)?Principle\s+\d+\s*:|Standard\s+\d+(?:\.\d+)?\s*:|Chapter\s+\d+\s*:)", text, re.I):
            candidate, candidate_origin = ((chapter,) if chapter else ())+(" ".join(text.split()),), "explicit_source_heading"
        if candidate:
            if any(ADMIN.fullmatch(t) for t in candidate):
                flush()
                admin = True
                excluded["administrative_heading"] += 1
                continue
            if norm(candidate[-1]) not in {"key actions", "guidance notes", "requirements", "the standards"}:
                flush()
                section, origin, admin = candidate, candidate_origin, False
                # Retain the actual heading for context and exact source-span validation.
                active.append(block)
            continue
        if admin:
            excluded["administrative_content"] += 1
        else:
            active.append(block)
    flush()

    chunks, occurrences = [], Counter()
    pdf_url = raw.get("download_url") or (meta["source_url"] if ".pdf" in meta["source_url"].lower() else None)
    for section_path, section_origin, entries in sections:
        for group in pack(entries):
            text = "\n\n".join(b.text for b in group)
            if len(text.split()) < 12:
                excluded["short_fragment"] += 1
                continue
            pages = sorted({b.page for b in group if b.page})
            key = sha(json.dumps([meta["document_id"],section_path,pages,text],ensure_ascii=True))[:20]
            occurrences[key] += 1
            spans = [{"line_start": b.start, "line_end": b.end, "pdf_page": b.page,
                      "pdf_page_label": b.page_label, "markdown_heading": bool(b.level)} for b in group]
            chunks.append({**meta, "id": f'{meta["document_id"]}:{key}:{occurrences[key]}',
                           "section_path": list(section_path), "section_origin": section_origin,
                           "pdf_pages": pages, "source_spans": spans,
                           "citation_url": f'{pdf_url.split("#")[0]}#page={pages[0]}' if pdf_url and pages else meta["source_url"],
                           "local_pdf_url": f'knowledge/{meta["local_source_pdf"]}#page={pages[0]}' if pdf and pages else None,
                           "word_count": len(text.split()), "oversized_atomic_block": len(text.split()) > MAX_WORDS,
                           "content_sha256": sha(text), "text": text})
    return chunks, {**meta, "chunk_count": len(chunks), "pdf_bookmarks": len(outline),
                    "first_narrative_pdf_page": first_page if pdf else None,
                    "excluded_blocks": dict(sorted(excluded.items()))}


def build(knowledge, output=None):
    knowledge = Path(knowledge)
    output = Path(output) if output else knowledge / "processed"
    chunks, documents = [], []
    for source in sorted(knowledge.glob("[0-9][0-9]_*.md")):
        part, doc = chunk_document(source)
        if not part:
            raise ValueError(f"No usable chunks: {source.name}")
        chunks.extend(part)
        documents.append(doc)
    if not documents or len({c["id"] for c in chunks}) != len(chunks):
        raise ValueError("Empty corpus or duplicate chunk IDs")
    data = "".join(json.dumps(c,sort_keys=True,ensure_ascii=False)+"\n" for c in chunks)
    manifest = {"schema_version":"1.0", "chunker_version":VERSION, "target_words":TARGET_WORDS,
                "max_words":MAX_WORDS, "document_count":len(documents), "chunk_count":len(chunks),
                "total_words":sum(c["word_count"] for c in chunks),
                "oversized_chunks":sum(c["oversized_atomic_block"] for c in chunks),
                "chunks_sha256":sha(data), "documents":documents,
                "scope":"Offline chunk preparation only; no search index, tool calls, API key or model integration."}
    output.mkdir(parents=True,exist_ok=True)
    (output/"chunks.jsonl").write_text(data,encoding="utf-8")
    (output/"manifest.json").write_text(json.dumps(manifest,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
    preview = ["# Chunk inspection samples", "", "These are prepared evidence samples, not search results or verified operational advice.", ""]
    for doc in documents:
        sample = next(c for c in chunks if c["document_id"] == doc["document_id"])
        preview.extend([f'## {doc["filename"]}: {doc["chunk_count"]} chunks', "",
                        f'ID: `{sample["id"]}`', "", f'Section: {" > ".join(sample["section_path"])}', "",
                        f'PDF pages: {sample["pdf_pages"] or "Not applicable"}', "",
                        f'[Original source]({sample["citation_url"]})', "", sample["text"], ""])
    (output/"preview.md").write_text("\n".join(preview),encoding="utf-8")
    return manifest
