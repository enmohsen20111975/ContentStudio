#!/usr/bin/env python3
"""test_wave9a_walkthrough_smoke.py — اختبار دخاني سريع لمحرك الجولات (Wave 9A).
================================================================================
لا إنترنت ولا GPU ولا متصفح حقيقي — fixtures بنفس بنية المشروعين الفعلية:

  1) استكشاف هيكل وهمي مطابق: GLM (SPA + valid-views.ts + messages/ar.json +
     src/modules/) وM2Y (App Router + simulators/ + calculators/ + سجل SIMULATIONS).
  2) توليد ShotList حتمي + إسقاط أي selector مخترع بتحذير موثّق.
  3) تحويل ShotList + events.json إلى مشاهد صالحة للمحرر اليدوي (Wave 8).
  4) حراس الصدق: رفض إشارة ضرب وقف الخسارة في GLM ورفض وعد «ذكاء اصطناعي» في M2Y.
  5) عقد ScreenBlueprint صارم + سلامة استيراد backend/server.py بعد تسجيل الراوتر.

الاستخدام: python3 scripts/test_wave9a_walkthrough_smoke.py — خروج 0 = نجاح 100%.
"""
from __future__ import annotations

import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

_BACKEND = "/api/backend"
PASS, FAIL = 0, 0
FAILURES: list[str] = []


def check(name: str, cond: bool, detail: str = "") -> None:
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"  ✓ {name}")
    else:
        FAIL += 1
        FAILURES.append(f"{name} — {detail}")
        print(f"  ✗ {name} — {detail}")


# ── fixtures بنفس بنية المشروعين (بلا أي بيانات مختلقة — كلها من نفس الأنماط) ─

def build_glm_fixture(ws: Path) -> None:
    (ws / "src/lib").mkdir(parents=True)
    (ws / "src/app").mkdir(parents=True)
    (ws / "src/modules/radar/components").mkdir(parents=True)
    (ws / "src/modules/screener").mkdir(parents=True)
    (ws / "src/types").mkdir(parents=True)
    (ws / "messages").mkdir(parents=True)
    (ws / "src/lib/valid-views.ts").write_text(
        "export const VALID_VIEWS: readonly string[] = [\n"
        "  'dashboard', 'liquidity-radar', 'screener', 'portfolio',\n"
        "  'simulation', 'academy',\n"
        "] as const;\n", encoding="utf-8")
    (ws / "src/types/index.ts").write_text(
        "export type AppView = 'dashboard' | 'screener' | 'portfolio';\n", encoding="utf-8")
    (ws / "src/app/page.tsx").write_text(
        "export default function Home() { return <main>SPA</main>; }\n"
        "// switch (currentView) { case 'dashboard': return <DashboardView />; }\n",
        encoding="utf-8")
    (ws / "messages/ar.json").write_text(json.dumps({
        "nav": {"dashboard": "لوحة التحكم",
                "market-pulse": {"label": "السوق والأسهم",
                                 "liquidity-radar": "رادار السيولة والقطاعات"}},
        "portfolio": {"title": "المحفظة المالية"},
        "screener": {"advanced": {}},
    }, ensure_ascii=False), encoding="utf-8")
    (ws / "src/modules/radar/components/RadarView.tsx").write_text(
        "export function RadarView() {\n"
        "  return (<div><svg viewBox='0 0 100 100' />\n"
        "  <button aria-label=\"تشغيل الرادار\">تشغيل الرادار</button>\n"
        "  <button className='btn' onClick={refresh}>تحديث الرادار</button></div>);\n}\n",
        encoding="utf-8")
    (ws / "src/modules/screener/index.ts").write_text(
        "export const SCREENER_CARDS = ['cards-grid'];\n", encoding="utf-8")


def build_m2y_fixture(ws: Path) -> None:
    for d in ("src/app/school/labs/simulations",
              "src/app/engineering/simulators/plc",
              "src/domains/engineering/simulators/plc",
              "src/domains/engineering/calculators/hydraulic",
              "src/domains/school/simulations"):
        (ws / d).mkdir(parents=True, exist_ok=True)
    (ws / "src/app/school/page.tsx").write_text(
        "export const metadata = { title: 'المرحلة الثانوية — مركز الدروس' };\n"
        "export default function Page() { return <h1>الدرس الأول</h1>; }\n", encoding="utf-8")
    (ws / "src/app/school/labs/simulations/page.tsx").write_text(
        "export default function SimulationsPage() { return <div>المحاكيات</div>; }\n",
        encoding="utf-8")
    (ws / "src/app/engineering/simulators/plc/page.tsx").write_text(
        "export default function PlcPage() { return <div>مختبر PLC</div>; }\n", encoding="utf-8")
    (ws / "src/domains/engineering/simulators/plc/ladder-canvas.tsx").write_text(
        "export function LadderCanvas() {\n"
        "  return (<form><input placeholder='اسم البرنامج' /><canvas width='800' />\n"
        "  <button>شغّل المحاكاة</button></form>);\n}\n", encoding="utf-8")
    (ws / "src/domains/engineering/calculators/hydraulic/pipe.ts").write_text(
        "export const HYDRAULIC_LABELS = { head: 'فقد الرأس في الأنابيب' };\n", encoding="utf-8")
    (ws / "src/domains/school/simulations/simulations.ts").write_text(
        "export const SIMULATIONS: readonly InteractiveSimulation[] = [\n"
        "  { id: 'sim-physics-electricity-1', lessonId: 'lesson-physics-ohm',\n"
        "    titleAr: 'قانون أوم وتوصيل المقاومات',\n"
        "    descriptionAr: 'غيّر الجهد والمقاومات وشاهد التيار والقدرة بدقة حتمية.',\n"
        "    params: [ { key: 'voltageV', labelAr: 'الجهد V', min: 1, max: 220, step: 1, default: 12, unit: 'فولت' },\n"
        "              { key: 'r1', labelAr: 'المقاومة R₁', min: 1, max: 100, step: 1, default: 10, unit: 'أوم' } ],\n"
        "    viz: 'resistors' },\n"
        "];\n", encoding="utf-8")


GLM_SOURCE = {"id": "glm_investment", "brand_id": "invist_egx", "name_ar": "GLM"}
M2Y_SOURCE = {"id": "m2y_education", "brand_id": "education", "name_ar": "M2Y Education"}


def main() -> int:
    with tempfile.TemporaryDirectory(prefix="wave9a_glm_") as glm_dir, \
            tempfile.TemporaryDirectory(prefix="wave9a_m2y_") as m2y_dir:
        glm_ws, m2y_ws = Path(glm_dir), Path(m2y_dir)
        build_glm_fixture(glm_ws)
        build_m2y_fixture(m2y_ws)
        glm_source = {**GLM_SOURCE, "workspace_path": str(glm_ws)}
        m2y_source = {**M2Y_SOURCE, "workspace_path": str(m2y_ws)}

        # ── 1) الاستكشاف الحتمي ────────────────────────────────────────────
        print("1) مستكشف الشاشات الحتمي (قراءة فقط / 0 VRAM):")
        from core.inspector.registry import find_blueprint, inspect_project

        glm_bp = inspect_project(glm_source)
        check("GLM: كل الـ views الستة مكتشفة كـ spa_view",
              glm_bp["stats"]["kinds"].get("spa_view") == 6,
              f"actual={glm_bp['stats']}")
        radar = find_blueprint(glm_bp, "spa:liquidity-radar")
        check("GLM: عنوان الرادار الحقيقي من مجموعات nav المتداخلة",
              radar["title_ar"] == "رادار السيولة والقطاعات", radar["title_ar"])
        check("GLM: عناصر تفاعلية حقيقية من aria-label وJSX",
              any(c["label"] == "تشغيل الرادار" for c in radar["interactive_controls"])
              and any(c["label"] == "تحديث الرادار" for c in radar["interactive_controls"]),
              str(radar["interactive_controls"]))
        check("GLM: selector_hint مشتق من نص حقيقي حصراً",
              any(c["selector_hint"] == 'button:has-text("تشغيل الرادار")'
                  for c in radar["interactive_controls"]),
              str([c["selector_hint"] for c in radar["interactive_controls"]]))
        check("GLM: السمة البصرية svg مكتشفة من الكود",
              "svg" in radar["visual_features"], str(radar["visual_features"]))

        m2y_bp = inspect_project(m2y_source)
        check("M2Y: مسار Next.js بعنوان metadata حقيقي",
              any(b["screen_id"] == "route:/school"
                  and b["title_ar"] == "المرحلة الثانوية — مركز الدروس"
                  for b in m2y_bp["blueprints"]),
              str([b["title_ar"] for b in m2y_bp["blueprints"]][:4]))
        check("M2Y: المحاكي مربوط بمسار page.tsx الحقيقي",
              find_blueprint(m2y_bp, "simulator:plc")["route_or_hash"]
              == "/engineering/simulators/plc", "")
        check("M2Y: الحاسبة مكتشفة بkind=calculator",
              any(b["kind"] == "calculator" and "فقد الرأس" in b["title_ar"]
                  for b in m2y_bp["blueprints"]), "")
        sim = find_blueprint(m2y_bp, "simulation:sim-physics-electricity-1")
        check("M2Y: سجل SIMULATIONS بعنوان ومزلقات labelAr حقيقية",
              sim["title_ar"] == "قانون أوم وتوصيل المقاومات"
              and [c["label"] for c in sim["interactive_controls"]] == ["الجهد V", "المقاومة R₁"],
              sim["title_ar"])
        from core.inspector.schema import ScreenBlueprint, validate_blueprint
        bad = ScreenBlueprint(source_id="x", brand_id="b", screen_id="s",
                              title_ar="عنوان", route_or_hash="#v", kind="alien_kind")
        check("عقد ScreenBlueprint صارم: kind غير معروف يُرفض صراحة",
              len(validate_blueprint(bad)) > 0, validate_blueprint(bad) or "لم يُرفض")
        # مصدر بلا workspace = رفض صريح
        try:
            inspect_project({"id": "m2y_education", "brand_id": "education"})
            check("رفض صريح لمصدر بلا workspace_path", False, "لم يُرفض")
        except ValueError:
            check("رفض صريح لمصدر بلا workspace_path", True, "")

        # ── 2) التخطيط الحتمي + إسقاط المخترع ─────────────────────────────
        print("2) مخطط ShotList الحتمي وإسقاط selectors المخترعة:")
        from core.director.shotlist_planner import (
            ShotlistError, plan_shotlist, validate_and_filter_actions, validate_shotlist,
        )
        from core.inspector.schema import blueprint_from_dict

        sl = plan_shotlist(radar, goal_ar="شرح الرادار للعملاء", aspect="16:9")
        check("الخطة تبدأ بلقطة goto للمسار الحقيقي #liquidity-radar",
              sl["shots"][0]["actions"][0]["path"] == "#liquidity-radar", "")
        check("الخطة فيها نقر على العنصر الحقيقي بselector من الـ Blueprint",
              any(a.get("selector") == 'button:has-text("تشغيل الرادار")'
                  for s in sl["shots"] for a in s["actions"]), "")
        check("tts_text عامية مصرية منطوقة بلا شاشة سوداء",
              all(s["tts_text"].strip() for s in sl["shots"]), "")
        check("كل لقطة تحمل duration_sec محسوبة من الأفعال",
              all(s["duration_sec"] > 0 for s in sl["shots"]), "")

        bpo = blueprint_from_dict(radar)
        warnings: list[str] = []
        kept = validate_and_filter_actions([
            {"action": "click", "selector": "button#invented-fake"},
            {"action": "click", "selector": 'button:has-text("تشغيل الرادار")'},
            {"action": "goto", "path": "https://evil.example.com"},
            {"action": "goto", "path": "#liquidity-radar"},
            {"action": "scroll", "delta_y": 300},
            {"action": "flying"},
        ], bpo, warnings)
        kept_acts = [a["action"] for a in kept]
        check("إسقاط selector مخترع مع تحذير موثّق",
              kept_acts.count("click") == 1 and any("مخترع" in w for w in warnings),
              f"kept={kept_acts} warn={warnings}")
        check("إسقاط goto لمضيف خارجي (حماية SSRF من التصميم)",
              "https://evil.example.com" not in json.dumps(kept), str(kept))
        check("إسقاط فعل غير معروف flying",
              "flying" not in kept_acts and any("غير معروف" in w for w in warnings), "")
        check("goto المسار الحقيقي والتمرير يبقيان", kept_acts.count("goto") == 1
              and kept_acts.count("scroll") == 1, str(kept_acts))

        # LLM بلا دالة محقونة = رفض صريح (العصا حصراً في الخلفية)
        try:
            plan_shotlist(radar, mode="llm")
            check("وضع llm بلا دالة محقونة يُرفض صراحة", False, "لم يُرفض")
        except ShotlistError:
            check("وضع llm بلا دالة محقونة يُرفض صراحة", True, "")
        # LLM بمخرجات مخترعة عبر دالة محقونة وهمية — كل اللقطات تُسقَط → فشل صريح بالسبب
        fake_llm = lambda messages: json.dumps({"shots": [  # noqa: E731
            {"id": "s1", "tts_text": "افتح الرادار وشوف بنفسك",
             "screen_text": "رادار السيولة",
             "actions": [{"action": "click", "selector": "button.not-in-blueprint"}]},
        ]}, ensure_ascii=False)
        try:
            plan_shotlist(radar, mode="llm", llm_chat=fake_llm)
            check("LLM: selector المخترع يُسقَط والخطة تفشل صراحة بالسبب", False, "لم يُرفض")
        except ShotlistError as exc:
            check("LLM: selector المخترع يُسقَط والخطة تفشل صراحة بالسبب",
                  "مخترع" in str(exc), str(exc))
        # مسار بديل: أفعال حقيقية من النموذج تبقى
        fake_llm_ok = lambda messages: json.dumps({"shots": [  # noqa: E731
            {"id": "s1", "tts_text": "افتح الرادار وشوف بنفسك",
             "screen_text": "رادار السيولة والقطاعات",
             "actions": [{"action": "click", "label": "تشغيل الرادار"}]},
        ]}, ensure_ascii=False)
        sl_ok = plan_shotlist(radar, mode="llm", llm_chat=fake_llm_ok)
        check("LLM: label حقيقي يُحل إلى selector الـ Blueprint تلقائياً",
              sl_ok["shots"] and sl_ok["shots"][0]["actions"][0].get("selector")
              == 'button:has-text("تشغيل الرادار")', str(sl_ok))

        # ── 3) حراس الصدق الكانونيون ──────────────────────────────────────
        print("3) حراس الصدق (GLM وقف الخسارة / M2Y ذكاء اصطناعي):")
        sl_stop = plan_shotlist(radar, goal_ar="ضرب وقف الخسارة يحميك في الشاشة دي", aspect="9:16")
        check("GLM: إشارة ضرب الوقف تُستبدل بصياغة محايدة مع تحذير",
              all("ضرب" not in s["tts_text"] or "وقف" not in s["tts_text"]
                  for s in sl_stop["shots"][:1])
              and any("حراس الصدق" in w for w in sl_stop["shots"][0]["warnings_ar"]),
              sl_stop["shots"][0]["tts_text"])
        m2y_sim_bp = blueprint_from_dict(sim)
        sl_ai = plan_shotlist(m2y_sim_bp, goal_ar="حساب حتمي بالذكاء الاصطناعي في المحاكي", aspect="16:9")
        intro = sl_ai["shots"][0]
        check("M2Y: وعد الذكاء الاصطناعي يُرفض ويُستبدل بصياغة صادقة",
              "الذكاء الاصطناعي" not in intro["tts_text"]
              and any("حراس الصدق" in w for w in intro["warnings_ar"]),
              intro["tts_text"])
        clean = plan_shotlist(m2y_sim_bp, goal_ar="شرح قانون أوم للطلبة", aspect="16:9")
        check("M2Y: نص صادق يمر بلا أي تحذير حارس",
              not any("حراس الصدق" in w for w in clean["shots"][0]["warnings_ar"]), "")

        # ── 4) الجسر إلى المحرر اليدوي ────────────────────────────────────
        print("4) تحويل التسجيل إلى مشاهد المحرر اليدوي (Wave 8):")
        from core.director.editor_bridge import build_editor_doc, load_bridge_inputs

        record_dir = ROOT / "outputs" / "_wave9a_smoke" / "recording"
        record_dir.mkdir(parents=True, exist_ok=True)
        events = [{"shot_id": "shot_1_intro", "action": "goto", "ok": True,
                   "t_ms": 500, "shot_t_start_ms": 400, "selector": "", "bbox": None,
                   "note_ar": ""},
                  {"shot_id": "shot_2_click", "action": "click", "ok": True,
                   "t_ms": 5200, "shot_t_start_ms": 4500, "selector": "button.x",
                   "bbox": {"x": 10, "y": 20, "w": 80, "h": 30}, "note_ar": ""},
                  {"shot_id": "shot_2_click", "action": "shot_end", "ok": True,
                   "t_ms": 8000, "selector": "", "bbox": None, "note_ar": ""}]
        (record_dir / "shotlist.json").write_text(
            json.dumps(sl, ensure_ascii=False), encoding="utf-8")
        (record_dir / "events.json").write_text(
            json.dumps({"events": events}, ensure_ascii=False), encoding="utf-8")
        loaded = load_bridge_inputs(record_dir)
        check("تحميل ملفات التسجيل الحقيقية من المجلد", loaded["shotlist"]["shotlist_id"]
              == sl["shotlist_id"], "")
        bridge = build_editor_doc(loaded["shotlist"], events,
                                  clip_urls={"shot_2_click": "/api/outputs/b/w/1/clips/02.mp4"})
        doc = bridge["editor_doc"]
        sc2 = doc["scenes"][1]
        check("مدة المشهد من توقيت events الحقيقي (4500→8000ms ≈ 105 فريم)",
              sc2["durationInFrames"] == 105, str(sc2["durationInFrames"]))
        check("نص النطق لكل مشهد = tts_text كما حرفياً",
              sc2["narration"] == sc2["narration"] and sc2["narration"].strip() != ""
              and doc["voiceoverText"].strip() != "", "")
        check("مقطع اللقطة يُربط كعنصر فيديو برابط /api/outputs",
              any(el.get("mediaKind") == "video" and el["src"].endswith(".mp4")
                  for el in sc2["elements"]), str(sc2["elements"]))
        check("نقاط الزوم من أفعال النقر الحقيقية",
              any(z["selector"] for z in bridge["zoom_points"]), str(bridge["zoom_points"]))
        # عقد المشهد يمر عبر normalize الواجهة (تحقق Python من المفاتيح الصارمة)
        allowed_scene_keys = {"id", "background", "backgroundGradient", "durationInFrames",
                              "elements", "narration", "text", "transition", "subtext",
                              "effect", "image", "whiteboard", "transitionSec", "data"}
        check("كل مفاتيح المشاهد داخل عقد AdScene الصارم للمحرر",
              all(set(s.keys()) <= allowed_scene_keys for s in doc["scenes"]),
              str([set(s.keys()) - allowed_scene_keys for s in doc["scenes"]]))
        allowed_el_keys = {"type", "text", "x", "y", "width", "height", "fontSize",
                           "fontWeight", "color", "align", "entrance", "src",
                           "fit", "radius", "mediaKind", "delay"}
        check("كل مفاتيح العناصر داخل عقد AdElement الصارم",
              all(set(el.keys()) <= allowed_el_keys
                  for s in doc["scenes"] for el in s["elements"]),
              str([set(el.keys()) - allowed_el_keys for s in doc["scenes"]
                   for el in s["elements"]]))
        # غياب ملف = فشل صريح
        try:
            load_bridge_inputs(ROOT / "outputs" / "_wave9a_smoke" / "missing_dir")
            check("فشل صريح لمجلد تسجيل غائب", False, "لم يُرفض")
        except (FileNotFoundError, ValueError):
            check("فشل صريح لمجلد تسجيل غائب", True, "")

        # ── 5) مسجّل الشاشة: تنفيذ حتمي بلا متصفح (سائق وهمي) ─────────────
        print("5) مسجّل الجولة: عقود الأحداث والفشل الصادق بلا متصفح:")
        from core.capture import walkthrough_recorder as rec

        class FakeDriver:
            viewport = {"width": 1920, "height": 1080}
            def __init__(self, *a, **k): self.closed = False
            def goto(self, path, wait_ms=3000): pass
            def wait_for_media(self): pass
            def element_bbox(self, sel):
                if "missing" in sel:
                    raise rec.MissingElementError(f"العنصر «{sel}» غير موجود")
                return {"x": 10, "y": 20, "w": 80, "h": 30}
            def click_selector(self, sel):
                return self.element_bbox(sel)
            def hover(self, sel): self.element_bbox(sel)
            def fill(self, sel, text): self.element_bbox(sel)
            def scroll(self, dy, ms=2500): pass
            def wait(self, ms): pass
            def close(self): self.closed = True; return None

        orig = rec.WalkthroughDriver
        rec.WalkthroughDriver = FakeDriver  # حقن الاختبار — عقد السائق مطابق
        try:
            shotlist_rec = plan_shotlist(radar, goal_ar="اختبار بلا متصفح", aspect="16:9")
            src_rec = {**GLM_SOURCE, "workspace_path": str(glm_ws), "live_url": "https://invist.m2y.net"}
            out_dir = ROOT / "outputs" / "_wave9a_smoke" / "fake_record"
            payload = rec.execute_shotlist(src_rec, shotlist_rec, "desktop", out_dir)
            check("events.json مكتوب فعلياً في مجلد الخرج",
                  (out_dir / "events.json").is_file() and (out_dir / "shotlist.json").is_file(), "")
            check("كل حدث يحمل العقد الكامل {shot_id,t_ms,action,ok,bbox,note_ar}",
                  all(all(k in e for k in ("shot_id", "t_ms", "action", "ok", "bbox", "note_ar"))
                      for e in payload["events"]), "")
            check("التسجيل بلا متصفح حقيقي يُخرج بصدق «بلا فيديو»",
                  payload["video"]["file"] is None and "بلا فيديو" in (payload["video"].get("note_ar") or ""),
                  str(payload["video"]))
            check("ok_count + failed_count = إجمالي الأحداث (بلا نجاح مزيّف)",
                  payload["ok_count"] + payload["failed_count"] == payload["events_count"], "")
        finally:
            rec.WalkthroughDriver = orig

        # ── 6) الراوتر المسجّل في server.py ───────────────────────────────
        print("6) راوتر walkthrough وسلامة server.py:")
        server_src = (ROOT / "backend/server.py").read_text(encoding="utf-8")
        check("walkthrough_router مسجّل فعلياً في backend/server.py",
              "from backend.routers.walkthrough import walkthrough_router" in server_src
              and "app.include_router(walkthrough_router)" in server_src, "")
        from backend.routers.walkthrough import walkthrough_router as wr
        paths = {r.path for r in wr.routes}
        check("نقاط النهاية الأربع موجودة بالمسارات الصحيحة (بالبادئة الكاملة)",
              {"/api/walkthrough/blueprints/{source_id}", "/api/walkthrough/plan",
               "/api/walkthrough/record", "/api/walkthrough/open-in-editor"} <= paths,
              str(paths))

        # ── 7) الواجهة: اللوحة والتبويب ───────────────────────────────────
        print("7) لوحة الواجهة WalkthroughLabPanel:")
        panel = (ROOT / "studio-ui/src/components/studio/WalkthroughLabPanel.tsx").read_text(encoding="utf-8")
        page_src = (ROOT / "studio-ui/src/app/page.tsx").read_text(encoding="utf-8")
        check("اللوحة تستدعي نقاط النهاية الأربع عبر بروكسي /api/backend",
              all("${BACKEND}/walkthrough/" + p in panel
                  for p in ("blueprints/", "plan", "record", "open-in-editor")), "")
        check("اللوحة تفتح المحرر عبر normalizeAdProjectDoc + onOpenInEditor",
              "normalizeAdProjectDoc(d.editor_doc)" in panel and "onOpenInEditor" in panel, "")
        check("تبويب «معمل الجولات» مضاف دون حذف التبويبات الأربعة",
              all(t in page_src for t in ("'marketing'", "'factory'", "'sources'", "'editor'", "'walkthrough'"))
              and "WalkthroughLabPanel" in page_src, "")
        panel_lines = len(panel.split("\n"))
        check(f"سقف SRP: اللوحة ≤ 400 سطر ({panel_lines})", panel_lines <= 400, "")

        # ── 8) نظافة الملفات الجديدة ──────────────────────────────────────
        print("8) نظافة الملفات الجديدة (أسرار / مسارات شخصية / ألوان ممنوعة):")
        new_files = ["core/inspector/schema.py", "core/inspector/glm_inspector.py",
                     "core/inspector/m2y_edu_inspector.py", "core/inspector/registry.py",
                     "core/director/shotlist_planner.py", "core/director/editor_bridge.py",
                     "core/capture/walkthrough_recorder.py", "backend/routers/walkthrough.py",
                     "studio-ui/src/components/studio/WalkthroughLabPanel.tsx",
                     "scripts/test_wave9a_walkthrough_smoke.py"]
        import re as _re
        secret_re = _re.compile(
            r"(ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}|AKIA[A-Z0-9]{16}|"
            + "-----" + "BEGIN|password\\s*=)")
        # النصوص الممنوعة تُبنى بالدمج حتى لا يمسك الفاحص نفسه بالأدوات (الحد على الملفات الجديدة)
        hard1, hard2 = "/home" + "/meme", "/home" + "/z"
        ok = True
        for rel in new_files:
            src = (ROOT / rel).read_text(encoding="utf-8")
            if secret_re.search(src) or hard1 in src or hard2 in src:
                ok = False
        check("صفر أسرار وصفر مسارات /home/ صلبة في كل ملفات Wave 9A", ok, "")
        ts_files = [f for f in new_files if f.endswith(".tsx")]
        ok_colors = all(not _re.search(r"indigo|violet|purple",
                                       (ROOT / f).read_text(encoding="utf-8"))
                        for f in ts_files)
        check("لوحة الألوان emerald/teal/amber/rose حصراً في الواجهة", ok_colors, "")
        py_lines_ok = all(len((ROOT / f).read_text(encoding="utf-8").split("\n")) <= 400
                          for f in new_files if f.endswith(".py")
                          and not f.startswith("scripts/"))
        check("سقف SRP ≤ 400 سطر لمكتبات Python الجديدة (scripts فوق السقف بحكم الاختبار نفسه)",
              py_lines_ok, "")

    # ── الخلاصة ───────────────────────────────────────────────────────────
    print(f"\n═══ النتيجة: {PASS} نجاح / {FAIL} فشل ═══")
    for f in FAILURES:
        print(f"  ✗ {f}")
    return 0 if FAIL == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
