"""Prepare section-aware knowledge chunks offline."""

import argparse
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from rag.chunking import build

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--knowledge-dir",type=Path,default=ROOT/"knowledge")
    parser.add_argument("--output-dir",type=Path)
    args = parser.parse_args()
    result = build(args.knowledge_dir,args.output_dir)
    print(json.dumps({k:result[k] for k in ["document_count","chunk_count","total_words","oversized_chunks","chunks_sha256"]},indent=2))
