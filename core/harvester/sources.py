"""sources.py — سجل مصادر المشاريع (`Project Sources Registry`) — Wave 2 المخرج 2.1.
==================================================================================
إدارة قائمة مشاريع المالك المرتبطة بالاستوديو (CRUD كامل) في ملف محلي مستبعد
من Git (`config/project_sources.local.json` — .gitignore يغطيه حرفياً)، مع
`config/project_sources.example.json` كنموذج نظيف للمجتمع.

قواعد ملزمة:
- **قراءة فقط (`Read-Only`):** `workspace_path` مجلد مشروع خارجي — المسح والقراءة
  فقط، وممنوع أي كتابة داخل أي مشروع خارجي (دستور المادة 2).
- **منع SSRF من التصميم:** `live_url` يُتحقق من مخططه ومضيفه عند التسجيل، وأي
  مسار لقطة يجب أن يبدأ بـ `/` ويُحل حصراً على أصل (`origin`) الـ `live_url`
  المعرّف في المصدر نفسه — لا مضيف قادم من الوصفة أو الواجهة أبداً.
  حارس المسارات الداخلي مستعار من `remotion-engine/capture_screens.py` (Rule 28).
- **لا مسارات شخصية في Git:** ملف السجل محلي مستبعد — النموذج الملتزم يستخدم
  عناصر نائبة فقط (Rule 61).
- **فشل صريح:** كل خطأ تحقق رسالة عربية واضحة (Rule 27).
"""
from __future__ import annotations

import json
import re
import sys
import urllib.parse
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

ROOT = Path(__file__).resolve().parent.parent.parent
SOURCES_FILE = ROOT / "config" / "project_sources.local.json"

ALLOWED_ASPECTS = ("9:16", "16:9", "1:1")
ALLOWED_SCHEMES = ("http", "https")
# http (غير المشفّر) مسموح للمضيف المحلي فقط — أي مضيف خارجي يتطلب https
LOCAL_HOSTS = {"localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]"}
ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,48}$")
MAX_ROUTES = 30
MAX_URL_LEN = 300


class SourceError(ValueError):
    """خطأ تحقق صريح برسالة عربية واضحة (Rule 27)."""


# ── الحارس الكانوني لمسارات اللقطات (Rule 28 — لا نسخة ثانية) ──────────────

def canonical_validate_route(raw: str) -> Optional[str]:
    """يعيد رسالة الخطأ العربية إن كان المسار غير آمن، أو None إن كان سليماً.
    يُستعار حصراً من `remotion-engine/capture_screens.validate_capture_path`."""
    remotion_dir = str(ROOT / "remotion-engine")
    if remotion_dir not in sys.path:
        sys.path.insert(0, remotion_dir)
    try:
        from capture_screens import validate_capture_path  # noqa: PLC0415 — استيراد مؤجل
        return validate_capture_path(raw)
    except ImportError as exc:
        raise SourceError(
            "تعذر استيراد حارس المسارات الكانوني remotion-engine/capture_screens.py — "
            f"تحقق من وجود الملف: {exc}") from exc


# ── تحقق URL الحي (منع SSRF عند التسجيل) ───────────────────────────────────

def validate_live_url(raw: str) -> str:
    """يرجع الـ URL منظّماً أو يرفع SourceError برسالة عربية واضحة.
    السياسة: `http` للمضيف المحلي فقط — أي مضيف آخر يتطلب `https`."""
    url = str(raw or "").strip()
    if not url:
        raise SourceError("live_url فارغ — أدخل رابطاً حياً http://localhost:PORT أو https://…")
    if len(url) > MAX_URL_LEN:
        raise SourceError("live_url أطول من الحد المسموح (300 حرف)")
    for tok in (" ", "@", "\\", "`", "${", "\n", "\r", "\t"):
        if tok in url:
            raise SourceError(f"live_url يحتوي رمزاً محظوراً ({tok!r}) — ممنوع تضمين بيانات دخول أو أوامر")
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme.lower() not in ALLOWED_SCHEMES:
        raise SourceError(
            f"مخطط الرابط غير مسموح «{parsed.scheme or '—'}» — المسموح http (محلي) أو https فقط")
    if not parsed.hostname:
        raise SourceError("live_url بلا مضيف — مثال صحيح: http://localhost:3000")
    host = parsed.hostname.lower()
    if parsed.scheme.lower() == "http" and host not in LOCAL_HOSTS:
        raise SourceError(
            f"مضيف http غير محلي ممنوع («{host}») — الروابط الخارجية تتطلب https (منع SSRF)")
    return url.rstrip("/")


def validate_route(route: str) -> str:
    """مسار لقطة داخلي يبدأ بـ / حصراً (حارس capture_screens الكانوني)."""
    r = str(route or "").strip()
    err = canonical_validate_route(r)
    if err:
        raise SourceError(err)
    return r


def resolve_route_url(source: Dict[str, Any], route: str) -> str:
    """يحل مساراً داخلياً على أصل المصدر الحصري — أي تهريب مضيف = رفض صريح (SSRF)."""
    live = str(source.get("live_url") or "").rstrip("/")
    if not live:
        raise SourceError(f"المصدر «{source.get('id')}» بلا live_url — أضف الرابط الحي أولاً")
    r = validate_route(route)
    target = urllib.parse.urlsplit(f"{live}{r}")
    origin = urllib.parse.urlsplit(live)
    same_origin = (target.scheme.lower(), target.hostname or "", target.port)
    if same_origin != (origin.scheme.lower(), origin.hostname or "", origin.port):
        raise SourceError(
            "رفض SSRF: المسار يحاول الهروب من أصل المصدر "
            f"«{origin.scheme}://{origin.hostname}:{origin.port}» إلى "
            f"«{target.scheme}://{target.hostname}:{target.port}»")
    return f"{live}{r}"


# ── تحقق بنية المصدر ───────────────────────────────────────────────────────

def _existing_brand_ids() -> List[str]:
    core_dir = str(ROOT)
    if core_dir not in sys.path:
        sys.path.insert(0, core_dir)
    from core.brand_registry import list_brands  # noqa: PLC0415
    return [b["id"] for b in list_brands()]


def validate_source(data: Dict[str, Any], *, existing_id: Optional[str] = None) -> Dict[str, Any]:
    """تحقق شامل + تطبيع حقول المصدر — يرفع SourceError عند أول مخالفة."""
    sid = str(data.get("id") or "").strip()
    if existing_id is None:
        if not ID_RE.match(sid):
            raise SourceError(
                f"المعرّف «{sid or '—'}» غير صالح — حروف لاتينية صغيرة وأرقام و_- (مثال: my_app)")
        if source_exists(sid):
            raise SourceError(f"المعرّف «{sid}» مسجل مسبقاً — اختر معرّفاً آخر")
    else:
        if not ID_RE.match(str(existing_id)):
            raise SourceError(f"المعرّف الحالي غير صالح: {existing_id}")
    name_ar = str(data.get("name_ar") or "").strip()
    if not name_ar:
        raise SourceError("الاسم العربي (name_ar) مطلوب")
    brand_id = str(data.get("brand_id") or "").strip()
    if brand_id not in _existing_brand_ids():
        raise SourceError(f"البراند «{brand_id or '—'}» غير مسجل في brands/*/brand.json")
    aspect = str(data.get("default_aspect") or "9:16").strip()
    if aspect not in ALLOWED_ASPECTS:
        raise SourceError(f"المقاس «{aspect}» غير معروف — المسموح: {list(ALLOWED_ASPECTS)}")

    workspace_path = str(data.get("workspace_path") or "").strip()
    live_url = str(data.get("live_url") or "").strip()
    if not workspace_path and not live_url:
        raise SourceError("أدخل مجلداً محلياً (workspace_path) أو رابطاً حياً (live_url) — على الأقل واحداً")
    if workspace_path and live_url:
        # كلاهما مسموح — لكن live_url يتحقق دائماً
        validate_live_url(live_url)

    routes_raw = data.get("capture_routes") or []
    if not isinstance(routes_raw, list):
        raise SourceError("capture_routes يجب أن تكون قائمة مسارات تبدأ بـ /")
    if len(routes_raw) > MAX_ROUTES:
        raise SourceError(f"capture_routes أكبر من الحد ({MAX_ROUTES})")
    routes: List[str] = []
    for r in routes_raw:
        rr = validate_route(str(r))
        if rr not in routes:
            routes.append(rr)
    if not routes and live_url:
        routes = ["/"]  # الافتراضي الصادق: الصفحة الرئيسية فقط

    return {
        "id": existing_id if existing_id is not None else sid,
        "name_ar": name_ar,
        "brand_id": brand_id,
        "description_ar": str(data.get("description_ar") or "").strip(),
        "workspace_path": workspace_path,
        "live_url": validate_live_url(live_url) if live_url else "",
        "api_url": str(data.get("api_url") or "").strip(),
        "capture_routes": routes,
        "default_aspect": aspect,
    }


# ── القراءة والكتابة على ملف السجل المحلي ──────────────────────────────────

def _read_file(path: Path) -> List[Dict[str, Any]]:
    if not path.exists():
        return []
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise SourceError(f"ملف السجل غير صالح JSON ({path.name}): {exc}") from exc
    if not isinstance(raw, list):
        raise SourceError(f"ملف السجل يجب أن يكون قائمة مصادر ({path.name})")
    return raw


def _write_file(path: Path, sources: List[Dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(sources, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def load_sources(path: Optional[Path] = None) -> List[Dict[str, Any]]:
    """يحمّل السجل — ينشئ ملفاً فارغاً تلقائياً إن غاب (بلا فشل)."""
    p = path or SOURCES_FILE
    if not p.exists():
        _write_file(p, [])
        return []
    return _read_file(p)


def source_exists(source_id: str, path: Optional[Path] = None) -> bool:
    return any(s.get("id") == source_id for s in load_sources(path))


def get_source(source_id: str, path: Optional[Path] = None) -> Dict[str, Any]:
    for s in load_sources(path):
        if s.get("id") == source_id:
            return s
    raise SourceError(f"مصدر غير مسجل: «{source_id}» — أضفه أولاً من تبويب مشاريعي")


def create_source(data: Dict[str, Any], path: Optional[Path] = None) -> Dict[str, Any]:
    src = validate_source(data)
    src["created_at"] = datetime.now().isoformat()
    src["updated_at"] = src["created_at"]
    sources = load_sources(path)
    sources.append(src)
    _write_file(path or SOURCES_FILE, sources)
    return src


def update_source(source_id: str, data: Dict[str, Any], path: Optional[Path] = None) -> Dict[str, Any]:
    sources = load_sources(path)
    for i, s in enumerate(sources):
        if s.get("id") == source_id:
            src = validate_source(data, existing_id=source_id)
            src["created_at"] = s.get("created_at") or datetime.now().isoformat()
            src["updated_at"] = datetime.now().isoformat()
            sources[i] = src
            _write_file(path or SOURCES_FILE, sources)
            return src
    raise SourceError(f"مصدر غير مسجل: «{source_id}» — لا يمكن تحديثه")


def delete_source(source_id: str, path: Optional[Path] = None) -> Dict[str, Any]:
    sources = load_sources(path)
    for i, s in enumerate(sources):
        if s.get("id") == source_id:
            sources.pop(i)
            _write_file(path or SOURCES_FILE, sources)
            return s
    raise SourceError(f"مصدر غير مسجل: «{source_id}» — لا يمكن حذفه")


# ── مساحة العمل الخارجية (قراءة فقط) ───────────────────────────────────────

def ensure_workspace(source: Dict[str, Any]) -> Path:
    """يتحقق من وجود مجلد المشروع الخارجي (قراءة فقط) — فشل صريح إن غاب."""
    raw = str(source.get("workspace_path") or "").strip()
    if not raw:
        raise SourceError(f"المصدر «{source.get('id')}» بلا workspace_path — هذا المصدر رابط حي فقط")
    p = Path(raw).expanduser().resolve()
    if not p.exists() or not p.is_dir():
        raise SourceError(f"مجلد المشروع غير موجود أو ليس مجلداً: «{raw}» — الصلاحية قراءة فقط")
    return p


if __name__ == "__main__":
    demo = load_sources()
    print(json.dumps({"count": len(demo),
                      "ids": [s.get("id") for s in demo]}, ensure_ascii=False))
