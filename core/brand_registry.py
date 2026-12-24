"""brand_registry.py — Multi-Brand Adapter discovery and loading."""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent.parent
BRANDS_DIR = ROOT / "brands"


def list_brands() -> List[Dict[str, Any]]:
    brands: List[Dict[str, Any]] = []
    if not BRANDS_DIR.exists():
        return brands
    for d in sorted(BRANDS_DIR.iterdir()):
        cfg_file = d / "brand.json"
        if d.is_dir() and cfg_file.exists():
            with open(cfg_file, "r", encoding="utf-8") as fh:
                meta = json.load(fh)
            meta["dir"] = str(d)
            brands.append(meta)
    return brands


def load_brand_adapter(brand_id: str) -> Any:
    brand_dir = BRANDS_DIR / brand_id
    adapter_path = brand_dir / "adapter.py"
    if not adapter_path.exists():
        raise FileNotFoundError(f"Brand adapter not found for '{brand_id}' at {adapter_path}")
    spec = importlib.util.spec_from_file_location(f"brand_{brand_id}_adapter", adapter_path)
    if spec is None or spec.loader is None:
        raise ImportError(f"Cannot load adapter spec for '{brand_id}'")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


if __name__ == "__main__":
    print(json.dumps([{"id": b["id"], "name_ar": b["name_ar"], "formats": b["formats"]} for b in list_brands()], ensure_ascii=False, indent=2))
