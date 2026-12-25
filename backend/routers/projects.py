"""projects.py — موجّه «مشاريعي والمصادر» — Wave 2 المخرج 2.4 (FastAPI APIRouter).
================================================================================
نقاط CRUD + المسح + استخراج الأفكار + استيراد الأصول + التصوير الحي، كلها
تحت `/api/sources` — مفصولة عن `backend/server.py` (SRP — دستور المادة 8)
وتتشارك معه إدارة المهام/SSE من `backend/jobs.py` بلا استيراد دائري.

قواعد ملزمة:
- قراءة فقط على أي مجلد مشروع خارجي — الاستيراد **ينسخ** ملفاً واحداً إلى
  `outputs/uploads/` (داخل ContentStudio) ولا يلمس المشروع الخارجي إطلاقاً.
- حارس SSRF: كل مسار يُحل حصراً على أصل `live_url` المسجّل (sources.py).
- Rule 27: كل فشل رسالة عربية صادقة — لا لقطات فارغة ولا مسارات مختلقة.
"""
from __future__ import annotations

import shutil
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.jobs import start_job
from core.harvester import sources as src_reg
from core.harvester.pdf_reader import pdf_backend_name, read_pdf

ROOT = Path(__file__).resolve().parent.parent.parent
OUTPUTS_DIR = ROOT / "outputs"
UPLOADS_DIR = OUTPUTS_DIR / "uploads"
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp"}
MAX_IMPORT_BYTES = 25 * 1024 * 1024
MAX_PDF_IMPORT_PAGES = 5

router = APIRouter(prefix="/api/sources", tags=["projects"])


def _err(status: int, message_ar: str) -> HTTPException:
    return HTTPException(status_code=status, detail=message_ar)


# ── نماذج الطلبات ──────────────────────────────────────────────────────────

class SourceIn(BaseModel):
    id: str = Field(default="", description="معرّف slug — مطلوب عند الإنشاء")
    name_ar: str
    brand_id: str
    description_ar: str = ""
    workspace_path: str = ""
    live_url: str = ""
    capture_routes: List[str] = []
    default_aspect: str = "9:16"


class MineRequest(BaseModel):
    use_llm: bool = False
    model: Optional[str] = None


class ImportAssetRequest(BaseModel):
    rel_path: str = Field(..., description="مسار الملف داخل المشروع الخارجي (نسخة إلى مكتبة الأصول)")
    page: Optional[int] = Field(default=None, ge=1, description="صفحة PDF المطلوبة كصورة (اختياري)")


class CaptureRequest(BaseModel):
    mode: str = Field(default="screenshots")  # screenshots | walkthrough
    viewport: str = Field(default="desktop")  # desktop (16:9) | mobile (9:16)
    routes: Optional[List[str]] = None
    steps: Optional[List[Dict[str, Any]]] = None
    record_video: bool = False


# ── CRUD ───────────────────────────────────────────────────────────────────

@router.get("")
def list_sources() -> Dict[str, Any]:
    items = src_reg.load_sources()
    return {"sources": items, "count": len(items),
            "example_file": "config/project_sources.example.json",
            "local_file": "config/project_sources.local.json (gitignored)"}


# ── الاكتشاف الرسومي للمجلدات والسيرفرات المحلية (بلا كتابة يدوية) ──────────

@router.get("/discover/fs")
def discover_fs(path: Optional[str] = None) -> Dict[str, Any]:
    from core.harvester.discovery import browse_directory  # noqa: PLC0415
    return browse_directory(path)


@router.get("/discover/inspect")
def discover_inspect(path: str) -> Dict[str, Any]:
    from core.harvester.discovery import inspect_folder  # noqa: PLC0415
    return inspect_folder(path)


@router.get("/discover/ports")
def discover_ports() -> Dict[str, Any]:
    from core.harvester.discovery import discover_live_servers  # noqa: PLC0415
    return discover_live_servers()


@router.post("")
def create_source(payload: SourceIn) -> Dict[str, Any]:
    try:
        src = src_reg.create_source(payload.model_dump())
    except src_reg.SourceError as exc:
        raise _err(422, str(exc)) from exc
    return {"ok": True, "source": src}


@router.put("/{source_id}")
def update_source(source_id: str, payload: SourceIn) -> Dict[str, Any]:
    try:
        src = src_reg.update_source(source_id, payload.model_dump())
    except src_reg.SourceError as exc:
        raise _err(422, str(exc)) from exc
    return {"ok": True, "source": src}


@router.delete("/{source_id}")
def delete_source(source_id: str) -> Dict[str, Any]:
    try:
        deleted = src_reg.delete_source(source_id)
    except src_reg.SourceError as exc:
        raise _err(404, str(exc)) from exc
    return {"ok": True, "deleted": deleted.get("id")}


# ── المسح + استخراج الأفكار ────────────────────────────────────────────────

@router.post("/{source_id}/scan")
def scan_source(source_id: str) -> Dict[str, Any]:
    try:
        source = src_reg.get_source(source_id)
        from core.harvester.scanner import scan_workspace  # noqa: PLC0415
        return scan_workspace(source)
    except src_reg.SourceError as exc:
        raise _err(404, str(exc)) from exc


@router.post("/{source_id}/mine-stories")
def mine_stories(source_id: str, req: MineRequest) -> Dict[str, Any]:
    try:
        source = src_reg.get_source(source_id)
        from core.harvester.scanner import scan_workspace  # noqa: PLC0415
        from core.harvester.story_miner import mine_stories as mine  # noqa: PLC0415
        digest = scan_workspace(source)
        result = mine(digest, source, use_llm=req.use_llm, model=req.model)
        return {**result, "digest_stats": digest.get("stats", {}),
                "workspace_path": digest.get("workspace_path")}
    except src_reg.SourceError as exc:
        raise _err(404, str(exc)) from exc


# ── استيراد أصل من المشروع الخارجي (نسخة قراءة فقط إلى outputs/uploads) ────

def _safe_external_file(source: Dict[str, Any], rel_path: str) -> Path:
    """يضمن أن المسار داخل مجلد المشروع الخارجي حصراً — لا خروج ولا كتابة هناك."""
    ws = src_reg.ensure_workspace(source)
    rel = str(rel_path or "").strip().lstrip("/")
    if not rel or ".." in Path(rel).parts or str(Path(rel).as_posix()).startswith("/"):
        raise src_reg.SourceError(f"مسار غير آمن: «{rel_path}»")
    f = (ws / rel).resolve()
    if ws.resolve() not in f.parents:
        raise src_reg.SourceError("رفض: المسار يخرج عن مجلد المشروع الخارجي")
    if not f.exists() or not f.is_file():
        raise src_reg.SourceError(f"الملف غير موجود داخل المشروع: «{rel}»")
    if f.stat().st_size > MAX_IMPORT_BYTES:
        raise src_reg.SourceError(f"الملف أكبر من الحد (25MB): «{rel}»")
    return f


@router.post("/{source_id}/import-asset")
def import_asset(source_id: str, req: ImportAssetRequest) -> Dict[str, Any]:
    try:
        source = src_reg.get_source(source_id)
        f = _safe_external_file(source, req.rel_path)
        ext = f.suffix.lower()
        stamp = datetime.now().strftime("%H%M%S")
        safe_name = f"{stamp}_{uuid.uuid4().hex[:6]}_{Path(req.rel_path).name}"
        dst = UPLOADS_DIR / safe_name

        if ext in ALLOWED_IMAGE_EXT:
            shutil.copy2(f, dst)  # نسخة قراءة فقط — الأصل لم يُلمس
            media = "image"
        elif ext == ".pdf":
            if pdf_backend_name() is None:
                raise src_reg.SourceError(
                    "استيراد صفحة PDF يحتاج مكتبة pymupdf أو pypdf — ثبّت إحداهما أو "
                    "استورد صوراً بدلاً منها")
            pr = read_pdf(f)
            if not pr.get("ok"):
                raise src_reg.SourceError(pr.get("message_ar") or "تعذر قراءة الـ PDF")
            import fitz  # noqa: PLC0415 — متاح بعد نجاح read_pdf عبر pymupdf
            doc = fitz.open(str(f))
            page_no = min(max(req.page or 1, 1), doc.page_count) - 1
            pix = doc[page_no].get_pixmap(dpi=144)
            pix.save(str(dst))
            doc.close()
            media = "image"
        else:
            raise src_reg.SourceError(
                f"نوع غير مدعوم للاستيراد «{ext or '؟'}» — المسموح صور PNG/JPG/WEBP أو PDF")

        return {"ok": True, "name": safe_name, "src": f"/api/outputs/uploads/{safe_name}",
                "media": media, "source_ref": req.rel_path, "copied_from_external": True}
    except src_reg.SourceError as exc:
        raise _err(422, str(exc)) from exc


# ── التصوير الحي (لقطات أو جولة) — مهمة خلفية + SSE ────────────────────────

@router.post("/{source_id}/capture")
def capture_source(source_id: str, req: CaptureRequest) -> Dict[str, Any]:
    try:
        source = src_reg.get_source(source_id)
    except src_reg.SourceError as exc:
        raise _err(404, str(exc)) from exc
    if not source.get("live_url"):
        raise _err(422, f"المصدر «{source_id}» بلا live_url — التصوير الحي يحتاج رابطاً حياً")
    if req.mode not in ("screenshots", "walkthrough"):
        raise _err(422, "الوضع المسموح: screenshots | walkthrough")

    def run(job) -> Dict[str, Any]:  # type: ignore[no-untyped-def]
        from core.capture.live_capture import run_capture  # noqa: PLC0415
        job.emit("capture", "بدء التصوير الحي…", 5)
        result = run_capture(source, req.model_dump(),
                             log=lambda m: job.emit("capture", m))
        files = result.get("files") or []
        video = result.get("video") or {}
        job.emit("capture", "اكتمل التصوير — الملفات جاهزة في مكتبة المشاريع", 100)
        return {"mode": result.get("mode"), "dir": result.get("dir"),
                "files": files, "video": video,
                "manifest_steps": (result.get("manifest") or {}).get("steps", []),
                "capture_dir": str(Path(result.get("dir", "")).relative_to(OUTPUTS_DIR))
                if result.get("dir") else ""}

    job = start_job("capture", run)
    return {"job_id": job.id, "status": "running",
            "events_url": f"/api/jobs/{job.id}/events", "job_url": f"/api/jobs/{job.id}"}


@router.post("/{source_id}/import-capture")
def import_capture(source_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    """ينسخ لقطة/فيديو ملتقطاً سابقاً (داخل مخرجات ContentStudio نفسها) إلى
    مكتبة الأصول outputs/uploads — ليظهر فوراً في AssetRail ومشاهد Remotion."""
    try:
        source = src_reg.get_source(source_id)
        rel = str(payload.get("rel") or "").strip().strip("/")
        brand = str(source.get("brand_id") or "general")
        base = (OUTPUTS_DIR / brand / "captures" / str(source.get("id"))).resolve()
        f = (OUTPUTS_DIR / rel).resolve()
        if base not in f.parents and f.parent != base:
            raise src_reg.SourceError("رفض: الملف ليس من جلسات تصوير هذا المصدر")
        if not f.exists() or not f.is_file():
            raise src_reg.SourceError(f"ملف اللقطة غير موجود: «{rel}»")
        if f.suffix.lower() not in ALLOWED_IMAGE_EXT | {".mp4", ".webm"}:
            raise src_reg.SourceError(f"نوع غير مدعوم: «{f.suffix}»")
        if f.stat().st_size > MAX_IMPORT_BYTES:
            raise src_reg.SourceError("الملف أكبر من الحد (25MB)")
        stamp = datetime.now().strftime("%H%M%S")
        safe_name = f"{stamp}_{uuid.uuid4().hex[:6]}_{f.name}"
        shutil.copy2(f, UPLOADS_DIR / safe_name)
        media = "video" if f.suffix.lower() in {".mp4", ".webm"} else "image"
        return {"ok": True, "name": safe_name, "src": f"/api/outputs/uploads/{safe_name}",
                "media": media, "source_ref": rel}
    except src_reg.SourceError as exc:
        raise _err(422, str(exc)) from exc


@router.get("/{source_id}/captures")
def list_captures(source_id: str) -> Dict[str, Any]:
    try:
        source = src_reg.get_source(source_id)
    except src_reg.SourceError as exc:
        raise _err(404, str(exc)) from exc
    brand = str(source.get("brand_id") or "general")
    base = OUTPUTS_DIR / brand / "captures" / str(source.get("id"))
    sessions: List[Dict[str, Any]] = []
    if base.exists():
        for session in sorted([d for d in base.iterdir() if d.is_dir()], reverse=True):
            items: List[Dict[str, Any]] = []
            for f in sorted(session.rglob("*")):
                if not f.is_file():
                    continue
                rel = f.relative_to(OUTPUTS_DIR).as_posix()
                kind = "manifest" if f.name.endswith("manifest.json") else \
                    ("video" if f.suffix.lower() in {".mp4", ".webm"} else
                     "image" if f.suffix.lower() in ALLOWED_IMAGE_EXT else "other")
                if kind == "other":
                    continue
                items.append({"file": f.name, "kind": kind, "rel": rel,
                              "url": f"/api/outputs/{rel}",
                              "size": f.stat().st_size,
                              "mtime": datetime.fromtimestamp(f.stat().st_mtime).isoformat()})
            if items:
                sessions.append({"session": session.name, "items": items})
    return {"source_id": source_id, "base": f"{brand}/captures/{source.get('id')}",
            "sessions": sessions}
