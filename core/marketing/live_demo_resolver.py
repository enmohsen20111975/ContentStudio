"""core/marketing/live_demo_resolver.py — التصوير الحي التلقائي قبل الريندر (Wave 7 — 7.1).
================================================================================
بدل البحث السلبي عن لقطات قديمة، يضمن هذا المُحلّل وجود أصل حي طازج للبراند
قبل أي ريندر — بصدق كامل (Rule 27) وبلا أي لقطات وهمية:

  1) فحص أحدث لقطة/فيديو للبراند في `outputs/<brand>/captures/**` (الناتج
     الكانوني لـ live_capture) و`outputs/capture_*` (النمط الموثّق سابقاً —
     يُنسَب للبراند عبر manifest فقط).
  2) لقطة حديثة (< max_age_hours) ← تُعاد فوراً (fresh=False) بلا أي شبكة.
  3) لا لقطة حديثة + للبراند live_url مسجّل في sources ← تصوير حي أوتوماتيكي
     عبر core/capture/live_capture.py بمتصفح chrome-headless-shell المحلي
     (صفر تحميل Chromium) مع بث التقدم للكونسول الحي job.emit("capture", ...).
  4) غياب live_url أو فشل الوصول ← {"path": "", "kind": "none", "warning_ar"}
     بصراحة — الريندر يكمل نصياً ولا يُختلق شيء.

قراءة وتصوير فقط (دستور المادة 2) — ومنع SSRF من التصميم: المسارات تُحل حصراً
على أصل live_url المسجّل داخل sources.py نفسه.
"""
from __future__ import annotations

import time
from pathlib import Path
from typing import Any, Dict, List, Optional

ROOT = Path(__file__).resolve().parent.parent.parent
OUTPUTS_DIR = ROOT / "outputs"
MEDIA_EXTS = {".png": "image", ".jpg": "image", ".jpeg": "image",
              ".mp4": "video", ".webm": "video"}
IMAGE_KINDS = ("image",)
VIDEO_KINDS = ("video",)


def _emit(job: Any, message_ar: str, pct: Optional[int] = None) -> None:
    if job is not None and hasattr(job, "emit"):
        try:
            job.emit("capture", message_ar, pct)
        except Exception:  # noqa: BLE001 — بث الكونسول لا يهدم مسار الإنتاج
            pass


def _scan_capture_dirs(brand_id: str) -> List[Path]:
    """أصول التصوير المرشّحة — مُنسَبة للبراند فعلياً (بلا لقطات براند آخر)."""
    hits: List[Path] = []
    # 1) الناتج الكانوني لـ live_capture — البراند اسم أول مجلد داخل outputs/
    brand_dir = OUTPUTS_DIR / str(brand_id or "_") / "captures"
    if brand_dir.is_dir() and brand_id:
        hits.extend(p for p in brand_dir.rglob("*") if p.suffix.lower() in MEDIA_EXTS)
    # 2) النمط الموثّق outputs/capture_* — يُنسَب عبر manifest.brand_id فقط
    for d in OUTPUTS_DIR.glob("capture_*"):
        if not d.is_dir():
            continue
        manifest = next((d.glob("*manifest.json")), None)
        if manifest is not None:
            try:
                import json  # noqa: PLC0415 — استيراد مؤجل خفيف

                if str(json.loads(manifest.read_text(encoding="utf-8"))
                       .get("brand_id") or "") == str(brand_id):
                    hits.extend(p for p in d.glob("*") if p.suffix.lower() in MEDIA_EXTS)
            except (OSError, ValueError):
                pass  # manifest تالف — لا نسبة أعمى (بلا تزييف)
    return hits


def _newest_asset(brand_id: str) -> Optional[Dict[str, Any]]:
    """أحدث أصل حقيقي للبراند — video ثم image حسب الأحدث مطلقاً."""
    best: Optional[Path] = None
    for p in _scan_capture_dirs(brand_id):
        try:
            if best is None or p.stat().st_mtime > best.stat().st_mtime:
                best = p
        except OSError:
            continue
    if best is None:
        return None
    age_h = max(0.0, (time.time() - best.stat().st_mtime) / 3600.0)
    return {"path": str(best), "kind": MEDIA_EXTS[best.suffix.lower()],
            "age_hours": round(age_h, 2), "fresh": False}


def _source_with_live_url(brand_id: str) -> Optional[Dict[str, Any]]:
    from core.harvester import sources as src_reg  # noqa: PLC0415

    for s in src_reg.load_sources():
        if str(s.get("brand_id") or "") == str(brand_id) and s.get("live_url"):
            return s
    return None


def _capture_fresh(source: Dict[str, Any], job: Any) -> Dict[str, Any]:
    """تصوير حي أوتوماتيكي الآن — لقطات PNG حقيقية فقط عبر live_capture."""
    try:
        from core.capture import live_capture  # noqa: PLC0415

        routes = [str(r) for r in (source.get("capture_routes") or ["/"])] or ["/"]
        pdir = live_capture.capture_dir(source)
        _emit(job, f"لقطة حية قديمة/غائبة — تصوير حي طازج يبدأ الآن لـ «{source.get('id')}»…")
        res = live_capture.run_screenshots(
            source, routes, "mobile", pdir,
            log=lambda m: _emit(job, str(m)[:220]))
        files = [f for f in (res.get("files") or []) if f.get("file", "").endswith(".png")]
        if not files:
            return {"path": "", "kind": "none", "fresh": False, "age_hours": None,
                    "warning_ar": "اكتمل التصوير بلا لقطات PNG صالحة — سجّل التفاصيل في الكونسول"}
        f0 = files[0]
        _emit(job, f"لقطة حية طازة جاهزة فعلاً: {Path(f0['file']).name}")
        return {"path": str(pdir / f0["file"]), "kind": "image", "fresh": True,
                "age_hours": 0.0, "source_id": str(source.get("id") or ""),
                "public_url": str(f0.get("url") or "")}
    except Exception as exc:  # noqa: BLE001 — فشل التصوير صادق لا مصمت
        return {"path": "", "kind": "none", "fresh": False, "age_hours": None,
                "warning_ar": f"تعذر التصوير الحي تلقائياً ({type(exc).__name__}) — "
                              "المشاهدة النصية بصراحة بلا لقطات وهمية"}


def ensure_live_demo_asset(brand_id: str, column: str = "",
                           max_age_hours: float = 6.0, job: Any = None) -> Dict[str, Any]:
    """ضمان أصل حي طازج للبراند قبل الريندر — الواجهة الوحيدة (Wave 7).

    - لقطة/فيديو حديث (< max_age_hours) ← يُعاد فوراً (fresh=False).
    - قديم/غائب + live_url مسجّل ← تصوير حي أوتوماتيكي (fresh=True) ببث حي.
    - بلا live_url أو فشل شبكة ← kind="none" + warning_ar صادق (بلا تزييف).
    """
    _ = column  # العمود لا يغيّر مصدر اللقطة — محفوظ للتواقيع المستقبلية
    newest = _newest_asset(brand_id)
    if newest and newest["age_hours"] < float(max_age_hours):
        _emit(job, f"لقطة حية حديثة ({newest['age_hours']:.1f} س) — تُستخدم كما هي بلا شبكة")
        return newest
    source = None
    try:
        source = _source_with_live_url(brand_id)
    except (OSError, ValueError) as exc:
        return {"path": "", "kind": "none", "fresh": False, "age_hours": newest["age_hours"] if newest else None,
                "warning_ar": f"سجل المصادر غير متاح ({type(exc).__name__}) — بلا تصوير تلقائي"}
    if source is None:
        return {"path": "", "kind": "none", "fresh": False,
                "age_hours": newest["age_hours"] if newest else None,
                "warning_ar": "لا live_url مسجّل لهذا البراند — التصوير الحي التلقائي مرفوق بصراحة"}
    return _capture_fresh(source, job)


if __name__ == "__main__":
    import json  # noqa: PLC0415

    print(json.dumps(ensure_live_demo_asset("__demo__"), ensure_ascii=False))
