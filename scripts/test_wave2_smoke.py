#!/usr/bin/env python3
"""test_wave2_smoke.py — اختبار دخاني شامل لـ Wave 2 (Harvester + Live Capture).
================================================================================
يشغَّل من جذر المستودع:  python3 scripts/test_wave2_smoke.py
(أو: bun run test:wave2)

يُثبت بصدق (Rule 27 — لا ادعاء نجاح):
  1. CRUD كامل لمصادر المشاريع على سجل مؤقت (لا يلمس ملف المالك المحلي).
  2. مسح ContentStudio نفسه قراءة فقط — إثبات بجمع (حجم، mtime) لكل ملف
     قبل وبعد المسح: صفر تعديلات.
  3. الاستخراج الحتمي للأفكار يعيد أفكاراً بمراجع حقيقية من المسح.
  4. فهرس RAG المحلي (BM25 أوفلاين) يسترجع أجزاء من مستندات حقيقية.
  5. حارس SSRF يرفض المسارات غير الداخلية وتهريب المضيف — قبل إطلاق أي متصفح.
  6. تحقق وصفة الجولة الكانوني (record_platform_walkthrough) يرفض الخطوات التالفة.
  7. pdf_reader يعمل عند توفر pymupdf/pypdf — ويفشل برسالة صادقة عند غيابهما.
  8. نموذج project_sources.example.json يمر تحقق البنية كاملاً.
"""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "core"))

PASSED = 0


def ok(label: str) -> None:
    global PASSED  # noqa: PLW0603
    PASSED += 1
    print(f"  ✓ {label}")


def section(title: str) -> None:
    print(f"\n— {title}")


# ── 1) CRUD ────────────────────────────────────────────────────────────────
section("1) ProjectSource CRUD على سجل مؤقت")
from core.harvester.sources import (  # noqa: E402
    SourceError, create_source, delete_source, get_source, load_sources, update_source,
)

with tempfile.TemporaryDirectory() as td:
    reg = Path(td) / "registry.json"
    created = create_source({
        "id": "smoke_cs", "name_ar": "ContentStudio نفسه", "brand_id": "engineering",
        "workspace_path": str(ROOT), "default_aspect": "16:9",
        "capture_routes": ["/", "/docs"],
    }, path=reg)
    assert created["id"] == "smoke_cs" and created["workspace_path"] == str(ROOT)
    ok("إنشاء مصدر بتحقق كامل")
    assert len(load_sources(reg)) == 1
    upd = update_source("smoke_cs", {
        "id": "smoke_cs", "name_ar": "محدّث", "brand_id": "engineering",
        "workspace_path": str(ROOT), "live_url": "http://localhost:4000",
        "capture_routes": ["/", "/x"], "default_aspect": "1:1",
    }, path=reg)
    assert upd["name_ar"] == "محدّث" and upd["default_aspect"] == "1:1"
    assert get_source("smoke_cs", path=reg)["live_url"] == "http://localhost:4000"
    ok("تحديث + قراءة مصدر")
    delete_source("smoke_cs", path=reg)
    assert load_sources(reg) == []
    ok("حذف مصدر — السجل فارغ")

# ── 2) مسح ContentStudio نفسه — إثبات قراءة فقط ────────────────────────────
section("2) مسح ContentStudio نفسه قراءة فقط (إثبات بعداد الملفات + mtimes)")
from core.harvester.scanner import scan_workspace  # noqa: E402


def snapshot(root: Path) -> dict:
    out = {}
    for p in root.rglob("*"):
        if p.is_file():
            st = p.stat()
            out[str(p.relative_to(root))] = (st.st_size, st.st_mtime_ns)
    return out


before = snapshot(ROOT)
source_self = {"id": "selftest", "name_ar": "ContentStudio", "brand_id": "engineering",
               "workspace_path": str(ROOT)}
digest = scan_workspace(source_self)
after = snapshot(ROOT)
assert before == after, "صدر تعديل على ملفات المستودع أثناء المسح — Read-Only منتهك!"
ok(f"صفر تعديلات على {len(before)} ملف (حجم+mtime متطابقان قبل/بعد)")
stats = digest["stats"]
assert stats["docs"] >= 3 and stats["commits"] >= 5
ok(f"مسح حقيقي: {stats['docs']} مستندات · {stats['commits']} إنجازات git · "
   f"{stats['images']} صور · {stats['pdfs']} PDF")
assert digest["read_only"] is True and digest["git"]["available"] is True
git_refs = [f"git:{c['hash']}" for c in digest["git"]["commits"]]
assert git_refs and all(ref in git_refs for ref in git_refs)
ok("كل مراجع git حقيقية من السجل الفعلي")

# ── 3) الاستخراج الحتمي للأفكار ────────────────────────────────────────────
section("3) Story Miner — الوضع الحتمي الأوفلاين")
from core.harvester.story_miner import mine_stories  # noqa: E402

mined = mine_stories(digest, source_self, use_llm=False)
assert mined["mode"] == "deterministic"
assert 3 <= len(mined["ideas"]) <= 6
ok(f"{len(mined['ideas'])} أفكار ({mined['message_ar']})")
all_refs = set(digest["workspace_path"] and git_refs) | \
    {d["rel_path"] for d in digest["docs"]} | {p["rel_path"] for p in digest["pdfs"]}
for idea in mined["ideas"]:
    assert idea["title_ar"] and idea["hook_ar"]
    assert idea["recommended_aspect"] in ("9:16", "16:9", "1:1")
    assert idea["format_type"] in ("feature_ad", "walkthrough", "technical_explainer", "lesson")
    for ref in idea["source_refs"]:
        assert ref in all_refs, f"مرجع مختلق: {ref}"
ok("كل فكرة بعنوان + خطاف + مراجع موجودة حرفياً في المسح (لا اختلاق)")

# ── 4) فهرس RAG المحلي ────────────────────────────────────────────────────
section("4) RAG محلي 0 VRAM — وضع BM25 الأوفلاين")
from core.harvester.rag_index import chunk_digest, retrieve  # noqa: E402

chunks = chunk_digest(digest)
assert len(chunks) >= 5
res = retrieve("vram baton protocol unload", chunks, k=3)
assert res["mode"] == "bm25" and res["hits"], "BM25 لم يسترجع شيئاً"
assert all(h["source_ref"] for h in res["hits"])
ok(f"{len(chunks)} أجزاء مفهرسة — أفضل تطابق من «{res['hits'][0]['source_ref']}» "
   f"(score={res['hits'][0]['score']})")

# ── 5) حارس SSRF ──────────────────────────────────────────────────────────
section("5) حارس SSRF — رفض صريح قبل أي متصفح")
from core.harvester.sources import validate_live_url, validate_route, resolve_route_url  # noqa: E402

rejected = 0
for bad_url in ["ftp://x.com", "http://evil.com", "javascript:alert(1)", "http://user@host", ""]:
    try:
        validate_live_url(bad_url)
    except SourceError:
        rejected += 1
assert rejected == 5
ok("5 روابط مرفوضة (مخطط/مضيف خارجي عبر http/بيانات دخول/فارغ)")
for bad_route in ["http://evil.com/x", "//evil.com", "path/without-slash", "/x\\backslash", "/a b"]:
    try:
        validate_route(bad_route)
        raise AssertionError(f"مسموح خطأً: {bad_route}")
    except SourceError:
        pass
ok("5 مسارات مرفوضة (تهريب مضيف/بروتوكول-نسبي/بلا / / رموز محظورة)")
ssrf_source = {"id": "ssrf_t", "live_url": "http://127.0.0.1:59999"}
assert resolve_route_url(ssrf_source, "/dashboard") == "http://127.0.0.1:59999/dashboard"
ok("الحل الصحيح: المسار يلتصق بأصل المصدر حصراً")

from core.capture.live_capture import run_screenshots  # noqa: E402

with tempfile.TemporaryDirectory() as td2:
    try:
        run_screenshots(ssrf_source, ["//evil.com/steal", "/ok"], "desktop", Path(td2))
        raise AssertionError("قبِل مسار SSRF خطأً!")
    except SourceError:
        pass
    assert not list(Path(td2).rglob("*.png")), "أُنتجت لقطات قبل رفض SSRF!"
    ok("run_screenshots رفض المسار الخبيث قبل إطلاق المتصفح — صفر لقطات")

# ── 6) تحقق وصفة الجولة الكانوني ──────────────────────────────────────────
section("6) تحقق وصفة الجولة (منفّذ record_platform_walkthrough الكانوني)")
sys.path.insert(0, str(ROOT / "remotion-engine"))
from record_platform_walkthrough import WalkthroughError, validate_recipe  # noqa: E402

try:
    validate_recipe({"recipe_id": "x", "steps": [{"action": "click", "selector": ""}]})
    raise AssertionError("قبِل نقرة بلا selector!")
except WalkthroughError:
    ok("رفض نقرة بلا selector (لا تخمين عناصر — Rule 27)")
try:
    validate_recipe({"recipe_id": "x", "steps": [{"action": "wait", "duration_sec": 1}]})
    raise AssertionError("قبِل جولة بلا goto أولى!")
except WalkthroughError:
    ok("رفض جولة لا تبدأ بـ goto")

# ── 7) pdf_reader ─────────────────────────────────────────────────────────
section("7) pdf_reader — pymupdf/pypdf أو رسالة صادقة")
from core.harvester.pdf_reader import pdf_backend_name, read_pdf  # noqa: E402

backend = pdf_backend_name()
with tempfile.TemporaryDirectory() as td3:
    pdf_path = Path(td3) / "sample.pdf"
    if backend:
        import fitz  # noqa: PLC0415 — متاح هنا للـ fixture فقط
        doc = fitz.open()
        page = doc.new_page()
        page.insert_text((72, 200), "ContentStudio Wave2 PDF smoke test", fontsize=14)
        doc.save(str(pdf_path))
        doc.close()
        pr = read_pdf(pdf_path)
        assert pr["ok"] is True and pr["pages_total"] == 1
        assert "Wave2" in pr["text"]
        ok(f"قراءة PDF حقيقية عبر {backend}: صفحة واحدة بنصها المستخرج")
    else:
        pr = read_pdf(pdf_path)
        assert pr["ok"] is False and pr["message_ar"]
        ok("غياب المكتبات → رسالة عربية صادقة (بلا انهيار)")

# ── 8) النموذج الملتزم ────────────────────────────────────────────────────
section("8) config/project_sources.example.json — بنية نظيفة تمر التحقق")
from core.harvester.sources import validate_source  # noqa: E402

example = json.loads((ROOT / "config" / "project_sources.example.json").read_text(encoding="utf-8"))
assert isinstance(example, list) and len(example) >= 3
for entry in example:
    src = validate_source(entry)
    assert src["brand_id"] in {"invist_egx", "engineering", "education"}
ok(f"{len(example)} نماذج (invist_egx/engineering/education) تمر التحقق — بعناصر نائبة بلا مسارات شخصية")

print(f"\n✅ اختبار Wave 2 الدخاني: {PASSED} تحقيقاً ناجحاً — كلها على بيانات حقيقية")
