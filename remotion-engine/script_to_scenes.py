#!/usr/bin/env python3
"""
script_to_scenes.py — محوّل السكربتات إلى مشاهد موحدة (P3).
===========================================================
يحوّل ناتج vps-service/core/marketing_content_engine.py (GeneratedContent —
عنوان + نص + بيانات خام اختيارية) إلى scenes JSON موحد (scene.schema.ts)
قابل للتحرير بنمط CapCut وقابل للرندر عبر produce_ad.py
(--silent-first ثم --voice-last).

المرجع: docs/CONTENT_ENGINE_BORROWING_LIST_2026-12-18.md §5 (P3 — شغل داخلي).

القواعد الصارمة:
- Rule 27: لا بيانات وهمية. المحتوى بلا بيانات حقيقية (has_real_data=False)
  يُرفض برسالة واضحة — لا مشاهد ملفقة. القيم الناقصة تُحذف (لا null ملفّق).
- نصوص المشاهد عربية 100% للأسواق العربية (النص يأتي من المحرك نفسه).
- المعادلة: المدة = مجموع durationSec × 30 إطاراً (مطابقة لـ produce_ad.py).

الاستخدام (على اللابتوب):
  python3 remotion-studio/script_to_scenes.py --content-file content.json \
      --out configs/auto/egx_summary.campaign.json
  python3 remotion-studio/script_to_scenes.py --market EGX \
      --content-type market_daily_summary \
      --data '{"date":"2026-12-18","index_value":31200,"change_pct":1.4}' \
      --out configs/auto/egx_summary.campaign.json
  # ثم الرندر:
  python3 remotion-studio/produce_ad.py --campaign configs/auto/... --silent-first
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

STUDIO = Path(__file__).resolve().parent
ROOT = STUDIO.parent

PLATFORM_URL = "invest.m2y.net"  # مطابق لـ marketing_content_engine (نسخة الإصلاح)

CONTENT_TYPES = {
    "market_daily_summary", "market_opportunities", "educational",
    "platform_feature", "verified_trade", "market_news",
    "corporate_actions", "product_promotion", "weekly_recap",
}

AR_LABELS = {
    "market_daily_summary": "ملخص السوق",
    "market_opportunities": "فرص السوق",
    "educational": "درس تعليمي",
    "platform_feature": "ميزة المنصة",
    "verified_trade": "صفقة موثقة",
    "market_news": "أخبار السوق",
    "corporate_actions": "إجراءات مؤسسية",
    "product_promotion": "عرض خاص",
    "weekly_recap": "ملخص أسبوعي",
}


class ScriptConversionError(Exception):
    """رفض تحويل صريح بسبب بيانات ناقصة (Rule 27 — لا تخمين)."""


def _scene(sid: str, stype: str, text: str, effect: Optional[str] = None,
           subtext: Optional[str] = None, data: Optional[List[Dict]] = None,
           duration: float = 3.0) -> Dict[str, Any]:
    """يبني مشهداً موحداً متوافقاً مع scene.schema.ts (الحقول الناقصة تُحذف)."""
    sc: Dict[str, Any] = {"id": sid, "type": stype, "durationSec": duration}
    if effect:
        sc["effect"] = effect
    if text:
        sc["text"] = text[:300]
    if subtext:
        sc["subtext"] = subtext[:500]
    if data:
        sc["data"] = data[:20]
    return sc


def _cta_scene(idx: int, label: str = "جرّب مجاناً") -> Dict[str, Any]:
    return _scene(f"sc{idx}", "cta", label, effect="end-card",
                  subtext=PLATFORM_URL, duration=2.5)


def _trim(text: str, limit: int) -> str:
    t = re.sub(r"\s+", " ", str(text or "")).strip()
    return t if len(t) <= limit else t[: limit - 1].rstrip() + "…"


# ── مُستخرِجات القيم الحقيقية (من البيانات الخام أولاً ثم من نص السكربت) ──

def _parse_number(text: str, pattern: str) -> Optional[float]:
    """يستخرج أول رقم من سطر مطابق — يرجع None إن لم يوجد (لا تخمين)."""
    m = re.search(pattern, text)
    if not m:
        return None
    raw = m.group(1).replace(",", "")
    try:
        return float(raw)
    except ValueError:
        return None


def _daily_summary_scenes(c: Dict[str, Any], body: str, raw: Optional[Dict]) -> List[Dict]:
    scenes = [_scene("sc1", "hook", c["title"], effect="typewriter-subtitle", duration=3.0)]
    idx_val = (raw or {}).get("index_value") or _parse_number(body, r"المؤشر:\s*([\d,.]+)")
    change = (raw or {}).get("change_pct")
    if change is None:
        change = _parse_number(body, r"التغير:\s*([+-]?[\d,.]+)%")
    data_rows: List[Dict] = []
    if idx_val is not None:
        data_rows.append({"label": "المؤشر", "value": idx_val})
    if change is not None:
        data_rows.append({"label": "التغير ٪", "value": round(change, 2)})
    if data_rows:
        scenes.append(_scene("sc2", "proof", "أرقام الجلسة", effect="stat-counter",
                             data=[data_rows[0]], subtext=None, duration=3.0))
        if len(data_rows) > 1:
            scenes.append(_scene("sc3", "chart", "اتجاه التغيّر", effect="progress-bars",
                                 data=data_rows, duration=3.0))
    scenes.append(_cta_scene(len(scenes) + 1))
    return scenes


def _opportunities_scenes(c: Dict[str, Any], body: str, raw: Optional[List]) -> List[Dict]:
    scenes = [_scene("sc1", "hook", c["title"], effect="typewriter-subtitle", duration=3.0)]
    items: List[Dict] = []
    if raw:
        for p in raw[:5]:
            t = str(p.get("ticker") or "").strip()
            if not t or t == "—":
                continue
            label = f"{t}: {p.get('signal', '—')}"
            conf = p.get("confidence")
            if conf and conf > 0:
                label += f" ({conf}%)"
            items.append({"label": label, "value": float(conf or 0)})
    else:
        for line in body.splitlines():
            m = re.match(r"^[•\-*]\s*(.+)$", line.strip())
            if m:
                items.append({"label": _trim(m.group(1), 40), "value": 0})
        items = items[:5]
    if items:
        scenes.append(_scene("sc2", "list", "أبرز الفرص", effect="animated-list",
                             data=items, duration=4.0))
    scenes.append(_cta_scene(len(scenes) + 1))
    return scenes


def _verified_trade_scenes(c: Dict[str, Any], body: str, raw: Optional[Dict]) -> List[Dict]:
    t = (raw or {})
    entry = t.get("entry_price") or _parse_number(body, r"الدخول:\s*([\d,.]+)")
    exit_p = t.get("exit_price") or _parse_number(body, r"الخروج:\s*([\d,.]+)")
    ret = t.get("return_pct")
    if ret is None:
        m = re.search(r"العائد:\s*([+-]?[\d,.]+)%", body)
        ret = float(m.group(1)) if m else None
    if entry is None or exit_p is None:
        raise ScriptConversionError("بيانات الصفقة ناقصة (دخول/خروج) — لا مشاهد ملفّقة (Rule 27)")
    ticker = str(t.get("ticker") or c["title"]).strip()[:20] or "صفقة"
    scenes = [_scene("sc1", "hook", c["title"], effect="typewriter-subtitle", duration=3.0)]
    scenes.append(_scene("sc2", "comparison", f"دخول وخروج {ticker}", effect="comparison-chart",
                         data=[{"label": "الدخول", "value": float(entry)},
                               {"label": "الخروج", "value": float(exit_p)}],
                         duration=3.5))
    if ret is not None and ret > 0:
        scenes.append(_scene("sc3", "proof", "العائد المتحقق", effect="stat-counter",
                             data=[{"label": "العائد ٪", "value": round(float(ret), 2)}],
                             subtext="نسبة مئوية موثقة من سجلات المنصة", duration=3.0))
    scenes.append(_cta_scene(len(scenes) + 1))
    return scenes


def _weekly_recap_scenes(c: Dict[str, Any], body: str, raw: Optional[Dict]) -> List[Dict]:
    scenes = [_scene("sc1", "hook", c["title"], effect="typewriter-subtitle", duration=3.0)]
    gainers = (raw or {}).get("top_gainers")
    losers = (raw or {}).get("top_losers")
    if gainers is None:
        m = re.search(r"أعلى ارتفاع:\s*(.+)$", body, re.M)
        gainers = [x.strip() for x in m.group(1).split(",")] if m else []
    if losers is None:
        m = re.search(r"أعلى انخفاض:\s*(.+)$", body, re.M)
        losers = [x.strip() for x in m.group(1).split(",")] if m else []
    items = [{"label": _trim(g, 40), "value": 1, "color": "#34d399"} for g in (gainers or [])[:3]]
    items += [{"label": _trim(l, 40), "value": 1, "color": "#f43f5e"} for l in (losers or [])[:3]]
    if items:
        scenes.append(_scene("sc2", "list", "حركة الأسبوع", effect="animated-list",
                             data=items, duration=4.0))
    scenes.append(_cta_scene(len(scenes) + 1))
    return scenes


def _text_scenes(c: Dict[str, Any], body: str, sub_key_hint: str) -> List[Dict]:
    """قالب عام: افتتاحية + نص السكربت + دعوة (educational/feature/news/...)."""
    scenes = [_scene("sc1", "hook", c["title"], effect="typewriter-subtitle", duration=3.0)]
    # نص السكربت = أول سطور الجسم قبل الهاشتاغ والرابط (ناتج المحرك نفسه).
    clean_lines: List[str] = []
    for line in body.splitlines():
        s = line.strip()
        if not s or s.startswith("#") or s == PLATFORM_URL or s.startswith("https://"):
            continue
        clean_lines.append(s)
    snippet = " ".join(clean_lines)[:400]
    if snippet:
        scenes.append(_scene("sc2", "text", _trim(snippet, 280), effect="text-highlight",
                             subtext=sub_key_hint, duration=4.5))
    scenes.append(_cta_scene(len(scenes) + 1))
    return scenes


def content_to_campaign(content: Dict[str, Any],
                        raw_data: Any = None) -> Dict[str, Any]:
    """يحوّل GeneratedContent.to_dict() إلى حملة SceneReel جاهزة للرندر.
    raw_data: البيانات الخام الأصلية التي مُرِّرت للمولّد (اختياري — يُفضَّل
    لأنها أرقام حقيقية دون تحليل نصي)."""
    market = str(content.get("market") or "").upper()
    ct = str(content.get("content_type") or "")
    title = str(content.get("title") or "").strip()
    body = str(content.get("body") or "")

    if market not in {"EGX", "TADAWUL", "KSE", "QSE", "US", "CRYPTO"}:
        raise ScriptConversionError(f"سوق غير مدعوم: '{market}'")
    if ct not in CONTENT_TYPES:
        raise ScriptConversionError(f"نوع محتوى غير مدعوم: '{ct}'")
    if not content.get("has_real_data"):
        raise ScriptConversionError(
            "المحتوى بلا بيانات حقيقية — التحويل مرفوض (Rule 27): "
            + str(content.get("missing_data_reason") or "بدون سبب"))
    if not title:
        raise ScriptConversionError("عنوان فارغ — لا مشاهد بلا عنوان (Rule 27)")

    if ct == "market_daily_summary":
        scenes = _daily_summary_scenes(content, body, raw_data if isinstance(raw_data, dict) else None)
    elif ct == "market_opportunities":
        scenes = _opportunities_scenes(content, body, raw_data if isinstance(raw_data, list) else None)
    elif ct == "verified_trade":
        scenes = _verified_trade_scenes(content, body, raw_data if isinstance(raw_data, dict) else None)
    elif ct == "weekly_recap":
        scenes = _weekly_recap_scenes(content, body, raw_data if isinstance(raw_data, dict) else None)
    else:
        scenes = _text_scenes(content, body, AR_LABELS.get(ct, ""))

    if not scenes:
        raise ScriptConversionError("لا مشاهد قابلة للبناء من البيانات المتاحة (Rule 27)")

    return {
        "composition": "SceneReel",
        "brandName": "دليل الاستثمار",
        "settings": {
            "brandName": "دليل الاستثمار",
            "logoUrl": "logo-square.png",
            "palette": "dark",
            "font": "cairo",
        },
        "meta": {
            "market": market,
            "contentType": ct,
            "source": content.get("source"),
            "dataTimestamp": content.get("data_timestamp"),
            "generatedAt": content.get("generated_at"),
            "origin": "marketing_content_engine → script_to_scenes (P3)",
        },
        "voiceoverText": "",
        "scenes": scenes,
    }


def _load_content_file(path: Path):
    """يرجع (content, raw_data) — يقبل GeneratedContent مباشرة أو {content,data}."""
    d = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(d, dict) and "content" in d and isinstance(d["content"], dict):
        return d["content"], d.get("data")
    return d, None


def main() -> int:
    parser = argparse.ArgumentParser(description="تحويل سكربتات المحتوى إلى مشاهد موحدة (P3)")
    parser.add_argument("--content-file", help="ملف GeneratedContent (to_dict) أو {content,data}")
    parser.add_argument("--market", help="بديل --content-file: السوق")
    parser.add_argument("--content-type", help="بديل --content-file: نوع المحتوى")
    parser.add_argument("--data", help="بيانات خام JSON للمولّد (اختياري)")
    parser.add_argument("--title", help="عنوان جاهز (بدونه يُستخدم عنوان النوع العربي)")
    parser.add_argument("--body", help="نص جاهز (بدونه يُبنى من البيانات الخام إن أمكن)")
    parser.add_argument("--out", required=True, help="مسار ملف الحملة الناتج (campaign JSON)")
    parser.add_argument("--split-scenes", action="store_true",
                        help="كتابة ملف مشاهد منفصل <out>.scenes.json للتحرير اليدوي")
    args = parser.parse_args()

    try:
        if args.content_file:
            content, raw = _load_content_file(Path(args.content_file))
        elif args.market and args.content_type:
            raw = json.loads(args.data) if args.data else None
            title = args.title or AR_LABELS.get(args.content_type, args.content_type)
            body = args.body or ""
            if not body and isinstance(raw, dict):
                # بناء نص مبسط من البيانات الخام للعرض فقط — الأرقام تبقى هي المرجع.
                body = " ".join(f"{k}: {v}" for k, v in raw.items())
            content = {
                "market": args.market, "content_type": args.content_type,
                "title": title, "body": body, "has_real_data": True,
                "source": "cli", "data_timestamp": None, "generated_at": None,
                "missing_data_reason": None,
            }
        else:
            parser.error("--content-file أو (--market + --content-type) مطلوبة")

        campaign = content_to_campaign(content, raw)
        out = Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(campaign, ensure_ascii=False, indent=2), encoding="utf-8")
        total_sec = sum(s.get("durationSec", 3) for s in campaign["scenes"])
        print(f"✅ الحملة: {out} — {len(campaign['scenes'])} مشاهد ({total_sec:.1f} ثانية)")
        if args.split_scenes:
            sp = Path(str(out) + ".scenes.json")
            sp.write_text(json.dumps({"scenes": campaign["scenes"]}, ensure_ascii=False, indent=2),
                          encoding="utf-8")
            print(f"✅ ملف المشاهد للتحرير: {sp}")
        print("الخطوة التالية (على اللابتوب):")
        print(f"  python3 remotion-studio/produce_ad.py --campaign {out} --silent-first")
        return 0
    except ScriptConversionError as e:
        print(f"❌ رفض التحويل: {e}", file=sys.stderr, flush=True)
        return 2
    except Exception as e:  # noqa: BLE001 — خطأ واحد واضح على الحد
        print(f"❌ فشل غير متوقع: {e}", file=sys.stderr, flush=True)
        return 1


if __name__ == "__main__":
    sys.exit(main())
