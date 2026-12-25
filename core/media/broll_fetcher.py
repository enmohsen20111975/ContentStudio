"""core/media/broll_fetcher.py — جالب B-Roll تجاري بكاش محلي (0 VRAM).
================================================================================
مُخرَج Wave 3.3 — وسائط مجانية للاستخدام التجاري من Pexels / Pixabay:

  - المفاتيح من البيئة حصراً: PEXELS_API_KEY أو PIXABAY_API_KEY
    (Rule 61 — ممنوع تضمين أي مفتاح داخل أي ملف بالمستودع).
  - الكاش المحلي: outputs/broll_cache/<sha1>.<ext> + فهرس JSON لكل استعلام —
    الاستعلام المتكرر يحمّل صفر بايت (يُقرأ من الكاش مباشرة).
  - غياب المفتاح أو فشل الشبكة = حالة عربية صادقة + قائمة فارغة — صفر انهيار
    وصفر روابط مختلقة (Rule 27).
  - HTTP عبر urllib من المكتبة القياسية (بلا تبعيات جديدة — المادة 4).

توفر دالة attach_auto_broll لخط الإنتاج: عند auto_broll=true ووجود مفتاح،
تُرفق صور B-Roll ملائمة للمشاهد التي بلا صورة/لقطة شاشة فقط.
"""
from __future__ import annotations

import hashlib
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional

ROOT = Path(__file__).resolve().parent.parent.parent
CACHE_DIR = ROOT / "outputs" / "broll_cache"
HTTP_TIMEOUT = 20
CACHE_META_MAX_BYTES = 400_000  # سقف آمن لفهرس الاستعلام المُخزَّن

PEXELS_IMAGE = "https://api.pexels.com/v1/search"
PEXELS_VIDEO = "https://api.pexels.com/videos/search"
PIXABAY_IMAGE = "https://pixabay.com/api/"
PIXABAY_VIDEO = "https://pixabay.com/api/videos/"

VIDEO_EXTS = {".mp4", ".webm", ".mov"}
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def api_keys() -> Dict[str, Optional[str]]:
    """المفاتيح من البيئة حصراً — لا قراءة ملفات ولا قيم افتراضية مختلقة."""
    pexels = (os.environ.get("PEXELS_API_KEY") or "").strip() or None
    pixabay = (os.environ.get("PIXABAY_API_KEY") or "").strip() or None
    return {"pexels": pexels, "pixabay": pixabay}


def has_any_api_key() -> bool:
    keys = api_keys()
    return bool(keys["pexels"] or keys["pixabay"])


def _http_get_json(url: str, headers: Optional[Dict[str, str]] = None) -> Dict[str, Any]:
    req = urllib.request.Request(url, headers=headers or {"User-Agent": "ContentStudio/1.0"})
    with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _empty(message_ar: str, provider: Optional[str] = None) -> Dict[str, Any]:
    out: Dict[str, Any] = {"ok": False, "provider": provider, "message_ar": message_ar, "items": []}
    return out


def _pexels_items(data: Dict[str, Any], media: str, limit: int) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    if media == "video":
        for v in (data.get("videos") or [])[:limit]:
            files = sorted(v.get("video_files") or [],
                           key=lambda f: (f.get("width") or 0))
            pick = next((f for f in files if (f.get("width") or 0) >= 1280),
                        files[-1] if files else None)
            if not pick or not pick.get("link"):
                continue
            items.append({
                "id": f"pexels-{v.get('id')}", "type": "video",
                "url": pick["link"], "width": pick.get("width"),
                "height": pick.get("height"), "duration_sec": v.get("duration"),
                "author": (v.get("user") or {}).get("name"), "source": "pexels",
            })
    else:
        for p in (data.get("photos") or [])[:limit]:
            src = (p.get("src") or {})
            url = src.get("large2x") or src.get("large") or p.get("original")
            if not url:
                continue
            items.append({
                "id": f"pexels-{p.get('id')}", "type": "image",
                "url": url, "width": p.get("width"), "height": p.get("height"),
                "author": p.get("photographer"), "source": "pexels",
            })
    return items


def _pixabay_items(data: Dict[str, Any], media: str, limit: int) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    if media == "video":
        for v in (data.get("hits") or [])[:limit]:
            vids = v.get("videos") or {}
            pick = vids.get("large") or vids.get("medium") or vids.get("small")
            if not pick or not pick.get("url"):
                continue
            items.append({
                "id": f"pixabay-{v.get('id')}", "type": "video",
                "url": pick["url"], "width": pick.get("width"),
                "height": pick.get("height"), "duration_sec": v.get("duration"),
                "author": v.get("user"), "source": "pixabay",
            })
    else:
        for p in (data.get("hits") or [])[:limit]:
            url = p.get("largeImageURL") or p.get("webformatURL")
            if not url:
                continue
            items.append({
                "id": f"pixabay-{p.get('id')}", "type": "image",
                "url": url, "width": p.get("imageWidth"), "height": p.get("imageHeight"),
                "author": p.get("user"), "source": "pixabay",
            })
    return items


def search(query: str, media: str = "image", limit: int = 6) -> Dict[str, Any]:
    """بحث B-Roll — يقرأ من الكاش أولاً، وإلا يجلب من أول مزوّد متاح بمفتاح.

    يعيد {ok, provider, message_ar, items:[{id,type,url,width,height,author,
    source, cached_path?}]} — غياب المفتاح/فشل الشبكة = حالة صادقة بلا روابط مختلقة.
    """
    query = (query or "").strip()
    media = media if media in ("image", "video") else "image"
    limit = max(1, min(int(limit or 6), 12))
    if not query:
        return _empty("اكتب كلمة بحث للـ B-Roll أولاً")

    cache_key = hashlib.sha1(f"{query}|{media}|{limit}".encode("utf-8")).hexdigest()[:16]
    meta_path = CACHE_DIR / f"q_{cache_key}.json"
    if meta_path.exists():
        try:
            cached = json.loads(meta_path.read_text(encoding="utf-8"))
            items = cached.get("items") or []
            for it in items:
                cp = it.get("_cache_file")
                it["cached_path"] = str(CACHE_DIR / cp) if cp and (CACHE_DIR / cp).exists() else None
            return {"ok": True, "provider": cached.get("provider"),
                    "message_ar": f"من الكاش المحلي (صفر تحميل): «{query}»",
                    "items": items, "cache_key": cache_key}
        except (json.JSONDecodeError, OSError):
            pass  # كاش تالف — نعيد الجلب الصادق

    keys = api_keys()
    provider: Optional[str] = None
    data: Optional[Dict[str, Any]] = None
    try:
        if keys["pexels"]:
            provider = "pexels"
            url = (PEXELS_VIDEO if media == "video" else PEXELS_IMAGE)
            q = urllib.parse.urlencode({"query": query, "per_page": limit})
            data = _http_get_json(f"{url}?{q}", {"Authorization": keys["pexels"]})
        elif keys["pixabay"]:
            provider = "pixabay"
            url = (PIXABAY_VIDEO if media == "video" else PIXABAY_IMAGE)
            q = urllib.parse.urlencode({"key": keys["pixabay"], "q": query, "per_page": limit})
            data = _http_get_json(f"{url}?{q}")
        else:
            return _empty(
                "لا مفتاح B-Roll مضبوط في البيئة (PEXELS_API_KEY أو PIXABAY_API_KEY) — "
                "الميزة معطّلة بأمان بلا أي روابط مختلقة؛ أضف المفتاح في .env ثم أعد المحاولة")
    except urllib.error.HTTPError as exc:
        return _empty(f"رفض المزوّد الطلب (HTTP {exc.code}) — تحقق من صلاحية المفتاح", provider)
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
        return _empty(f"فشل الاتصال بالمزوّد: {type(exc).__name__} — تحقق من الإنترنت", provider)

    if data is None:
        return _empty("لا استجابة من المزوّد", provider)
    items = (_pexels_items(data, media, limit) if provider == "pexels"
             else _pixabay_items(data, media, limit))
    if not items:
        return _empty(f"لا نتائج للبحث «{query}» على {provider}", provider)

    for it in items:
        it["cached_path"] = None
        it["_cache_file"] = None
    try:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        meta = {"query": query, "media": media, "provider": provider, "items": items}
        meta_path.write_text(json.dumps(meta, ensure_ascii=False)[:CACHE_META_MAX_BYTES],
                             encoding="utf-8")
    except OSError:
        pass  # فشل الكاش لا يفشل البحث — النتائج الحقيقية كافية
    return {"ok": True, "provider": provider,
            "message_ar": f"{len(items)} نتيجة حقيقية من {provider} لـ «{query}»",
            "items": items, "cache_key": cache_key}


def download_to_cache(item: Dict[str, Any]) -> Dict[str, Any]:
    """ينزّل عنصر B-Roll إلى الكاش — الاستعلام/الملف المتكرر = صفر بايت.

    يعيد {ok, cached_path, bytes, message_ar?} — بلا روابط مختلقة أبداً.
    """
    url = str(item.get("url") or "")
    if not url.startswith(("http://", "https://")):
        return {"ok": False, "message_ar": "رابط غير صالح — لا تنزيل"}
    digest = hashlib.sha1(url.encode("utf-8")).hexdigest()[:20]
    ext = Path(urllib.parse.urlsplit(url).path).suffix.lower() or ".jpg"
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    dst = CACHE_DIR / f"b_{digest}{ext}"
    if dst.exists() and dst.stat().st_size > 0:
        return {"ok": True, "cached_path": str(dst), "bytes": dst.stat().st_size,
                "message_ar": "موجود في الكاش بالفعل — صفر تحميل"}

    req = urllib.request.Request(url, headers={"User-Agent": "ContentStudio/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = resp.read()
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, OSError) as exc:
        return {"ok": False, "message_ar": f"فشل التنزيل: {type(exc).__name__}"}
    if not data:
        return {"ok": False, "message_ar": "استجابة فارغة من المزوّد"}
    dst.write_bytes(data)
    # سجّل ملف الكاش في الفهرس ليعيد الاستعلام مسار الملف جاهزاً
    for meta_path in CACHE_DIR.glob("q_*.json"):
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            for it in meta.get("items") or []:
                if it.get("url") == url:
                    it["_cache_file"] = dst.name
                    meta_path.write_text(
                        json.dumps(meta, ensure_ascii=False)[:CACHE_META_MAX_BYTES],
                        encoding="utf-8")
        except (json.JSONDecodeError, OSError):
            continue
    return {"ok": True, "cached_path": str(dst), "bytes": len(data)}


def attach_auto_broll(scenes: List[Dict[str, Any]], query: str,
                      media: str = "image") -> Dict[str, Any]:
    """يرفق B-Roll محلياً (من الكاش) للمشاهد التي بلا صورة/لقطة فقط.

    يُستدعى من خط الإنتاج عند auto_broll=true — بلا مفتاح: حالة صادقة و
    المشاهد تبقى كما هي حرفياً. المشاهد المرفق لها path محلي حقيقي فقط.
    """
    if not has_any_api_key():
        return {"ok": False, "added": 0, "message_ar":
                "B-Roll التلقائي معطّل — لا مفتاح API في البيئة (بلا روابط مختلقة)"}
    res = search(query, media=media, limit=max(4, len(scenes)))
    if not res.get("ok") or not res.get("items"):
        return {"ok": False, "added": 0,
                "message_ar": res.get("message_ar") or "لا نتائج B-Rool صالحة"}
    added = 0
    idx = 0
    for scene in scenes:
        if not isinstance(scene, dict) or scene.get("image"):
            continue  # المشهد عنده صورة/لقطة حقيقية — لا نلمسه (Rule 27)
        while idx < len(res["items"]):
            item = res["items"][idx]
            idx += 1
            dl = download_to_cache(item)
            if dl.get("ok") and dl.get("cached_path"):
                scene["image"] = dl["cached_path"]
                scene["imageBadge"] = f"B-Roll: {item.get('author') or item.get('source')}"
                added += 1
                break
    return {"ok": added > 0, "added": added, "message_ar":
            f"أُرفقت {added} وسائط B-Roll من الكاش المحلي للمشاهد الخالية من الصور"}
