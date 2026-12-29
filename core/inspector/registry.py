"""registry.py — البوابة الموحدة لمستكشف الشاشات (Wave 9A — المخرج 1).
================================================================================
`inspect_project(source)` تختار المحوّل المناسب حسب معرّف المصدر المسجّل في
`config/project_sources.local.json` وتعيد JSON نظيفاً — قراءة فقط، 0 VRAM،
بلا أي شبكة، وفشل صريح برسالة عربية عند مصدر غير مدعوم (Rule 27).
"""
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List

from core.inspector.glm_inspector import inspect_glm
from core.inspector.m2y_edu_inspector import inspect_m2y_education
from core.inspector.schema import ScreenBlueprint, validate_blueprint

# مطابقة المعرّفات الكانونية للمشروعين (كما يسمّيهما المالك في sources)
_CONVERTER_BY_TOKEN = (
    ("glm", inspect_glm),
    ("invist", inspect_glm),
    ("m2y", inspect_m2y_education),
)


def _pick_converter(source: Dict[str, Any]):
    """اختيار المحوّل من معرّف المصدر فعلياً — بلا افتراضات صامتة."""
    sid = str(source.get("id") or "").lower()
    for token, fn in _CONVERTER_BY_TOKEN:
        if token in sid:
            return fn
    raise ValueError(
        f"المصدر «{source.get('id') or '—'}» غير مدعوم في مستكشف الشاشات — "
        "المعرّف يجب أن يحتوي «glm» أو «invist» (GLMinvestment) أو «m2y» "
        "(M2Y-Education-Platform)؛ أو أضف محوّلاً جديداً في core/inspector/")


def inspect_project(source: Dict[str, Any]) -> Dict[str, Any]:
    """يستكشف مشروعاً مسجّلاً ويعيد JSON نظيفاً — يتطلب workspace_path حقيقي."""
    raw = str(source.get("workspace_path") or "").strip()
    if not raw:
        raise ValueError(
            f"المصدر «{source.get('id')}» بلا workspace_path — الاستكشاف من الكود "
            "يحتاج مجلد المشروع المحلي (الصلاحية قراءة فقط)")
    ws = Path(raw).expanduser().resolve()
    if not ws.is_dir():
        raise ValueError(
            f"مجلد المشروع غير موجود: «{raw}» — سجّل المسار الصحيح أولاً (قراءة فقط)")

    converter = _pick_converter(source)
    blueprints: List[ScreenBlueprint] = converter(source)
    invalid = [validate_blueprint(bp) for bp in blueprints]
    bad = [e for e in invalid if e]
    if bad:
        raise ValueError("مخططات غير صالحة من المحوّل: " + " | ".join(bad[:3]))

    return {
        "source_id": source.get("id"),
        "brand_id": source.get("brand_id"),
        "workspace_path": str(ws),
        "read_only": True,
        "zero_vram": True,
        "inspected_at": datetime.now().isoformat(),
        "converter": converter.__module__,
        "stats": {
            "screens": len(blueprints),
            "kinds": {k: sum(1 for b in blueprints if b.kind == k)
                      for k in sorted({b.kind for b in blueprints})},
            "interactive_controls": sum(len(b.interactive_controls) for b in blueprints),
        },
        "blueprints": [b.to_dict() for b in blueprints],
    }


def find_blueprint(inspected: Dict[str, Any], screen_id: str) -> Dict[str, Any]:
    """اختيار شاشة واحدة من نتيجة الاستكشاف — فشل صريح إن غابت (لا تخمين)."""
    for bp in inspected.get("blueprints", []):
        if str(bp.get("screen_id")) == str(screen_id):
            return bp
    known = [str(b.get("screen_id")) for b in inspected.get("blueprints", [])[:12]]
    raise ValueError(
        f"الشاشة «{screen_id}» غير موجودة في نتيجة الاستكشاف — "
        f"أمثلة متاحة: {known}")


if __name__ == "__main__":
    print(json.dumps({"note": "CLI demo مُعطَّل عمداً — استخدم inspect_project(source) من الخلفية"},
                     ensure_ascii=False))
