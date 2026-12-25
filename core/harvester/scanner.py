"""scanner.py — الماسح الآمن لمشاريع المالك قراءة فقط (`Read-Only`) — Wave 2 المخرج 2.2.
======================================================================================
يقرأ مجلد المشروع الخارجي (`workspace_path`) بحدود آمنة ويستخرج:
  1) المستندات المفتاحية: README.md / worklog.md / CHANGELOG.md / docs/*.md / *.txt
  2) أحدث إنجازات git:  git -C <ws> log -n 15 --pretty=format:%h|%ad|%s --date=short
  3) الصور والمخططات: png/jpg/jpeg/webp مع الأبعاد والحجم (لاستيرادها لـ AssetRail)
  4) ملفات PDF عبر core/harvester/pdf_reader.py (PyMuPDF/pypdf أو رسالة صادقة)

قواعد ملزمة:
- **قراءة فقط إطلاقاً** (دستور المادة 2): فتحات `open(..., "r")` + `stat` + `git log`
  فقط — لا كتابة ولا حذف ولا تعديل داخل المشروع الخارجي.
- تجاهل آمن: .git / node_modules / .venv* / __pycache__ / .next / dist / build /
  الملفات الثنائية > 10MB — ولا يخرج المسار عن مجلد المشروع.
- Rule 27: كل عنصر يعيد مسار مصدره الحقيقي — لا ملفات مختلقة.
"""
from __future__ import annotations

import subprocess
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from core.harvester import pdf_reader
from core.harvester.sources import ensure_workspace  # noqa: F401 — يُستخدم من الموجّه

IGNORE_DIRS = {
    ".git", "node_modules", "__pycache__", ".next", "dist", "build",
    ".venv", "venv", ".cache", ".turbo", ".idea", ".vscode", "coverage",
    "outputs", ".venv-gpu", ".venv312", "target",
}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
TEXT_EXTS = {".md", ".txt"}
KEY_DOC_NAMES = {"readme.md", "worklog.md", "changelog.md", "agents.md", "handoff.md"}
MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024        # نص > 2MB يُعرض بحجمه فقط
MAX_BINARY_BYTES = 10 * 1024 * 1024          # ثنائي > 10MB يُتجاهل
MAX_READ_CHARS = 4000                        # اقتطاع آمن لكل مستند
MAX_READ_LINES = 150
MAX_DOCS = 60
MAX_IMAGES = 200
MAX_PDFS = 40


def _is_ignored_dir(name: str) -> bool:
    return name in IGNORE_DIRS or name.startswith(".venv") or name == "venv"


def read_text_head(path: Path) -> Dict[str, Any]:
    """أول أسطر المستند باقتطاع آمن — قراءة فقط، مع علم الصدق truncated."""
    stat = path.stat()
    if stat.st_size > MAX_TEXT_FILE_BYTES:
        return {"text": "", "truncated": True, "chars": 0,
                "note_ar": "ملف نصي كبير — يُعرض حجمه فقط"}
    try:
        raw = path.read_text(encoding="utf-8", errors="replace")
    except OSError as exc:
        return {"text": "", "truncated": False, "chars": 0,
                "note_ar": f"تعذر فتح الملف للقراءة: {exc}"}
    lines = raw.splitlines()[:MAX_READ_LINES]
    text = "\n".join(lines)
    truncated = len(raw) > len(text) or stat.st_size > len(raw.encode("utf-8"))
    return {
        "text": text[:MAX_READ_CHARS],
        "truncated": truncated,
        "chars": len(text[:MAX_READ_CHARS]),
        "note_ar": "مقتطع آمن — المسار الكامل مذكور للرجوع إليه",
    }


def _png_size(data: bytes) -> tuple[int, int]:
    if len(data) >= 24 and data[:8] == b"\x89PNG\r\n\x1a\n":
        w = int.from_bytes(data[16:20], "big")
        h = int.from_bytes(data[20:24], "big")
        return w, h
    return -1, -1


def _jpeg_size(data: bytes) -> tuple[int, int]:
    i, n = 2, len(data)
    while i + 9 < n:
        if data[i] != 0xFF:
            i += 1
            continue
        marker = data[i + 1]
        if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
            h = int.from_bytes(data[i + 5:i + 7], "big")
            w = int.from_bytes(data[i + 7:i + 9], "big")
            return w, h
        if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
            i += 2
            continue
        seg_len = int.from_bytes(data[i + 2:i + 4], "big")
        i += 2 + max(2, seg_len)
    return -1, -1


def _webp_size(data: bytes) -> tuple[int, int]:
    if len(data) < 30 or data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        return -1, -1
    chunk = data[12:16]
    try:
        if chunk == b"VP8 ":
            w = int.from_bytes(data[26:28], "little") & 0x3FFF
            h = int.from_bytes(data[28:30], "little") & 0x3FFF
            return w, h
        if chunk == b"VP8L":
            bits = int.from_bytes(data[21:25], "little")
            w = (bits & 0x3FFF) + 1
            h = ((bits >> 14) & 0x3FFF) + 1
            return w, h
        if chunk == b"VP8X":
            w = int.from_bytes(data[24:27], "little") + 1
            h = int.from_bytes(data[27:30], "little") + 1
            return w, h
    except Exception:  # noqa: BLE001 — رأس غير قياسي = أبعاد مجهولة بصدق
        pass
    return -1, -1


def image_dimensions(path: Path) -> Dict[str, int]:
    """أبعاد الصورة بمحلل رؤوس Python خالص (بلا تبعيات) — -1 عند الجهل الصادق."""
    try:
        with open(path, "rb") as fh:
            data = fh.read(64)
        ext = path.suffix.lower()
        if ext == ".png":
            w, h = _png_size(data)
        elif ext in {".jpg", ".jpeg"}:
            w, h = _jpeg_size(data)
        elif ext == ".webp":
            w, h = _webp_size(data)
        else:
            w, h = -1, -1
        return {"width": w, "height": h}
    except OSError:
        return {"width": -1, "height": -1}


def read_git_commits(ws: Path, limit: int = 15) -> Dict[str, Any]:
    """أحدث إنجازات المشروع عبر `git log` قراءة فقط — تخطٍّ رشيق بلا .git أو بلا git."""
    if not (ws / ".git").exists():
        return {"available": False, "commits": [],
                "message_ar": "المجلد بلا .git — تخطّي سجل الإنجازات (قراءة فقط)"}
    try:
        p = subprocess.run(
            ["git", "-C", str(ws), "log", "-n", str(limit),
             "--pretty=format:%h|%ad|%s", "--date=short"],
            capture_output=True, text=True, timeout=20, check=True,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired, subprocess.CalledProcessError) as exc:
        return {"available": False, "commits": [],
                "message_ar": f"تعذر قراءة git log ({type(exc).__name__}) — تخطٍّ رشيق"}
    commits: List[Dict[str, str]] = []
    for line in (p.stdout or "").splitlines():
        parts = line.split("|", 2)
        if len(parts) == 3:
            commits.append({"hash": parts[0].strip(), "date": parts[1].strip(),
                            "subject": parts[2].strip()})
    return {"available": True, "commits": commits, "message_ar": ""}


def scan_workspace(source: Dict[str, Any], progress: Optional[Callable[[str], None]] = None) -> Dict[str, Any]:
    """المسح الكامل قراءة فقط — يعيد حزمة `digest` بكل العناصر بمراجعها الحقيقية."""
    ws = ensure_workspace(source)
    notes = lambda m: (progress(m) if progress else None)  # noqa: E731 — سجل بسيط

    docs: List[Dict[str, Any]] = []
    images: List[Dict[str, Any]] = []
    pdfs: List[Dict[str, Any]] = []
    warnings: List[str] = []

    notes("جارٍ تجول مجلد المشروع (قراءة فقط)…")
    for dirpath, dirnames, filenames in ws.walk(on_error=None):
        rel_dir = Path(dirpath).relative_to(ws).as_posix()
        dirnames[:] = [d for d in sorted(dirnames) if not _is_ignored_dir(d)]
        depth = len(Path(rel_dir).parts) if rel_dir != "." else 0
        if depth > 6:
            dirnames[:] = []
            continue
        for fname in sorted(filenames):
            f = Path(dirpath) / fname
            rel = f.relative_to(ws).as_posix()
            ext = f.suffix.lower()
            try:
                size = f.stat().st_size
            except OSError:
                continue
            # المستندات النصية المفتاحية
            if ext in TEXT_EXTS and (fname.lower() in KEY_DOC_NAMES
                                     or rel_dir.split("/")[0] == "docs" or ext == ".txt"):
                if len(docs) < MAX_DOCS:
                    head = read_text_head(f)
                    docs.append({"rel_path": rel, "name": fname, "size": size,
                                 **head, "kind": "doc"})
            # الصور والمخططات
            elif ext in IMAGE_EXTS and size <= MAX_BINARY_BYTES:
                if len(images) < MAX_IMAGES:
                    dims = image_dimensions(f)
                    images.append({"rel_path": rel, "name": fname, "size": size, **dims,
                                   "kind": "image"})
            # ملفات PDF
            elif ext == ".pdf" and size <= MAX_BINARY_BYTES:
                if len(pdfs) < MAX_PDFS:
                    pr = pdf_reader.read_pdf(f)
                    pdfs.append({"rel_path": rel, "name": fname, "size": size,
                                 "pages": pr.get("pages_total", 0), "backend": pr.get("backend"),
                                 "headings": pr.get("headings", []),
                                 "text_head": (pr.get("text") or "")[:1200],
                                 "ok": pr.get("ok", False),
                                 "message_ar": pr.get("message_ar", ""), "kind": "pdf"})
                    if not pr.get("ok") and pr.get("message_ar"):
                        warnings.append(f"{fname}: {pr['message_ar']}")

    notes("جارٍ قراءة سجل git (إن وُجد)…")
    git_info = read_git_commits(ws)

    return {
        "source_id": source.get("id"),
        "brand_id": source.get("brand_id"),
        "name_ar": source.get("name_ar"),
        "workspace_path": str(ws),
        "read_only": True,
        "scanned_at": datetime.now().isoformat(),
        "docs": docs,
        "git": git_info,
        "images": images,
        "pdfs": pdfs,
        "warnings": warnings,
        "stats": {
            "docs": len(docs), "images": len(images), "pdfs": len(pdfs),
            "commits": len(git_info.get("commits", [])),
        },
    }


if __name__ == "__main__":
    import json
    import sys

    if len(sys.argv) < 2:
        print("الاستخدام: python -m core.harvester.scanner <workspace_path>")
        raise SystemExit(1)
    demo = scan_workspace({"id": "cli", "brand_id": "engineering",
                           "name_ar": "CLI", "workspace_path": sys.argv[1]})
    print(json.dumps(demo["stats"], ensure_ascii=False))
