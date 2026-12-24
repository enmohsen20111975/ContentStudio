"""Local Sources Brand Adapter for Engineering projects (Markdown / JSON / Images / PDF)."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

BRAND_DIR = Path(__file__).parent
SOURCES_DIR = BRAND_DIR / "sources"
BRAND_CFG = json.loads((BRAND_DIR / "brand.json").read_text(encoding="utf-8"))


def list_sources() -> List[Dict[str, Any]]:
    if not SOURCES_DIR.exists():
        return []
    out: List[Dict[str, Any]] = []
    for f in sorted(SOURCES_DIR.iterdir()):
        if f.is_file() and not f.name.startswith("."):
            out.append({"name": f.name, "ext": f.suffix.lower(), "size_bytes": f.stat().st_size, "path": str(f)})
    return out


def fetch_fact_pack(source_name: str = "", topic: str = "", format_id: str = "lecture_16_9") -> Dict[str, Any]:
    """Build a structured Fact Pack from a local engineering document or brief."""
    text_excerpt = ""
    source_path = SOURCES_DIR / source_name if source_name else None
    if source_path and source_path.exists() and source_path.suffix.lower() in {".md", ".txt", ".json"}:
        text_excerpt = source_path.read_text(encoding="utf-8", errors="replace")[:8000]
    return {
        "brand_id": BRAND_CFG["id"],
        "format": format_id,
        "topic": topic or source_name,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "available": bool(text_excerpt or topic),
        "data": {
            "source_file": str(source_path) if source_path and source_path.exists() else None,
            "content": text_excerpt,
            "available_sources": list_sources(),
        },
    }
