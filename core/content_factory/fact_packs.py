"""fact_packs.py — 4 حزم بيانات حقيقية 100% عبر DAL فقط (Wave 1 + 1.2).

المصادر: core.db_manager + dal/repositories + كاشات المشروع الرسمية بمسارات نسبية.
Rule 27 الصارم: أي نقص ← {"available": False, "missing_reason"} — صفر أرقام مختلقة.
الشموع الميتة (volume=0 أو OHLC متطايرة) تُهمَل، والاسم العربي الحقيقي يُجلب من stocks
(‏Wave 1.2) عندما يكون اسم كاش الرادار إنجليزياً فقط. الأسواق غير المدعومة ترفع ValueError.
"""
from __future__ import annotations

import json
import logging
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

SUPPORTED_MARKETS = {"EGX", "TADAWUL", "US", "KSE", "QSE", "CRYPTO"}
SUPPORTED_FORMATS = {"daily_recap", "radar_charts", "winning_proof", "academy_capsule"}

# مسارات نسبية من جذر المشروع فقط (Rule 61 — صفر مسارات مطلقة مضمنة)
_FLOWS_REL = Path("docs") / "daily_investor_flows.json"
_RADAR_REL = Path("vps-service") / "data" / "radar_cache"

_CHART_CANDLES_MIN, _CHART_CANDLES_MAX = 35, 45


def _validate_market(market: str) -> str:
    m = str(market or "").strip().upper()
    if m not in SUPPORTED_MARKETS:
        raise ValueError(f"Unsupported market: '{market}'. Supported: {sorted(SUPPORTED_MARKETS)}")
    return m


def _validate_format(format_id: str) -> str:
    f = str(format_id or "").strip()
    if f not in SUPPORTED_FORMATS:
        raise ValueError(f"Unsupported format: '{format_id}'. Supported: {sorted(SUPPORTED_FORMATS)}")
    return f


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _missing(format_id: str, market: str, reason: str) -> Dict[str, Any]:
    return {"available": False, "missing_reason": reason,
            "format": format_id, "market": market, "generated_at": _now_iso()}


def _read_json(path: Optional[Path]) -> Optional[Dict[str, Any]]:
    if not path:
        return None
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except Exception as exc:
        logger.warning("[FactPacks] read %s failed: %s", path, exc)
        return None


def _valid_candle(o: float, h: float, l: float, c: float, v: float) -> bool:
    """Rule 27: شمعة ميتة (volume=0 أو OHLC متطايرة) ليست شمعة حقيقية."""
    if v is None or v <= 0 or any(x is None or x <= 0 for x in (o, h, l, c)):
        return False
    return not (o == h == l == c)


def _clean_series(ohlcv: Optional[Dict[str, Any]], max_len: int = _CHART_CANDLES_MAX) -> List[Dict[str, Any]]:
    if not ohlcv:
        return []
    try:
        rows = [{"date": str(ohlcv["dates"][i])[:10], "open": float(ohlcv["opens"][i]),
                 "high": float(ohlcv["highs"][i]), "low": float(ohlcv["lows"][i]),
                 "close": float(ohlcv["closes"][i]), "volume": float(ohlcv["volumes"][i] or 0)} for i in range(len(ohlcv.get("dates") or []))]
    except Exception as exc:
        logger.warning("[FactPacks] malformed ohlcv: %s", exc)
        return []
    return [r for r in rows if _valid_candle(r["open"], r["high"], r["low"], r["close"], r["volume"])][-max_len:]


def _num(x: Any) -> Optional[float]:
    try:
        v = float(x)
        return v if v == v else None  # NaN → None
    except Exception:
        return None


def _market_index_symbols(market: str) -> List[str]:
    return {"EGX": ["EGX30", "EGX70", "EGX100"], "TADAWUL": ["TASI"], "US": ["SPX", "NDX", "DJI"],
            "KSE": ["KWSE"], "QSE": ["QSI"], "CRYPTO": ["BTC_USD"]}.get(market, [])


def _indices_block(dal: Any, market: str) -> Optional[List[Dict[str, Any]]]:
    try:
        cols = dal.table_columns("stocks", "market_indices")
    except Exception:
        cols = None
    symbols = _market_index_symbols(market)
    if not symbols:
        return None
    where = "market = ? AND " if (cols and "market" in cols) else ""
    params = ([market] if where else []) + list(symbols)
    try:
        rows = dal.query(
            "stocks",
            f"SELECT symbol, name, name_ar, current_value, previous_close, "
            f"change_percent FROM market_indices WHERE {where}"
            f"symbol IN ({','.join('?' * len(symbols))})",
            params,
        )
    except Exception as exc:
        logger.warning("[FactPacks] indices query failed (%s): %s", market, exc)
        return None
    out = [{"symbol": r.get("symbol"),
            "name_ar": r.get("name_ar") or r.get("name") or r.get("symbol"),
            "value": _num(r.get("current_value")),
            "change_pct": _num(r.get("change_percent") if r.get("change_percent") is not None
                               else ((r.get("current_value") or 0) - (r.get("previous_close") or 0))
                               / (r.get("previous_close") or 1) * 100)}
           for r in rows or []]
    # ترتيب الأولوية الرسمي: EGX30 ← EGX70 ← EGX100 (ليس ترتيباً أبجدياً)
    order = {sym: i for i, sym in enumerate(symbols)}
    out.sort(key=lambda r: order.get(str(r.get("symbol") or ""), len(order)))
    return out or None


def _flows_block(market: str, flows_path: Optional[Path]) -> Optional[Dict[str, Any]]:
    doc = _read_json(flows_path) if flows_path else None
    if not doc:
        return None
    mk = (doc.get("markets") or {}).get(market)
    if not mk:
        return None
    flows = [{"investor_type": f.get("investor_type"), "nationality": f.get("nationality"),
              "net_value": _num(f.get("net_value")), "buy_value": _num(f.get("buy_value")),
              "sell_value": _num(f.get("sell_value")), "currency": f.get("currency")} for f in mk.get("flows") or []]
    summary = mk.get("market_summary") or {}
    return {"data_as_of": mk.get("data_as_of"), "data_status": mk.get("data_status"), "turnover": _num(summary.get("turnover")),
            "currency": mk.get("currency") or "EGP", "flows": flows or None}


def _radar_stocks(market: str, cache_dir: Optional[Path]) -> Optional[List[Dict[str, Any]]]:
    cache = _read_json((cache_dir / f"radar_last_{market}.json") if cache_dir else None)
    if not cache:
        return None
    resp = cache.get("response") or {}
    stocks = resp.get("watchlist") or resp.get("results") or resp.get("stocks") or []
    return stocks if stocks else None


def _daily_recap(dal: Any, market: str, flows_path: Optional[Path],
                 cache_dir: Optional[Path]) -> Dict[str, Any]:
    indices = _indices_block(dal, market)
    flows = _flows_block(market, flows_path)
    stocks = _radar_stocks(market, cache_dir)
    if not indices and not flows and not stocks:
        return _missing("daily_recap", market,
                        "No indices/flows/radar data available for daily_recap (Rule 27).")
    active: List[Dict[str, Any]] = []
    if stocks:
        ranked = sorted([s for s in stocks if _num(s.get("turnover_egp")) is not None
                         or _num(s.get("avg_turnover_20d")) is not None],
                        key=lambda s: (_num(s.get("turnover_egp")) or _num(s.get("avg_turnover_20d")) or 0),
                        reverse=True)[:3]
        active = [{"ticker": s.get("ticker"), "name_ar": s.get("name"),
                   "price": _num(s.get("current_price")), "change_pct": _num(s.get("change_percent")),
                   "turnover_egp": _num(s.get("turnover_egp") or s.get("avg_turnover_20d"))} for s in ranked]
        by_change = sorted([s for s in stocks if _num(s.get("change_percent")) is not None],
                           key=lambda s: _num(s.get("change_percent")) or 0, reverse=True)
        if by_change:
            for role, s in (("top_gainer", by_change[0]), ("top_loser", by_change[-1])):
                active.append({"ticker": s.get("ticker"), "name_ar": s.get("name"), "role": role,
                               "price": _num(s.get("current_price")), "change_pct": _num(s.get("change_percent")),
                               "turnover_egp": None})
    _fix_names_ar(dal, market, active)  # Wave 1.2: الاسم العربي الحقيقي بدل الإنجليزي
    return {"available": True, "format": "daily_recap", "market": market,
            "generated_at": _now_iso(), "indices": indices, "investor_flows": flows,
            "active_stocks": active or None}


def _radar_charts(dal: Any, market: str, limit: int,
                  cache_dir: Optional[Path]) -> Dict[str, Any]:
    stocks = _radar_stocks(market, cache_dir)
    if not stocks:
        return _missing("radar_charts", market,
                        f"Radar cache radar_last_{market}.json missing/empty (Rule 27).")
    charts: List[Dict[str, Any]] = []
    for s in stocks[: max(1, int(limit))]:
        ticker = str(s.get("ticker") or "").strip()
        if not ticker:
            continue
        try:
            ohlcv = dal.get_merged_ohlcv(ticker, market=market)
        except Exception as exc:
            logger.warning("[FactPacks] ohlcv %s/%s failed: %s", market, ticker, exc)
            ohlcv = None
        candles = _clean_series(ohlcv)
        raw_lv = s.get("radar_trade_levels")
        lv = raw_lv if isinstance(raw_lv, dict) else {}
        charts.append({
            "ticker": ticker, "name_ar": s.get("name"), "sector": s.get("sector"),
            "price": _num(s.get("current_price")), "change_pct": _num(s.get("change_percent")),
            "candles": candles, "support": _num(lv.get("support")),
            "resistance": _num(lv.get("resistance")),
            "target": _num(lv.get("target")) or _num(s.get("target_price")),
            "stop": _num(lv.get("stop")), "rr_ratio": _num(s.get("rr_ratio")),
            "liquidity_score": _num(s.get("liquidity_score")),
        })
    _fix_names_ar(dal, market, charts)  # Wave 1.2: تعريب أسماء الكروت قبل الرد
    if not charts:
        return _missing("radar_charts", market, "No valid radar stocks (Rule 27).")
    return {"available": True, "format": "radar_charts", "market": market,
            "generated_at": _now_iso(), "charts": charts}


# أعمدة مخطط الإنتاج تختلف بين البيئات — COALESCE ديناميكي حسب الموجود فعلاً (Wave 1.1):
# بعض الصفوف الرابحة تُغلق بـ outcome_date + actual_return + holding_days + actual_exit_price.
_CLOSE_DATE_COLS = ["closed_at", "outcome_date"]
_RETURN_COLS = ["pnl_percent", "actual_return", "pnl_pct"]
_EXIT_PRICE_COLS = ["exit_price", "actual_exit_price"]
_DAYS_COLS = ["days_to_close", "holding_days"]


def _coalesce(cols: List[str], present: set) -> Optional[str]:
    avail = [c for c in cols if c in present]
    return f"COALESCE({', '.join(avail)})" if avail else None


def _winning_trades(dal: Any, market: str, limit: int) -> List[Dict[str, Any]]:
    """صفقات مغلقة رابحة فعلاً فقط — استعلام تكيّفي مع مخطط predictions الحقيقي.
    الأعمدة الجوهرية (ticker + تاريخ إغلاق + عائد موجب) غائبة ← قائمة فارغة صادقة."""
    try:
        cols = {str(c).lower() for c in (dal.table_columns("predictions", "predictions") or [])}
    except Exception as exc:
        logger.warning("[FactPacks] predictions table_columns failed: %s", exc)
        return []
    close_e, return_e = _coalesce(_CLOSE_DATE_COLS, cols), _coalesce(_RETURN_COLS, cols)
    exit_e, days_e = _coalesce(_EXIT_PRICE_COLS, cols), _coalesce(_DAYS_COLS, cols)
    if not (close_e and return_e) or "ticker" not in cols or "market" not in cols:
        logger.warning("[FactPacks] predictions missing close-date/return cols: %s", sorted(cols))
        return []
    base = [c for c in ("id", "ticker", "market", "signal", "direction", "entry_price",
                        "prediction_date") if c in cols]
    sel = base + [f"{close_e} AS close_date", f"{return_e} AS return_pct"]
    sel += [f"{exit_e} AS exit_price"] if exit_e else []
    sel += [f"{days_e} AS days_held"] if days_e else []
    try:
        rows = dal.query(
            "predictions",
            f"SELECT {', '.join(sel)} FROM predictions WHERE market = ? "
            f"AND {close_e} IS NOT NULL AND {return_e} IS NOT NULL AND {return_e} > 0 "
            f"ORDER BY {close_e} DESC LIMIT ?",
            [market, int(limit)],
        )
    except Exception as exc:
        logger.warning("[FactPacks] winning query failed (%s): %s", market, exc)
        return []
    return rows or []


def _stock_names_ar(dal: Any, market: str, tickers: List[str]) -> Dict[str, str]:
    """الأسماء العربية للأسهم من جدول stocks عبر DAL (باحترام السوق)."""
    uniq = [t for t in dict.fromkeys(str(t or "").strip() for t in tickers) if t]
    if not uniq:
        return {}
    try:
        cols = {str(c).lower() for c in (dal.table_columns("stocks", "stocks") or [])}
    except Exception:
        cols = set()
    name_col = "name_ar" if "name_ar" in cols else ("name" if "name" in cols else None)
    if not name_col or "ticker" not in cols:
        return {}
    where = f"ticker IN ({','.join('?' * len(uniq))})"
    params: List[Any] = list(uniq)
    if "market" in cols:
        where += " AND market = ?"
        params.append(market)
    try:
        rows = dal.query("stocks",
                         f"SELECT ticker, {name_col} AS nm FROM stocks WHERE {where}", params)
        return {str(r.get("ticker")).upper(): str(r.get("nm")) for r in rows or []
                if r.get("ticker") and r.get("nm")}
    except Exception as exc:
        logger.warning("[FactPacks] stock names query failed: %s", exc)
        return {}


def _fix_names_ar(dal: Any, market: str, rows: List[Dict[str, Any]]) -> None:
    """Wave 1.2: اسم كاش الرادار إنجليزي فقط (بلا حروف عربية)؟ ← العربي الحقيقي من stocks
    عبر DAL — حتى ينطقها Habibi-TTS بالعربي وتظهر بالعربي على الكروت (صفر بديل مصطنع)."""
    need = [str(r.get("ticker") or "").strip() for r in rows if r.get("ticker") and not
            any("\u0600" <= c <= "\u06FF" for c in str(r.get("name_ar") or ""))]
    names = _stock_names_ar(dal, market, need)
    for r in rows:
        t = str(r.get("ticker") or "").strip().upper()
        if t and t in names:
            r["name_ar"] = names[t]


def _winning_proof(dal: Any, market: str, limit: int) -> Dict[str, Any]:
    rows = _winning_trades(dal, market, max(1, int(limit)))
    if not rows:
        return _missing("winning_proof", market,
                        "No closed winning trades with positive pnl for this market (Rule 27).")
    names = _stock_names_ar(dal, market, [str(r.get("ticker") or "") for r in rows])
    proof: List[Dict[str, Any]] = []
    for r in rows:
        ticker = str(r.get("ticker") or "").strip()
        entry_dt = str(r.get("prediction_date") or "")[:10]
        exit_dt = str(r.get("close_date") or "")[:10]
        chart_end = exit_dt or date.today().isoformat()
        candles: List[Dict[str, Any]] = []
        try:
            ohlcv = dal.get_merged_ohlcv(ticker, decision_date=chart_end, market=market)
            candles = [c for c in _clean_series(ohlcv) if (not entry_dt or c["date"] >= entry_dt)]
        except Exception as exc:
            logger.warning("[FactPacks] ohlcv %s failed: %s", ticker, exc)
        days = _num(r.get("days_held"))
        if days is None and entry_dt and exit_dt:
            try:
                days = float((datetime.strptime(exit_dt, "%Y-%m-%d") - datetime.strptime(entry_dt, "%Y-%m-%d")).days)
            except Exception:
                days = None
        proof.append({
            "ticker": ticker, "name_ar": names.get(ticker.upper()), "signal": r.get("signal"),
            "entry_price": _num(r.get("entry_price")), "exit_price": _num(r.get("exit_price")),
            "return_pct": _num(r.get("return_pct")), "entry_date": entry_dt or None,
            "exit_date": exit_dt or None, "days_held": days, "candles": candles})
    return {"available": True, "format": "winning_proof", "market": market,
            "generated_at": _now_iso(), "trades": proof}


def _academy_capsule(dal: Any, market: str, cache_dir: Optional[Path],
                     lesson_slug: Optional[str], lesson_payload: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    lesson = lesson_payload
    if lesson is None and lesson_slug:
        try:
            from core.content_package_builder import fetch_lesson
            lesson = fetch_lesson(lesson_slug)
        except Exception as exc:
            logger.warning("[FactPacks] fetch_lesson failed: %s", exc)
            lesson = None
    if not lesson or not lesson.get("title"):
        return _missing("academy_capsule", market,
                        f"Lesson '{lesson_slug}' unavailable — generation blocked (Rule 27).")
    points: List[str] = []
    for sec in lesson.get("sections") or []:
        points += [str(sec["heading"])] if sec.get("heading") else []
        points.extend(str(kp) for kp in sec.get("keyPoints") or [])
    example = None
    stocks = _radar_stocks(market, cache_dir) if market == "EGX" else None
    if stocks:
        top = stocks[0]
        example = {"ticker": top.get("ticker"), "name_ar": top.get("name"),
                   "price": _num(top.get("current_price")), "change_pct": _num(top.get("change_percent"))}
    return {"available": True, "format": "academy_capsule", "market": market,
            "generated_at": _now_iso(), "lesson": {
                "slug": lesson.get("slug"), "title": lesson.get("title"),
                "summary": lesson.get("summary"), "key_points": points[:12] or None,
                "category": lesson.get("category"), "level": lesson.get("level"),
            }, "example_stock": example}


def build_fact_pack(format_id: str, market: str = "EGX", limit: int = 3,
                    lesson_slug: Optional[str] = None,
                    lesson_payload: Optional[Dict[str, Any]] = None, dal: Optional[Any] = None,
                    flows_path: Optional[Path] = None,
                    radar_cache_dir: Optional[Path] = None) -> Dict[str, Any]:
    """ابنِ حزمة بيانات موثقة. dal هو بوابة DAL المحقونة (الافتراضي db_manager)."""
    fid = _validate_format(format_id)
    mkt = _validate_market(market)
    if dal is None:
        from core.db_manager import db_manager
        dal = db_manager
    root = Path(__file__).resolve().parents[2]
    flows = flows_path if flows_path is not None else (root / _FLOWS_REL)
    cache_dir = radar_cache_dir if radar_cache_dir is not None else (root / _RADAR_REL)

    if fid == "daily_recap":
        return _daily_recap(dal, mkt, flows, cache_dir)
    if fid == "radar_charts":
        return _radar_charts(dal, mkt, limit, cache_dir)
    if fid == "winning_proof":
        return _winning_proof(dal, mkt, limit)
    return _academy_capsule(dal, mkt, cache_dir, lesson_slug, lesson_payload)


def build_daily_bundle(market: str = "EGX", limit: int = 3, dal: Optional[Any] = None,
                       flows_path: Optional[Path] = None,
                       radar_cache_dir: Optional[Path] = None) -> Dict[str, Any]:
    """باقة اليوم: daily_recap + radar_charts + winning_proof (كل عنصر صادق وحده)."""
    mkt = _validate_market(market)
    items = {}
    for fid in ("daily_recap", "radar_charts", "winning_proof"):
        items[fid] = build_fact_pack(fid, mkt, limit=limit, dal=dal,
                                     flows_path=flows_path, radar_cache_dir=radar_cache_dir)
    return {"market": mkt, "generated_at": _now_iso(), "items": items,
            "available_formats": [k for k, v in items.items() if v.get("available")]}
