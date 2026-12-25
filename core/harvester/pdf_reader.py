"""pdf_reader.py — قراءة ملفات PDF عبر PyMuPDF (fitz) أو pypdf — سقوط رشيق (Wave 2).
==================================================================================
قواعد ملزمة:
- Rule 27 (فشل صريح): إن لم تكن أي مكتبة PDF مثبتة ← رسالة عربية واضحة
  تشرح أمر التثبيت — لا انهيار ولا نص مختلق ولا صفحات فارغة.
- قراءة فقط: لا تُكتب أي ملفات داخل مجلد المشروع الخارجي.
- حدود آمنة: عدد صفحات/حروف مقروءة محدود لتجنّب تضخم الحزمة أو شحّ الذاكرة.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Optional

MAX_PAGES = 12
MAX_CHARS_PER_PAGE = 1800


def pdf_backend_name() -> Optional[str]:
    """اسم المكتبة المتاحة: pymupdf ثم pypdf — أو None إن لم تُثبَّت أيٌّ منهما."""
    try:
        import fitz  # noqa: F401 — PyMuPDF
        return "pymupdf"
    except ImportError:
        pass
    try:
        import pypdf  # noqa: F401
        return "pypdf"
    except ImportError:
        pass
    return None


def install_hint_ar() -> str:
    return ("لا توجد مكتبة PDF مثبتة — ثبّت إحداهما (اختياري، خفيفة): "
            "`pip install pymupdf` أو `pip install pypdf` — بدونها يُتخطى استخراج نصوص PDF "
            "بصدق ويظهر الملف في القائمة بلا نص مستخرج.")


def read_pdf(path: Path, max_pages: int = MAX_PAGES) -> Dict[str, Any]:
    """يستخرج نص الصفحات + العناوين المرشحة من ملف PDF — بلا انهيار أبداً.
    يعيد {ok, backend, pages_total, pages_read, text, headings[], message_ar}."""
    p = Path(path)
    result: Dict[str, Any] = {
        "ok": False, "backend": None, "pages_total": 0, "pages_read": 0,
        "text": "", "headings": [], "message_ar": "",
    }
    if not p.exists():
        result["message_ar"] = f"ملف PDF غير موجود: {p.name}"
        return result
    backend = pdf_backend_name()
    if backend is None:
        result["message_ar"] = install_hint_ar()
        return result

    texts: List[str] = []
    headings: List[str] = []
    try:
        if backend == "pymupdf":
            import fitz
            doc = fitz.open(str(p))
            result["pages_total"] = int(doc.page_count)
            for i, page in enumerate(doc):
                if i >= max_pages:
                    break
                raw = page.get_text("text") or ""
                texts.append(raw[:MAX_CHARS_PER_PAGE])
                # عناوين مرشحة: أسطر قصيرة بارزة في أول الصفحة
                for ln in raw.splitlines()[:12]:
                    ln = ln.strip()
                    if 8 <= len(ln) <= 90 and not ln.endswith((".", "،", ";")):
                        headings.append(ln)
            doc.close()
        else:  # pypdf
            from pypdf import PdfReader
            reader = PdfReader(str(p))
            result["pages_total"] = len(reader.pages)
            for i, page in enumerate(reader.pages[:max_pages]):
                try:
                    raw = page.extract_text() or ""
                except Exception:  # noqa: BLE001 — صفحة تالفة لا تُسقط الملف
                    raw = ""
                texts.append(raw[:MAX_CHARS_PER_PAGE])
                for ln in raw.splitlines()[:12]:
                    ln = ln.strip()
                    if 8 <= len(ln) <= 90 and not ln.endswith((".", "،", ";")):
                        headings.append(ln)
    except Exception as exc:  # noqa: BLE001 — أي فشل قراءة = رسالة صادقة
        result["message_ar"] = f"تعذر قراءة «{p.name}» عبر {backend}: {type(exc).__name__}: {exc}"
        return result

    result.update({
        "ok": True,
        "backend": backend,
        "pages_read": len(texts),
        "text": "\n\n".join(t for t in texts if t.strip())[:12000],
        "headings": headings[:20],
        "message_ar": "تم الاستخراج" if any(t.strip() for t in texts) else
        "الملف بلا نص قابل للاستخراج (صور ممسوحة على الأرجح)",
    })
    return result
