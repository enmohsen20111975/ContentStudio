"""backend/media_paths.py — حل مسارات الوسائط المحلية من src الواجهة.
================================================================================
واجهة الاستوديو تخزّن أصول الصوت/الصور بصيغة روابط بروكسي:
  /api/outputs/<rel>   → داخل شجرة outputs (رفع الأصول، الكاش…)
  /public/<rel>        → أصول remotion-engine/public
هذه الوحدة (SRP) هي النسخة الوحيدة التي تحوّل تلك الروابط إلى مسار ملف فعلي
مقيد بجذر المستودع — بلا اجتياز مسارات (``..`` مرفوض) ولا تخمين.
"""
from __future__ import annotations

from pathlib import Path

from backend.projects_store import OUTPUTS_DIR, ROOT


def resolve_media_file(src: str, engine_dir: str = "remotion-engine") -> Path | None:
    """يحل src الواجهة إلى Path ملف فعلي — None إن كان خارجياً أو غير موجود.

    يقبل فقط الروابط الداخلية المعروفة (/api/outputs، /public) أو مساراً
    مطلقاً داخل جذر المستودع — أي شيء آخر (http/blob) يعيد None بأمان.
    """
    if not src:
        return None
    src = src.strip()
    if src.startswith(("http://", "https://", "blob:")):
        return None
    if src.startswith("/api/outputs/"):
        f = (OUTPUTS_DIR / src[len("/api/outputs/"):]).resolve()
        return f if f.is_file() and OUTPUTS_DIR.resolve() in f.parents else None
    if src.startswith("/public/"):
        f = (ROOT / engine_dir / "public" / src[len("/public/"):]).resolve()
        root = (ROOT / engine_dir / "public").resolve()
        return f if f.is_file() and root in f.parents else None
    return None
