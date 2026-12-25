"""discovery.py — متصفح المجلدات الرسومي واكتشاف المشاريع والسيرفرات المحلية (قراءة فقط).
======================================================================================
يسمح للمستخدم باختيار أي مشروع ورابط حي ومسارات تصوير **بالنقرات والأزرار فقط**
بدون كتابة أي مسار أو slug يدوياً (مع التزام صارم بـ Read-Only وZero Fake Data).
"""
from __future__ import annotations

import json
import re
import socket
from pathlib import Path
from typing import Any, Dict, List, Optional

ROOT = Path(__file__).resolve().parent.parent.parent
DEFAULT_PROJECTS_ROOT = ROOT.parent

COMMON_DEV_PORTS = [3000, 3001, 3002, 4000, 5000, 5173, 5174, 8000, 8080, 8888]
SKIP_SCAN_DIRS = {".git", "node_modules", ".next", ".venv", ".venv-gpu", "__pycache__", "dist", "build"}


def slugify(name: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9_-]+", "_", name.strip().lower()).strip("_-")
    if not s or not re.match(r"^[a-z0-9]", s):
        s = f"proj_{s}" if s else "project"
    return s[:48]


def _quick_project_hints(d: Path) -> Dict[str, Any]:
    """فحص سطحي سريع لتمييز مجلدات المشاريع الحقيقية في متصفح المجلدات."""
    has_git = (d / ".git").exists()
    has_pkg = (d / "package.json").is_file()
    has_py = any((d / f).is_file() for f in ("pyproject.toml", "requirements.txt", "main.py", "app.py"))
    has_readme = any((d / f).is_file() for f in ("README.md", "readme.md"))
    is_project = has_git or has_pkg or has_py or has_readme
    tags: List[str] = []
    if has_pkg:
        tags.append("JS/TS")
    if has_py:
        tags.append("Python")
    if has_git:
        tags.append("Git")
    if has_readme:
        tags.append("Docs")
    return {"is_project": is_project, "tags": tags}


def browse_directory(path_str: Optional[str] = None) -> Dict[str, Any]:
    """يعرض المجلدات الفرعية داخل المسار المطلوب (قراءة فقط) لاختيار المشروع بالماوس."""
    target = Path(path_str).expanduser() if path_str else DEFAULT_PROJECTS_ROOT
    if not target.exists() or not target.is_dir():
        target = DEFAULT_PROJECTS_ROOT if DEFAULT_PROJECTS_ROOT.is_dir() else Path.home()
    target = target.resolve()

    entries: List[Dict[str, Any]] = []
    try:
        for child in sorted(target.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower())):
            if not child.is_dir() or child.name.startswith("."):
                continue
            hints = _quick_project_hints(child)
            entries.append({
                "name": child.name,
                "path": str(child),
                "is_project": hints["is_project"],
                "tags": hints["tags"],
                "is_self": child.resolve() == ROOT.resolve(),
            })
    except PermissionError:
        entries = []

    # ترتيب المشاريع المكتشفة أولاً
    entries.sort(key=lambda e: (not e["is_project"], e["name"].lower()))

    shortcuts: List[Dict[str, str]] = [
        {"label": "مجلد المشاريع", "path": str(DEFAULT_PROJECTS_ROOT)},
        {"label": "ContentStudio", "path": str(ROOT)},
        {"label": "المجلد الرئيسي (Home)", "path": str(Path.home())},
    ]
    parent = str(target.parent) if target.parent != target else None
    return {
        "current_path": str(target),
        "parent_path": parent,
        "shortcuts": shortcuts,
        "entries": entries[:120],
    }


def _discover_next_routes(ws: Path) -> List[str]:
    """يكتشف مسارات Next.js App Router / Pages Router تلقائياً من مجلد المشروع."""
    routes: List[str] = ["/"]
    app_dirs = [ws / "src" / "app", ws / "app", ws / "studio-ui" / "src" / "app"]
    for app_dir in app_dirs:
        if not app_dir.is_dir():
            continue
        for page_file in sorted(app_dir.rglob("page.tsx"))[:40]:
            rel = page_file.parent.relative_to(app_dir)
            parts = [p for p in rel.parts if not (p.startswith("(") and p.endswith(")"))]
            if any(p.startswith("[") or p.startswith("_") or p == "api" for p in parts):
                continue
            route = "/" + "/".join(parts) if parts else "/"
            if route not in routes:
                routes.append(route)
    return routes[:20]


def inspect_folder(path_str: str) -> Dict[str, Any]:
    """يقرأ معلومات مجلد مختار لتعبئة النموذج تلقائياً (slug + اسم + براند + مسارات)."""
    ws = Path(path_str).expanduser().resolve()
    if not ws.is_dir():
        return {"ok": False, "error": "المجلد غير موجود"}

    name = ws.name
    desc = ""
    pkg = ws / "package.json"
    if pkg.is_file():
        try:
            data = json.loads(pkg.read_text(encoding="utf-8", errors="replace"))
            desc = str(data.get("description") or "").strip()[:140]
        except Exception:
            pass

    lower = f"{name} {desc}".lower()
    if any(k in lower for k in ("invist", "egx", "stock", "trade", "finance", "market", "glm")):
        brand_id = "invist_egx"
        aspect = "9:16"
    elif any(k in lower for k in ("eng", "cad", "mech", "civil", "elec", "robot", "solar", "cnc")):
        brand_id = "engineering"
        aspect = "16:9"
    else:
        brand_id = "education"
        aspect = "16:9"

    routes = _discover_next_routes(ws)
    return {
        "ok": True,
        "workspace_path": str(ws),
        "suggested_id": slugify(name),
        "suggested_name_ar": name,
        "suggested_description_ar": desc,
        "suggested_brand_id": brand_id,
        "suggested_aspect": aspect,
        "suggested_routes": routes,
    }


def discover_live_servers() -> Dict[str, Any]:
    """يفحص المنافذ المحلية الشائعة بسرعة (150ms) لإظهار السيرفرات الشغالة كأزرار جاهزة."""
    live: List[Dict[str, Any]] = []
    for port in COMMON_DEV_PORTS:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(0.15)
        try:
            if sock.connect_ex(("127.0.0.1", port)) == 0:
                label = f"سيرفر محلي :{port}"
                if port == 4000:
                    label = "ContentStudio UI (:4000)"
                elif port == 3000:
                    label = "تطبيق محلي (:3000)"
                live.append({"url": f"http://localhost:{port}", "port": port, "label": label, "active": True})
        finally:
            sock.close()
    presets = [
        {"url": "https://invist.m2y.net", "label": "منصة دليل الاستثمار (invist.m2y.net)", "active": False},
    ]
    return {"live_local": live, "presets": presets}
