"""Read-Only HTTP Brand Adapter for invist.m2y.net (zero coupling to GLMinvestment DBs)."""
from __future__ import annotations

import json
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict

BRAND_CFG = json.loads((Path(__file__).parent / "brand.json").read_text(encoding="utf-8"))


def _get_json(path: str, timeout: int = 15) -> Dict[str, Any]:
    url = BRAND_CFG["api_base"].rstrip("/") + path
    req = urllib.request.Request(url, headers={"User-Agent": "M2Y-ContentStudio/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8", errors="replace"))


def fetch_fact_pack(
    format_id: str = "daily_recap",
    market: str = "EGX",
    ticker: str = "",
    topic: str = "",
) -> Dict[str, Any]:
    """Fetch verified, zero-fake-data Fact Pack over HTTPS from invist.m2y.net."""
    pack: Dict[str, Any] = {
        "brand_id": BRAND_CFG["id"],
        "format": format_id,
        "market": market.upper(),
        "topic": topic,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "available": False,
        "data": {},
    }
    try:
        if format_id == "stock_spotlight" and ticker:
            unified = _get_json(f"/api/stocks/{ticker.upper()}/unified")
            pack["data"] = {"unified": unified}
            pack["available"] = bool(unified.get("success", True))
        else:
            pulse = _get_json(f"/api/market-pulse?market={market.upper()}")
            radar = _get_json(f"/api/v2/liquidity-radar?market={market.upper()}&limit=10")
            raw_stocks = (radar.get("stocks") or radar.get("all_scanned") or [])[:5]
            compact_stocks = [
                {
                    k: st.get(k)
                    for k in ("ticker", "symbol", "name_ar", "nameAr", "price", "current_price",
                              "change_pct", "changePct", "classification", "classification_ar",
                              "liquidity_score", "volume_ratio", "master_score", "signal")
                    if st.get(k) is not None
                }
                for st in raw_stocks
                if isinstance(st, dict)
            ]
            pulse_data = pulse.get("data", pulse)
            if isinstance(pulse_data, dict):
                pulse_compact = {
                    k: v for k, v in pulse_data.items()
                    if not isinstance(v, (list, dict)) or k in ("indices", "summary", "egx30")
                }
            else:
                pulse_compact = pulse_data
            pack["data"] = {
                "market_pulse": pulse_compact,
                "radar_summary": {
                    "decision_date": radar.get("decision_date"),
                    "scanned_count": radar.get("scanned_count"),
                    "main_list_count": radar.get("main_list_count"),
                    "top_stocks": compact_stocks,
                },
            }
            pack["available"] = True
    except Exception as exc:
        pack["missing_reason"] = str(exc)
    return pack
