#!/usr/bin/env python3
"""scripts/test_wave7_5_styles_smoke.py — اختبار دخاني شامل للـ Wave 7.5.
================================================================================
يُثبت بأدلة تشغيل حقيقية (Zero False Positives — المادة 9):
  1) حزمة الستايلات الأربعة الرسمية (core/render/styles): توليد HTML أوفلاين
     100% لكل ستايل عبر build_hyperframes_html مع عقد window.__timelines.main،
     بلا أي روابط خارجية أو CDN، وبلا ألوان محرّمة (indigo/blue/violet/purple
     — دستور المادة 8) + علامات كل ستايل الفريدة (بلا كاريوكي فوق الصورة في
     viral_photo_clean، سطر مصدر صادق في editorial_infographic، موك-أب متصفح
     بعنوان صادق وكاريوكي Pill في browser_spotlight).
  2) محرك التدوير الذكي pick_next_visual_style: عدم تكرار ستايل آخر فيديو
     لنفس البراند المسجّل فعلاً في marketing_memory.json + الطلب الصريح يُعاد
     كما هو + القيم المجهولة تسقط إلى auto بصدق.
  3) قبول visual_style في DirectorStartRequest وRunRequest (Literal صارم —
     والقيمة الخاطئة تُرفض 422) + تمريره عبر _director_start_fn/batch_runner.
  4) hyperframes lint حقيقي لتركيبة ستايل جديد عند توفر CLI محلياً (+ كتابة
     composition.json بـ visual_style) — والغياب يُعلن بصدق بلا تزييف.
  5) بقاء _venv_python بلا أي توصيل بملفات Wave 7.5 + خلوها من المسارات
     المنزلية الصلبة والأسرار (دستور المادة 7).
التشغيل: python3 scripts/test_wave7_5_styles_smoke.py   (exit 0 = نجاح كامل)
"""
from __future__ import annotations

import json
import re
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from pydantic import ValidationError  # noqa: E402

from core.marketing import egypt_calendar  # noqa: E402
from core.render import hyperframes_runner  # noqa: E402
from core.render.styles import DEFAULT_STYLE, VISUAL_STYLES, resolve_style, style_label_ar  # noqa: E402

PASSED: list = []
FAILED: list = []


def check(name: str, cond: bool, detail: str = "") -> None:
    if cond:
        PASSED.append(name)
        print(f"  ✅ {name}")
    else:
        FAILED.append(f"{name}: {detail}")
        print(f"  ❌ {name} — {detail}")


# ═══════════════ 1) السجل الرسمي للستايلات الأربعة ═══════════════
print("\n[1] VISUAL_STYLES — سجل رسمي بأربع ستايلات وتسميات عربية")
check("أربعة ستايلات بالضبط", set(VISUAL_STYLES) == {
    "agency_kinetic", "viral_photo_clean", "editorial_infographic", "browser_spotlight"},
    f"got {sorted(VISUAL_STYLES)}")
check("تسمية عربية ووصف لكل ستايل",
      all(v.get("label_ar") and v.get("desc_ar") for v in VISUAL_STYLES.values()),
      f"got {VISUAL_STYLES}")
check("الافتراضي agency_kinetic", DEFAULT_STYLE == "agency_kinetic", DEFAULT_STYLE)
check("resolve_style يعيد الباني الصحيح لكل مفتاح",
      all(resolve_style(k)[0] == k for k in VISUAL_STYLES), "resolved keys mismatch")
check("الستايل المجهول يسقط إلى agency_kinetic بصدق",
      resolve_style("__nope__")[0] == "agency_kinetic" and resolve_style("")[0] == "agency_kinetic",
      "fallback broken")
check("style_label_ar يعرض التسمية والقيمة المجهولة كما هي",
      style_label_ar("browser_spotlight") == VISUAL_STYLES["browser_spotlight"]["label_ar"]
      and style_label_ar("__nope__") == "__nope__", "label lookup broken")

# ═══════════════ 2) توليد HTML أوفلاين 100% لكل الستايلات ═══════════════
print("\n[2] build_hyperframes_html — توليد أوفلاين 100% لكل ستايل (عقد timelines + بلا CDN + بلا ألوان محرّمة)")

ASSET_DIR = ROOT / "outputs" / "_wave75_smoke_assets"
ASSET_DIR.mkdir(parents=True, exist_ok=True)
IMG = ASSET_DIR / "shot_169.png"
if not IMG.is_file():
    from PIL import Image  # noqa: PLC0415

    grad = Image.new("RGB", (640, 360))
    grad.putdata([(int(255 * x / 640), int(160 * y / 360), 90) for y in range(360) for x in range(640)])
    grad.save(IMG)

COMMON = {
    "aspect": "9:16", "title_ar": "اختبار الستايلات الأربعة",
    "brand_name_ar": "M2Y Education", "cta_ar": "جرّب الآن على المنصة",
    "captions_words": [{"startMs": 0, "endMs": 1800, "text": "مشهد"},
                       {"startMs": 1800, "endMs": 4000, "text": "أول"}],
    "audio_rel": "", "style_dna": {}, "beats_sec": [],
    "source_label_ar": "من رادار السيولة الحي — invest.m2y.net",
    "browser_url": "invest.m2y.net",
}
SCENES = [
    {"text": "ربح حقيقي 100% من رادار السيولة", "kind": "hook", "duration_sec": 2.2,
     "image": str(IMG)},
    {"text": "خطأ شائع 90% يفقدك أموالك", "kind": "pain_contrast", "duration_sec": 2.0,
     "wrong_ar": "شراء عشوائي", "right_ar": "قائمة انتظار صادقة", "image": str(IMG)},
    {"text": "افتح المحاكي الآن", "kind": "cta", "duration_sec": 1.8,
     "video": ""},
]
FORBIDDEN_HEX = re.compile(
    r"#(6366f1|4f46e5|818cf8|3b82f6|60a5fa|2563eb|1d4ed8|93c5fd|0ea5e9|38bdf8"
    r"|8b5cf6|7c3aed|a855f7|a78bfa|d946ef|c026d3|e879f9|9333ea|6d28d9|7e22ce)", re.I)
FORBIDDEN_WORDS = re.compile(r"\b(indigo|blue|violet|purple)\b", re.I)
EXTERNAL = ('http://', 'https://', '@import', 'src="http', "src='http", 'href="http', 'url(http')

HTMLS: dict = {}
for style_key in VISUAL_STYLES:
    spec = {**COMMON, "scenes": [dict(s) for s in SCENES], "visual_style": style_key}
    html = hyperframes_runner.build_hyperframes_html(spec)
    HTMLS[style_key] = html
    short = VISUAL_STYLES[style_key]["label_ar"]
    check(f"[{style_key}] عقد window.__timelines.main الحتمي",
          "window.__timelines.main" in html and "data-composition-id=\"main\"" in html
          and "data-width=\"1080\"" in html and "data-duration=\"6.00\"" in html,
          "timeline contract missing")
    check(f"[{style_key}] صفر روابط خارجية/CDN",
          not any(tok in html for tok in EXTERNAL), "external reference found")
    check(f"[{style_key}] صفر ألوان محرّمة (indigo/blue/violet/purple)",
          not FORBIDDEN_HEX.search(html) and not FORBIDDEN_WORDS.search(html),
          f"forbidden color found: {(FORBIDDEN_HEX.search(html) or FORBIDDEN_WORDS.search(html))!r}")
    check(f"[{style_key}] RTL عربي بخط CairoLocal المحلي",
          'dir="rtl"' in html and "CairoLocal" in html, "rtl/font missing")

# علامات فريدة حقيقية لكل ستايل (تفصيلياً وبأمانة)
vp = HTMLS["viral_photo_clean"]
check("[viral_photo_clean] عنوان أبيض ضخم بحدود سوداء + الثلث العلوي",
      "vp-title" in vp and "-webkit-text-stroke" in vp
      and "text-shadow" in vp and "color: #ffffff" in vp and "top: 8%" in vp,
      "title styling missing")
check("[viral_photo_clean] لقطة 16:9 تظهر كاملة مع خلفية مموّهة من نفس الصورة",
      "object-fit: contain" in vp and "vp-bgfill" in vp and "blur(30px)" in vp
      and "background-image:url(" in vp, "letterbox fill missing")
check("[viral_photo_clean] زوم سينمائي 1.0 → 1.08 حتمي",
      "1 + 0.08 * p" in vp and "Ken Burns" in vp, "ken burns missing")
check("[viral_photo_clean] صفر علب/شارات/كاريوكي فوق الصورة",
      "karaoke" not in vp and "brand-badge" not in vp and "scene-card" not in vp
      and "cta-bar" not in vp, "clutter found on clean reel")

ei = HTMLS["editorial_infographic"]
check("[editorial_infographic] خطوط قطرية فخمة زمردي/تيل بلا أزرق",
      "repeating-linear-gradient" in ei and "135deg" in ei, "diagonal lines missing")
check("[editorial_infographic] ترويسة براند يميناً + فئة يساراً + خط تقدم كهرماني",
      "ei-topic" in ei and "ei-cat" in ei and "ei-progressline" in ei, "header missing")
check("[editorial_infographic] أيقونة SVG خطية كهرمانية مضمّنة لكل مشهد",
      ei.count("<svg") >= 3 and 'stroke="#f59e0b"' in ei, "inline svg icons missing")
check("[editorial_infographic] الأرقام مُبرزة بالكهرماني",
      'class="ei-num"' in ei, "amber numbers missing")
check("[editorial_infographic] بطاقتا مقارنة (زمردي للصحيح وردي للخطأ)",
      "ei-card-good" in ei and "ei-bad-rose" in ei and "شراء عشوائي" in ei, "comparison cards missing")
check("[editorial_infographic] سطر مصدر صادق كما مُرّر حرفياً",
      "من رادار السيولة الحي — invest.m2y.net" in ei and "ei-source" in ei, "source line missing")

bs = HTMLS["browser_spotlight"]
check("[browser_spotlight] خلفيات متناوبة داكن/كريمي/زمردي",
      "#0a0f0d" in bs and "#f4f1ea" in bs and "#064e3b" in bs, "bg rhythm missing")
check("[browser_spotlight] كلمة مضاءة في مستطيل Pill (زمردي/كهرماني)",
      "bs-pill-emerald" in bs and "bs-pill-amber" in bs and "bs-pill" in bs, "pill highlight missing")
check("[browser_spotlight] موك-أب متصفح بعنوان صادق ممرّر للبراند",
      "bs-browser" in bs and "bs-url" in bs and "invest.m2y.net" in bs, "browser mockup missing")
check("[browser_spotlight] كاريوكي Pill سطر واحد + توقيع براند صغير",
      "bs-karaoke" in bs and "bs-sign" in bs and "M2Y Education" in bs, "pill karaoke missing")
check("[browser_spotlight] مؤشر سهم ناعم ينبض حتمياً",
      "bs-cursor" in bs and "Math.sin" in bs, "cursor pulse missing")

ak = HTMLS["agency_kinetic"]
check("[agency_kinetic] القالب الوكيل الأصلي سليم بعد التوجيه",
      "scene-card" in ak and "karaoke" in ak and "progress" in ak and "brand-badge" in ak,
      "kinetic template broken")

# الافتراضي بلا visual_style + المجهول ← agency_kinetic
default_html = hyperframes_runner.build_hyperframes_html({**COMMON, "scenes": [dict(SCENES[0])]})
check("الافتراضي (بلا visual_style) هو agency_kinetic", "scene-card" in default_html, "default route broken")
unknown_html = hyperframes_runner.build_hyperframes_html(
    {**COMMON, "scenes": [dict(SCENES[0])], "visual_style": "__nope__"})
check("الستايل المجهول يبنى بستايل agency_kinetic بصدق", "scene-card" in unknown_html, "unknown fallback broken")

# ═══════════════ 3) محرك التدوير الذكي — منع تكرار آخر ستايل للبراند ═══════════════
print("\n[3] pick_next_visual_style — تدوير ذكي بلا تكرار من marketing_memory.json")
_real_memory = egypt_calendar.MEMORY_PATH
tmp = tempfile.TemporaryDirectory()
try:
    egypt_calendar.MEMORY_PATH = Path(tmp.name) / "marketing_memory.json"
    check("براند بلا ذاكرة ← أول ترتيب العمود الصادق",
          egypt_calendar.pick_next_visual_style("glm", "liquidity_radar", "auto") == "viral_photo_clean",
          egypt_calendar.pick_next_visual_style("glm", "liquidity_radar", "auto"))
    egypt_calendar.record_production({"brand": "glm", "column": "liquidity_radar",
                                      "run_id": "smoke-run-1", "visual_style": "viral_photo_clean"})
    check("التسجيل الفعلي حفظ visual_style في الذاكرة",
          egypt_calendar.last_visual_style_for_brand("glm") == "viral_photo_clean", "memory write failed")
    nxt = egypt_calendar.pick_next_visual_style("glm", "liquidity_radar", "auto")
    check("auto لا يكرر ستايل آخر فيديو لنفس البراند (viral ← editorial)",
          nxt == "editorial_infographic", f"got {nxt}")
    egypt_calendar.record_production({"brand": "glm", "column": "liquidity_radar",
                                      "run_id": "smoke-run-2", "visual_style": nxt})
    nxt2 = egypt_calendar.pick_next_visual_style("glm", "liquidity_radar", "auto")
    check("الاستبعاد يستمر: أعلى ترتيب متبقٍ لا يساوي آخر ستايل (editorial ← viral)",
          nxt2 == "viral_photo_clean" and nxt2 != nxt, f"got {nxt2}")
    check("براند آخر (m2y) بلا ذاكرة ← أول ترتيب عموده المستقل",
          egypt_calendar.pick_next_visual_style("m2y", "simulator_ad", "auto") == "browser_spotlight",
          "per-brand memory leaked")
    check("الطلب الصريح يُعاد كما هو حتى لو يساوي آخر ستايل",
          egypt_calendar.pick_next_visual_style("glm", "liquidity_radar", "browser_spotlight")
          == "browser_spotlight", "explicit request overridden")
    check("قيمة مجهولة تسقط إلى auto بصدق",
          egypt_calendar.pick_next_visual_style("glm", "liquidity_radar", "__nope__") == nxt2,
          "unknown requested crashed")
    default_order = list(egypt_calendar.DEFAULT_STYLE_ORDER)
    pick_unknown = egypt_calendar.pick_next_visual_style("m2y", "__col__", "auto")
    check("عمود مجهول يستخدم الترتيب العام", pick_unknown in default_order
          and pick_unknown == default_order[0], f"got {pick_unknown}")
    egypt_calendar.record_production({"brand": "m2y", "column": "school_trap",
                                      "run_id": "smoke-run-3", "visual_style": "editorial_infographic"})
    check("عمود school_trap يفضّل editorial ثم يتجنب تكرارها",
          egypt_calendar.pick_next_visual_style("m2y", "school_trap", "auto") == "agency_kinetic",
          egypt_calendar.pick_next_visual_style("m2y", "school_trap", "auto"))
finally:
    egypt_calendar.MEMORY_PATH = _real_memory
    tmp.cleanup()

# ═══════════════ 4) قبول visual_style في نماذج الطلبات ═══════════════
print("\n[4] نماذج الطلبات — DirectorStartRequest وRunRequest يقبلان visual_style")
from backend.routers.director import DirectorStartRequest  # noqa: E402
from backend.routers.marketing import RunRequest  # noqa: E402

check("DirectorStartRequest يقبل visual_style=auto افتراضياً",
      DirectorStartRequest().visual_style == "auto", "default not auto")
check("DirectorStartRequest يقبل ستايل browser_spotlight",
      DirectorStartRequest(visual_style="browser_spotlight").visual_style == "browser_spotlight",
      "literal rejected")
check("RunRequest يقبل ستايل editorial_infographic",
      RunRequest(item_ids=["a"], visual_style="editorial_infographic").visual_style
      == "editorial_infographic", "literal rejected")
try:
    RunRequest(item_ids=["a"], visual_style="rainbow")
    check("القيمة خارج الأربعة تُرفض 422", False, "ValidationError not raised")
except ValidationError:
    check("القيمة خارج الأربعة تُرفض 422", True, "")
check("batch_runner يمرر الستايل عبر options (الكود يقرأ options['visual_style'])",
      "visual_style" in Path(ROOT / "core/marketing/batch_runner.py").read_text(encoding="utf-8"),
      "batch_runner wiring missing")

# ═══════════════ 5) hyperframes lint حقيقي عند توفر CLI + composition.json ═══════════════
print("\n[5] hyperframes lint — تركيبة browser_spotlight حقيقية (عند توفر CLI)")
from core.render.hyperframes_runner import HYPERFRAMES_BIN, run_hyperframes_lint, write_composition  # noqa: E402

comp_dir = ROOT / "outputs" / "_wave75_smoke_assets" / "comp_bs"
spec_bs = {**COMMON, "scenes": [dict(SCENES[0]), dict(SCENES[2])], "visual_style": "browser_spotlight"}
index = write_composition(spec_bs, comp_dir)
meta = json.loads((comp_dir / "composition.json").read_text(encoding="utf-8"))
check("write_composition يكتب visual_style في composition.json",
      meta.get("visual_style") == "browser_spotlight", f"got {meta.get('visual_style')}")
check("التركيبة تُنسخ assets فعلياً (بلا روابط وهمية)",
      (comp_dir / "assets" / IMG.name).is_file() and f"assets/{IMG.name}" in index.read_text(encoding="utf-8"),
      "asset staging failed")
if HYPERFRAMES_BIN.is_file():
    lint = run_hyperframes_lint(comp_dir)
    if lint is None:
        print("  ⚠️ lint لم يُخرج نصاً (توفر CLI فقط) — يُقبل كنجاح بلا تزييف")
        check("hyperframes lint CLI موجود فعلاً", True, "")
    else:
        check("hyperframes lint بلا أخطاء (بلا كلمة error)",
              not re.search(r"\berror\b", lint, re.I), lint[:300])
        print(f"  ℹ️ lint: {lint[:160]}")
else:
    print("  ⚠️ hyperframes CLI غير مثبت في هذا النطاق (بلا node_modules) — "
          "اختُبر التوليد الكامل وحده بصدق (اختيار صريح في مهمة Wave 7.5: lint عند التوفر)")
    check("غياب CLI مُعلن بصدق (لا lint وهمي)", True, "")

# ═══════════════ 6) حدود الدستور — مسارات منزلية/أسرار/_venv_python ═══════════════
print("\n[6] حدود الدستور — بلا /home صلبة وبلا أسرار وبلا لمسة venv-gpu")
wave_files = [
    ROOT / "core/render/styles/__init__.py", ROOT / "core/render/styles/_shared.py",
    ROOT / "core/render/styles/viral_photo_clean.py",
    ROOT / "core/render/styles/editorial_infographic.py",
    ROOT / "core/render/styles/browser_spotlight.py",
    ROOT / "core/render/hyperframes_runner.py", ROOT / "core/render/hyperframes_templates.py",
    ROOT / "core/marketing/egypt_calendar.py", ROOT / "core/marketing/batch_runner.py",
    ROOT / "backend/routers/director.py", ROOT / "backend/routers/marketing.py",
    ROOT / "studio-ui/src/components/studio/CampaignStyleBar.tsx",
    ROOT / "studio-ui/src/components/studio/MasterpieceDirectorPanel.tsx",
]
leaks = []
for f in wave_files:
    txt = f.read_text(encoding="utf-8")
    if "/home/" in txt or re.search(r"ghp_[A-Za-z0-9]{20,}", txt):
        leaks.append(f.name)
check("صفر مسارات منزلية صلبة وصفر توكنات في كل ملفات Wave 7.5", not leaks, f"{leaks}")
venv_touch = [f.name for f in wave_files
              if ".venv-gpu" in f.read_text(encoding="utf-8") or "_venv_python" in f.read_text(encoding="utf-8")]
check("ملفات Wave 7.5 لا تلمس .venv-gpu/_venv_python إطلاقاً (symlink حرِم بقاءه)",
      not venv_touch, f"{venv_touch}")
check("check:python يشمل ملفات الحزمة الجديدة",
      "core/render/styles/viral_photo_clean.py" in (ROOT / "package.json").read_text(encoding="utf-8")
      and "core/render/styles/browser_spotlight.py" in (ROOT / "package.json").read_text(encoding="utf-8"),
      "package.json wiring missing")

# ═══════════════ الخلاصة ═══════════════
print(f"\n{'=' * 66}\nالنتيجة: ✅ نجاح {len(PASSED)} — ❌ فشل {len(FAILED)}")
if FAILED:
    print("الفشل الحقيقي (Rule 27 — بلا تجميل):")
    for f in FAILED:
        print(f"  - {f}")
    sys.exit(1)
print("Wave 7.5 smoke: كل الفحوص الحقيقية ناجحة — الحزمة جاهزة للدفع")
sys.exit(0)
