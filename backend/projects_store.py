"""backend/projects_store.py — مخزن المخرجات ومساعدة تحميل/حفظ المشاريع.
================================================================================
فصل نظيف (SRP — دستور المادة 8، نفس منهج backend/jobs.py): الدوال المشتركة
لقراءة/حفظ project.json داخل شجرة outputs تُستخدم من `backend/server.py`
وموجّهات backend بلا أي استيراد دائري ولا نسخة ثانية (Rule 28).
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict

from fastapi import HTTPException

ROOT = Path(__file__).resolve().parent.parent.parent
OUTPUTS_DIR = ROOT / "outputs"
OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)


def save_project_payload(pdir: Path, payload: Dict[str, Any]) -> None:
    """يكتب project.json + scenes.json لمجلد مشروع (النسخة الوحيدة من هذا المنطق)."""
    (pdir / "project.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    (pdir / "scenes.json").write_text(
        json.dumps({"scenes": payload.get("scenes", [])}, ensure_ascii=False, indent=2),
        encoding="utf-8")


def load_project_payload(project_id: str) -> Dict[str, Any]:
    """يجد project.json بالمعرّف داخل شجرة outputs (براند/تاريخ/معرّف)."""
    hits = sorted(OUTPUTS_DIR.glob(f"*/*/{project_id}/project.json"))
    if not hits:
        raise HTTPException(status_code=404, detail=f"المشروع غير موجود: {project_id}")
    pdir = hits[0].parent
    project = json.loads(pdir.joinpath("project.json").read_text(encoding="utf-8"))
    project["dir"] = str(pdir)
    project["rel_dir"] = f"{pdir.parent.parent.name}/{pdir.parent.name}/{project_id}"
    return project
