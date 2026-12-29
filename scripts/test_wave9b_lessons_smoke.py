#!/usr/bin/env python3
"""test_wave9b_lessons_smoke.py — اختبار دخاني سريع لمصنع الدروس (Wave 9B).
================================================================================
لا إنترنت ولا GPU ولا متصفح — fixtures بنفس بنية المشروعين الفعلية:

  1) fixture واقعي مطابق لـ CMRP (titleAr/titleEn، كل أنواع blocks الثمانية،
     questions[] بنفس المفاتيح) + درس ثانوية/فيزياء (units + practice) + درس
     GLM (sections + quiz) — ثم فهرس + Storyboard + مستند المحرر كاملة.
  2) lang="en" على درس عناوينه الإنجليزية حقيقية ينجح بلا ترجمة مختلقة،
     وعلى درس عربي فقط يرجع نصوصه العربية مع warning صادق.
  3) الخريطة القانونية: formula→slow_formula، exam-tip→urgent_tip،
     quiz→quiz_hook ثم answer→confident_intro، intro/outro تحمل اللوجو
     والاسم والرابط، watermark في مشاهد المحتوى.
  4) منع path traversal في خدمة اللوجو + رفض مرشح خارج workspace.
  5) مطابقة مفاتيح المشاهد/العناصر لعقد Wave 8 (AdScene/AdElement) بعد
     normalizeAdProjectDoc (منطق الواجهة يُقلَّد بفحص المفاتيح المعروفة).
  6) حراس الصدق: رفض وقف الخسارة (GLM) ورفض وعد ذكاء اصطناعي (M2Y)
     ورفض دومين مخالف لـ brand.json.
  7) نبرات المشاهد: المعاملات الحرفية + تمرير --speed/--cfg-strength/
     --dialect في generate_voiceover.py (فحص وحدة بلا GPU).
  8) نظافة الكود: صفر أسرار، صفر مسارات /home/ صلبة، ألوان emerald/teal/
     amber/rose فقط، SRP ≤ 400 سطر لكل ملف جديد، تسجيل الراوتر في server.py.

الاستخدام: python3 scripts/test_wave9b_lessons_smoke.py — خروج 0 = نجاح 100%.
"""
from __future__ import annotations

import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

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


def _raises(fn, exc=Exception) -> bool:
    try:
        fn()
        return False
    except exc:
        return True


# ── fixtures بنفس بنية الملفات الفعلية (كل مفاتيح من فحص الحي) ───────────────

CERT_BLOCK_TYPES = ["callout", "heading", "paragraph", "list", "key-points",
                    "formula", "worked-example", "exam-tip"]


def build_m2y_fixture(ws: Path) -> None:
    """درس CMRP كامل الأنواع + درس فيزياء ببنية الثانوية الفعلية."""
    pdir = ws / "content/certifications/cmrp"
    pdir.mkdir(parents=True)
    lesson = {
        "slug": "p1-cost-of-unreliability",
        "titleAr": "الأثر المالي للاعتمادية وتكلفة عدم الاعتمادية",
        "titleEn": "Financial Impact of Reliability and the Cost of Unreliability",
        "estimatedMinutes": 30,
        "summaryAr": "كيف تتحول الأعطال غير المخططة إلى خسائر مالية مباشرة وغير مباشرة.",
        "blocks": [
            {"type": "callout", "variant": "info", "title": "الملخص التنفيذي",
             "text": "كل عطل يُدفع ثلاث مرات: إصلاح مباشر وإنتاج مفقود وأثر متتالٍ."},
            {"type": "heading", "text": "لماذا الاعتمادية أداة ربح؟", "level": 2},
            {"type": "paragraph", "text":
                "الاعتمادية Reliability هي القدرة على أداء الوظيفة المطلوبة في ظروف "
                "التشغيل المحددة. المعدة المعتمدة تحمي المنشأة من التكاليف الخفية. "
                "ولذلك تُعرض الصيانة على الإدارة بحساب كلفة الأعطال لا بالميزانيات."},
            {"type": "list", "ordered": False, "items": [
                "الإنتاج المفقود أثناء التوقف غير المخطط",
                "الإصلاحات الطارئة وأجور العمل الإضافي",
                "الشراء المستعجل لقطع الغيار"]},
            {"type": "key-points", "items": [
                "الاعتمادية قدرة الأصل على أداء وظيفته وفق SMRP",
                "تكلفة عدم الاعتمادية تشمل الخسائر المباشرة والخفية",
                "قياس الخسارة الحالية يسبق أي خطوة تحسين"]},
            {"type": "formula", "latex": r"\text{TCO} = \text{Acquisition + Operating + Downtime}"},
            {"type": "worked-example", "title": "القيمة التجارية للصيانة",
             "given": ["مضخة طرد مركزي فيها 5 أعطال سنوياً وتكلفة توقف 4,500$/ساعة."],
             "steps": [{"label": "الخطوة 1 — كلفة العطل الأساسية",
                        "detail": "8 ساعات × 4,500$ + قطع غيار 2,400$"}],
             "result": "كلفة العطل الواحد 38,400$ سنوياً لكل مضخة"},
            {"type": "exam-tip", "title": "نصائح الامتحان",
             "tip": "امتحان CMRP يحسب TCO من مكوناته الستة — لا تنسَ تكلفة التوقف."},
        ],
    }
    questions = [{
        "textAr": "ما المصطلح الأنسب وفق SMRP لوصف قدرة الأصل على أداء وظيفته؟",
        "textEn": "Which SMRP term best describes the ability of an asset to perform its required function?",
        "options": ["الإتاحة Availability", "الجودة Quality", "الاعتمادية Reliability", "الإنتاجية"],
        "optionsEn": ["Availability", "Quality", "Reliability", "Productivity"],
        "correctIndex": 2,
        "explanationAr": "الاعتمادية هي القدرة على الأداء المطلوب في الظروف المحددة.",
        "explanationEn": "Reliability is the ability to perform as required under given conditions.",
        "reference": "SMRP Body of Knowledge — Pillar 1",
    }]
    (pdir / "pillar-01-business-management.json").write_text(
        json.dumps({"pillar": {"index": 1, "slug": "business-management",
                               "titleAr": "إدارة الأعمال", "titleEn": "Business & Management"},
                    "lessons": [lesson], "questions": questions},
                   ensure_ascii=False), encoding="utf-8")
    # الثانوية — الفيزياء (بنية units[].lessons[].practice الفعلية)
    sdir = ws / "content/school/physics"
    sdir.mkdir(parents=True)
    school = {
        "subject": "physics",
        "gradeLabelAr": "الثانوية العامة — علمي رياضة",
        "units": [{
            "slug": "ohm-circuits",
            "titleAr": "الفصل الأول: التيار الكهربائي وقانون أوم",
            "titleEn": "Chapter 1: Electric Current and Ohm's Law",
            "summaryAr": "شدة التيار وفرق الجهد والمقاومة والقوانين.",
            "lessons": [{
                "slug": "electric-current-ohm-law",
                "titleAr": "شدة التيار وفرق الجهد والمقاومة الكهربائية",
                "titleEn": "Electric Current, Potential Difference and Resistance",
                "objectivesAr": ["تعريف شدة التيار وفرق الجهد والمقاومة.",
                                 "تطبيق قانون أوم في الحسابات."],
                "analogyAr": "تخيل السلك خرطوم مياه، الضغط هو فرق الجهد وضيق الخرطوم هو المقاومة.",
                "deepExplanationAr": "شدة التيار معدل مرور الشحنة مع الزمن.\nقانون أوم يربط الجهد بالتيار بالمقاومة خطياً.",
                "formulasLatex": ["I = \\frac{Q}{t}", "V = I\\,R"],
                "workedExamples": [{"problemAr": "مرّت شحنة 12 كولوم في 4 ثوانٍ؛ أوجد شدة التيار.",
                                    "stepsAr": ["I = Q/t = 12/4."], "finalAnswerAr": "I = 3 أمبير."}],
                "keyNotesAr": ["لا تخلط بين الشحنة والشدة.", "المقاومة النوعية صفة للمادة."],
                "blocks": [{"type": "exam-tip", "title": "مطب امتحان",
                            "tip": "خد بالك: القسمة على الزمن أساسية مش ضرب!"},
                           {"type": "mind-map", "title": "خريطة أوم", "root": "$V = IR$",
                            "branches": [{"label": "التيار", "color": "emerald",
                                          "children": ["$I = Q/t$", "اصطلاحي عكس الإلكترونات"]}]}],
                "practice": [{"id": "ecol-a1",
                              "promptAr": "مرّت شحنة 12 كولوم عبر مقطع سلك في 4 ثوانٍ؛ فما شدة التيار؟",
                              "optionsAr": ["1 أمبير", "3 أمبير", "4 أمبير", "48 أمبير"],
                              "correctIndex": 1,
                              "explanationStepsAr": ["I = Q/t = 12/4.", "I = 3 أمبير."],
                              "trickWarningAr": "لا تخلط بين الشحنة والشدة."}],
            }],
        }],
    }
    (sdir / "electricity.json").write_text(json.dumps(school, ensure_ascii=False), encoding="utf-8")
    (ws / "public").mkdir(exist_ok=True)
    (ws / "public/m2y-logo.jpg").write_bytes(b"\xff\xd8\xe0fakejpg")


def build_glm_fixture(ws: Path) -> None:
    """درس GLM بنفس شكل lessons.ts الحقيقي (مفاتيح بلا اقتباس — subset المحلل)."""
    edu = ws / "src/modules/education/components/academy-encyclopedia"
    edu.mkdir(parents=True)
    (ws / "public").mkdir(exist_ok=True)
    (ws / "public/logo.png").write_bytes(b"\x89PNGfake")
    (edu / "lessons.ts").write_text("""// academy-encyclopedia/lessons.ts — fixture بنفس بنية الملف الفعلي
import type { Lesson } from '../LessonPDFExporter';

export const LESSONS: Lesson[] = [
 /* ---------- BASICS ---------- */
 {
  id: 'l-what-is-stock-market',
  slug: 'what-is-stock-market',
  title: 'ما هي البورصة؟',
  titleEn: 'What is the Stock Market?',
  category: 'basics',
  level: 'beginner',
  duration: 8,
  summary: 'تعرّف على فكرة البورصة وكيف تربط الشركات بالمستثمرين.',
  sections: [
   {
    heading: 'تعريف البورصة',
    body: 'البورصة سوق منظّم يتم فيه تداول الأوراق المالية بأسعار شفافة يحددها العرض والطلب. تقوم البورصة بدور الوسيط الموثوق بين البائع والمشتري.',
    keyPoints: [
     'البورصة سوق ثانوي لتداول الأسهم بعد الإصدار.',
     'السعر يتحدد بتفاعل العرض والطلب.',
    ],
   },
  ],
  quiz: [
   {
    question: 'ما هو الدور الأساسي للبورصة؟',
    options: [
     'إقراض الشركات أموالاً بفائدة ثابتة',
     'تسهيل تداول الأوراق المالية بأسعار شفافة',
     'طباعة النقود للشركات',
    ],
    correctIndex: 1,
    explanation: 'البورصة سوق منظّم يوفّر اكتشاف سعر شفاف.',
   },
  ],
 },
];
""", encoding="utf-8")


def make_source(ws: Path, source_id: str, brand_id: str) -> dict:
    return {"id": source_id, "name_ar": "مصدر اختبار", "brand_id": brand_id,
            "workspace_path": str(ws), "live_url": "", "capture_routes": [],
            "default_aspect": "16:9"}


# ═══ 1) النبرات القياسية (المخرج 3) ═══════════════════════════════════════════
print("\n[1] نبرات المشاهد — المعاملات الحرفية (Wave 9B — المخرج 3)")
from core.audio.tone_presets import (TonePresetError, get_preset, list_presets,
                                     habibi_cli_args, edge_rate, resolve_ref)

presets = {p["name"]: p for p in list_presets()}
check("النبرات الثمانية مسجلة", len(presets) == 8 and
      set(presets) == {"confident_intro", "calm_explain", "slow_formula", "step_by_step",
                       "urgent_tip", "quiz_hook", "crisp_recap", "warm_cta"},
      str(sorted(presets)))
check("confident_intro معاملات التكليف حرفياً",
      presets["confident_intro"]["speed"] == 1.02
      and presets["confident_intro"]["cfg_strength"] == 2.1
      and presets["confident_intro"]["pause_before_ms"] == 150
      and presets["confident_intro"]["pause_after_ms"] == 350)
check("slow_formula نطق بطيق (0.88) + وقفات طويلة",
      presets["slow_formula"]["speed"] == 0.88
      and presets["slow_formula"]["pause_after_ms"] == 600)
check("urgent_tip أعلى سرعة وcfg (1.06 / 2.3)",
      presets["urgent_tip"]["speed"] == 1.06 and presets["urgent_tip"]["cfg_strength"] == 2.3)
check("quiz_hook وقفة بعد 900ms", presets["quiz_hook"]["pause_after_ms"] == 900)
args = habibi_cli_args(get_preset("urgent_tip"))
check("معاملات CLI حقيقية لـ habibi",
      "--speed=1.06" in args and "--cfg_strength=2.3" in args and "-d" in args and "EGY" in args,
      str(args))
check("edge_rate يحول السرعة لنسبة مئوية صريحة", edge_rate(get_preset("slow_formula")) == "-12%")
check("نبرة مجهولة = رفض صريح عربي", _raises(lambda: get_preset("nonexistent"), TonePresetError))
check("ref_audio اختياري: غيابه لا يفشل", resolve_ref(get_preset("calm_explain")) == ("", ""))


# ═══ 2) الفهرس على fixtures واقعية (المخرج 2.1) ═══════════════════════════════
print("\n[2] فهرس الدروس الحقيقية — fixtures مطابقة للبنية الفعلية")
from core.lessons.catalog import CatalogError, find_lesson, list_catalog
from core.lessons.glm_lessons import GlmLessonsError, load_glm_lessons

tmp = Path(tempfile.mkdtemp(prefix="wave9b_smoke_"))
m2y_ws, glm_ws = tmp / "m2y", tmp / "glm"
build_m2y_fixture(m2y_ws)
build_glm_fixture(glm_ws)

glm_parsed = load_glm_lessons(str(glm_ws))
check("محلل lessons.ts يقرأ الدرس الحقيقي",
      len(glm_parsed) == 1 and glm_parsed[0]["title"] == "ما هي البورصة؟"
      and glm_parsed[0]["quiz"][0]["correctIndex"] == 1, str(glm_parsed)[:120])
check("المحلل يرفض بناء غير مدعوم صراحة", _raises(lambda: load_glm_lessons(str(tmp))))

m2y_src = make_source(m2y_ws, "m2y_education_platform", "education")
cat = list_catalog(m2y_src)
check("فهرس M2Y يجمع الشهادة والثانوية", cat["total"] == 2, str(cat["total"]))
cert_meta = find_lesson(m2y_src, "certifications/cmrp/p1-cost-of-unreliability")
check("درس الشهادة بكل أنواع البلوكس الثمانية",
      set(cert_meta.block_types) == set(CERT_BLOCK_TYPES), str(cert_meta.block_types))
school_meta = find_lesson(m2y_src, "school/physics/electric-current-ohm-law")
check("درس الثانوية: أسئلة التدريب + معادلات + فخاخ",
      school_meta.question_count == 1 and school_meta.has_formula and school_meta.has_exam_tip)
check("كل الدروس عنوان إنجليزي حقيقي (ميزة ذهبية)",
      cert_meta.has_en and school_meta.has_en)
check("الدرس المجهول = فشل صريح", _raises(
    lambda: find_lesson(m2y_src, "certifications/cmrp/unknown"), CatalogError))
glm_src = make_source(glm_ws, "glm_investment", "invist_egx")
glm_cat = list_catalog(glm_src)
check("فهرس GLM يقرأ الدرس الفعلي", glm_cat["total"] == 1
      and glm_cat["sections"][0]["key"] == "glm", str(glm_cat["total"]))
check("مصدر بلا workspace = فشل صريح", _raises(
    lambda: list_catalog({"id": "m2y_x", "workspace_path": ""}), CatalogError))

# ═══ 3) الهوية الحقيقية (المخرج 1) ════════════════════════════════════════════
print("\n[3] الهوية من brand.json — لوجو حقيقي + حارس traversal")
from core.brands.identity import IdentityError, identity_from_source

ident = identity_from_source(m2y_src)
check("الهوية من brand.json: اسم + رابط + ألوان",
      ident.name_ar == "M2Y Education" and ident.name_en == "M2Y Education"
      and ident.display_url == "m2y.net" and ident.palette["primary"] == "#10b981",
      str(ident.to_dict())[:160])
check("اللوجو الحقيقي موجود فعلياً من workspace",
      ident.logo_path.endswith("m2y-logo.jpg")
      and ident.logo_url == "/api/backend/lessons/brand-logo/m2y_education_platform")
glm_ident = identity_from_source(glm_src)
check("هوية GLM: invist.m2y.net من brand.json (SSOT المشروع الفعلي)",
      glm_ident.display_url == "invist.m2y.net" and glm_ident.name_en == "GLMinvestment")
eng_ident = identity_from_source(make_source(m2y_ws, "x", "engineering"))
check("engineering بلا logo_candidates → logo_path فارغ + note",
      eng_ident.logo_path == "" and "لا لوجو" in eng_ident.logo_note_ar)
# حارس traversal: مرشّح خارجي — نحقنه مؤقتاً
import core.brands.identity as ident_mod
_orig = ident_mod._resolve_logo


def _evil(source, brand):
    return _orig(source, {"logo_candidates": ["../../etc/passwd"]})


ident_mod._resolve_logo = _evil
check("path traversal خارج workspace = رفض صريح",
      _raises(lambda: identity_from_source(m2y_src), IdentityError))
ident_mod._resolve_logo = _orig
bad_brand = dict(json.loads((ROOT / "brands/education/brand.json").read_text(encoding="utf-8")))
bad_brand["palette"] = {"primary": "#6366f1"}  # indigo — محرّم مقدساً


def _identity_with_bad_palette(ws: Path):
    """هوية بلون ممنوع — حقن مؤقت داخل اختبار (بلا كتابة على brand.json)."""
    saved = ident_mod._brand_meta

    def _fake(bid):
        return json.loads(json.dumps(bad_brand, ensure_ascii=False))

    try:
        ident_mod._brand_meta = _fake
        return identity_from_source({"id": "m2y_education_platform", "brand_id": "education",
                                     "workspace_path": str(ws)})
    finally:
        ident_mod._brand_meta = saved


check("لون indigo مرفوض صراحة (الهوية المقدسة)", _raises(
    lambda: _identity_with_bad_palette(m2y_ws), IdentityError))


# ═══ 4) Storyboard — الخريطة القانونية (المخرج 2.2) ═══════════════════════════
print("\n[4] Storyboard: الخريطة القانونية blocks→scenes + النبرات")
from core.lessons.storyboard_builder import (StoryboardError, build_storyboard,
                                             lesson_storyboard_to_editor_project,
                                             storyboard_from_dict)

sb = build_storyboard(m2y_src, cert_meta, lang="ar", aspect="16:9")
kinds = [s.kind for s in sb.scenes]
tones_seq = [s.tone_preset for s in sb.scenes]
check("intro/outro تلقائيان في البداية والنهاية",
      kinds[0] == "intro" and kinds[-1] == "outro")
check("الخريطة القانونية: formula→slow_formula",
      any(k == "formula" and t == "slow_formula" for k, t in zip(kinds, tones_seq)))
check("الخريطة القانونية: exam-tip→urgent_tip",
      any(k == "exam-tip" and t == "urgent_tip" for k, t in zip(kinds, tones_seq)))
check("الخريطة القانونية: heading→confident_intro وparagraph→calm_explain",
      any(k == "heading" and t == "confident_intro" for k, t in zip(kinds, tones_seq))
      and any(k == "paragraph" and t == "calm_explain" for k, t in zip(kinds, tones_seq)))
check("الخريطة القانونية: worked-example→step_by_step والقوائم→crisp_recap",
      any(k == "worked-example" and t == "step_by_step" for k, t in zip(kinds, tones_seq))
      and any(k in ("list", "key-points", "callout") and t == "crisp_recap"
              for k, t in zip(kinds, tones_seq)))
check("الخريطة القانونية: quiz→quiz_hook ثم answer→confident_intro",
      any(k == "quiz" and t == "quiz_hook" for k, t in zip(kinds, tones_seq))
      and any(k == "answer" and t == "confident_intro" for k, t in zip(kinds, tones_seq)))
quiz_sc = next(s for s in sb.scenes if s.kind == "quiz")
check("السؤال يحمل الاختيارات والإجابة الصحيحة والمرجع",
      len(quiz_sc.options) == 4 and quiz_sc.correct_index == 2
      and "SMRP" in quiz_sc.reference)
q_ans = [s for s in sb.scenes if s.kind == "answer"][0]
check("مشهد الإجابة: التعليل + المرجع من الملف الفعلي",
      "الاعتمادية" in q_ans.tts_text and "SMRP" in q_ans.reference)
check("مقاس غير معروف = رفض صريح", _raises(
    lambda: build_storyboard(m2y_src, cert_meta, aspect="4:3"), StoryboardError))

sb_school = build_storyboard(m2y_src, school_meta, lang="ar")
sk = [s.kind for s in sb_school.scenes]
check("الثانوية: أهداف + تشبيه + معادلات + مثال + ملاحظات + خريطة ذهنية + فخ امتحان",
      any(k == "exam-tip" for k in sk) and sum(1 for k in sk if k == "formula") == 2
      and any(s.kind == "worked-example" for s in sb_school.scenes)
      and any("أهداف" in (s.screen_text or "") for s in sb_school.scenes),
      str(sk))
check("خريطة ذهنية → crisp_recap بعناصر فروع حقيقية",
      any(s.kind == "mind-map" and s.tone_preset == "crisp_recap" and s.screen_lines
          for s in sb_school.scenes))
quiz_s = [s for s in sb_school.scenes if s.kind == "quiz"][0]
check("سؤال الثانوية من practice بالخيارات الأربعة الحقيقية",
      quiz_s.options[1] == "3 أمبير" and quiz_s.correct_index == 1)

# ═══ 5) الصدق اللغوي EN/AR (Rule 27) ═══════════════════════════════════════════
print("\n[5] الصدق اللغوي: EN بالحقول الحقيقية فقط — صفر ترجمة مختلقة")
sb_en = build_storyboard(m2y_src, cert_meta, lang="en")
check("lang=en ينجح على درس عناوينه الإنجليزية حقيقية",
      sb_en.title_en == "Financial Impact of Reliability and the Cost of Unreliability")
en_quiz = next(s for s in sb_en.scenes if s.kind == "quiz")
check("سؤال EN بنصه وخياراته الإنجليزية الحقيقية من الملف",
      en_quiz.lang == "en" and en_quiz.options[2] == "Reliability")
ar_only = [s for s in sb_en.scenes if s.lang == "ar"]
check("النصوص العربية-only تبقى عربية مع تحذير صريح (لا ترجمة مختلقة)",
      len(ar_only) > 0 and any("بلا نص إنجليزي حقيقي" in w or "Rule 27" in w
                               for s in ar_only for w in s.warnings_ar),
      str([s.warnings_ar for s in ar_only][:1]))
sb_gl = build_storyboard(glm_src, find_lesson(glm_src, "glm/basics/what-is-stock-market"), lang="en")
check("درس GLM عربي الأجسام: lang=en يعرض الأصل بصدق مع تحذير",
      any("عربية أصلاً" in w for w in sb_gl.warnings_ar)
      and any(s.lang == "ar" and "البورصة" in s.tts_text for s in sb_gl.scenes))
check("مستند المحرر EN يستخدم صوت edge صريح",
      lesson_storyboard_to_editor_project(sb_en, glm_ident)["editor_doc"]["voice"]
      == "en-US-AndrewNeural")

# ═══ 6) مستند المحرر — عقد Wave 8 + الهوية (المخرجان 1+2 معاً) ════════════════
print("\n[6] مستند المحرر اليدوي: عقد AdScene/AdElement + حقن الهوية والنبرات")
project = lesson_storyboard_to_editor_project(sb, ident)
doc = project["editor_doc"]
SCENE_KEYS = {"id", "background", "durationInFrames", "elements", "narration",
              "text", "tone", "transition"}
TEXT_KEYS = {"type", "text", "x", "y", "width", "fontSize", "fontWeight",
             "color", "align", "entrance"}
check("كل مشهد بمفاتيح عقد AdScene (مع tone الجديد) وكل عنصر نص بعقد AdElement",
      all(set(s.keys()) >= {"id", "background", "durationInFrames", "elements"}
          and "tone" in s for s in doc["scenes"]),
      str(doc["scenes"][0].keys()))
check("عناصر النص بعقد AdElement الكامل",
      all(set(t.keys()) >= TEXT_KEYS for s in doc["scenes"]
          for t in s["elements"] if t["type"] == "text"))
intro = doc["scenes"][0]
check("intro يحمل اللوجو الحقيقي + اسم المنصة + عنوان الدرس + الرابط",
      any(e["type"] == "image" and e["src"] == ident.logo_url for e in intro["elements"])
      and any(e.get("text") == "M2Y Education" for e in intro["elements"])
      and any(e.get("text") == "m2y.net" for e in intro["elements"]))
check("مفاتيح المشهد كلها معروفة في normalize الواجهة (لا حقول مقطوعة)",
      set(intro.keys()) <= (SCENE_KEYS | {"backgroundGradient", "transitionSec",
                                          "subtext", "effect", "data", "image",
                                          "bgStyle", "whiteboard"}),
      str(set(intro.keys()) - (SCENE_KEYS | {"backgroundGradient", "transitionSec",
                                             "subtext", "effect", "data", "image",
                                             "bgStyle", "whiteboard"})))
content = next(s for s in doc["scenes"] if s["id"].endswith("_blk02_paragraph"))
check("watermark تلقائي في مشاهد المحتوى (لوجو صغير أسفل)",
      any(e["type"] == "image" and e["y"] >= 1700 and e["width"] <= 140
          for e in content["elements"]))
outro = doc["scenes"][-1]
check("outro: CTA + الرابط الرسمي + إخلاء المسؤولية من brand.json",
      any("اشترك" in str(e.get("text")) for e in outro["elements"])
      and any("m2y.net" in str(e.get("text")) for e in outro["elements"])
      and any("مادة علمية" in str(e.get("text")) for e in outro["elements"]))
check("scene_tones خريطة نبرات محفوظة لكل مشاهد",
      len(project["scene_tones"]) == len(doc["scenes"])
      and project["scene_tones"][intro["id"]] == "confident_intro")
check("ألوان المشاهد من عائلة الهوية المقدسة فقط (bg من brand.json الحقيقي)",
      doc["scenes"][0]["background"] == ident.palette["bg"]
      and content["background"] == ident.palette["bg"]
      and content["backgroundGradient"] == "#0f172a")
# الجولة الكاملة عبر storyboard_from_dict (تعديلات المستخدم → المحرر)
edited = sb.to_dict()
edited["scenes"][2]["tts_text"] = "نص مُعدَّل من المستخدم واقعياً في الواجهة"
edited["scenes"][2]["screen_text"] = "عنوان معدَّل"
sb2 = storyboard_from_dict(edited)
check("storyboard_from_dict يحفظ تعديلات المستخدم",
      sb2.scenes[2].tts_text == "نص مُعدَّل من المستخدم واقعياً في الواجهة")
project2 = lesson_storyboard_to_editor_project(sb2, ident)
check("التعديل يصل للمستند النهائي (نطق + شاشة)", any(
    s["narration"] == "نص مُعدَّل من المستخدم واقعياً في الواجهة"
    for s in project2["editor_doc"]["scenes"]) and any(
    e.get("text") == "عنوان معدَّل"
    for s in project2["editor_doc"]["scenes"] for e in s["elements"]))
check("Storyboard بلا lesson_id مرفوض", _raises(
    lambda: storyboard_from_dict({"scenes": []}), StoryboardError))

# ═══ 7) حراس الصدق ═════════════════════════════════════════════════════════════
print("\n[7] حراس الصدق: وقف الخسارة / ذكاء اصطناعي / دومين مخالف")
from core.lessons.honesty import HonestyError, assert_lessons_honest, guard_scene_texts

v = guard_scene_texts([("راتبهم حسب ضرب وقف الخسارة في السهم", "intro")],
                      brand_id="invist_egx", display_url="invist.m2y.net")
check("GLM: رفض إشارة ضرب وقف الخسارة صراحة", v and any("الوقف" in x for x in v), str(v))
v = guard_scene_texts([("جرّب المنصة على invist.m2y.net", "outro")],
                      brand_id="invist_egx", display_url="invist.m2y.net")
check("GLM: الرابط المعتمد من brand.json مقبول", not v, str(v))
v = guard_scene_texts([("سجّل على invest.m2y.net", "outro")],
                      brand_id="invist_egx", display_url="invist.m2y.net")
check("GLM: دومين مخالف لـ brand.json مرفوض", v and any("غير معتمد" in x for x in v), str(v))
v = guard_scene_texts([("منصة ذكاء اصطناعي متكاملة", "intro")], brand_id="education")
check("M2Y: رفض وعد الذكاء الاصطناعي", bool(v), str(v))
v = guard_scene_texts([("محاكيات حتمية تعمل في المتصفح", "intro")], brand_id="education")
check("M2Y: التسويق كمحركات حتمية مقبول", not v, str(v))
check("براند بلا حارس = رفض صريح", _raises(
    lambda: guard_scene_texts([("نص", "intro")], brand_id="unknown_brand"), HonestyError))
check("assert يمنع التسليم عند المخالفة", _raises(
    lambda: assert_lessons_honest([("ضرب الستوب", "intro")], brand_id="invist_egx",
                                  display_url="invist.m2y.net"), HonestyError))

# ═══ 8) نبرات generate_voiceover — تمرير فعلي بلا GPU (فحص وحدة) ══════════════
print("\n[8] generate_voiceover: تمرير --speed/--cfg-strength/--dialect بلا GPU")
sys.path.insert(0, str(ROOT / "remotion-engine"))
import generate_voiceover as gv  # noqa: E402

check("generate_habibi يقبل معاملات النبرة",
      "speed" in gv.generate_habibi.__code__.co_varnames
      and "cfg_strength" in gv.generate_habibi.__code__.co_varnames
      and "dialect" in gv.generate_habibi.__code__.co_varnames
      and "remove_silence" in gv.generate_habibi.__code__.co_varnames)
check("generate الوحيد يطبق النبرة ويعيد اسمها",
      "tone" in gv.generate.__code__.co_varnames
      and "get_preset" in gv.generate.__code__.co_names)
check("generate_scenes_with_tones موجود لمصنع الدروس",
      hasattr(gv, "generate_scenes_with_tones"))


def _cli_has(gv) -> bool:
    src = Path(gv.__file__).read_text(encoding="utf-8")
    return all(tok in src for tok in ("'--tone'", "'--cfg-strength'", "'--dialect'",
                                      "'--scenes-tones'", "'--nfe-step'",
                                      "'--remove-silence'", "'--speed'"))


check("أعلام CLI الجديدة مكتوبة فعلياً في الملف", _cli_has(gv))
check("لا تحويل صامت: gTTS يرفض السرعة صراحة", _raises(
    lambda: gv.generate("نص", voice="ar", speed=1.1), ValueError))

# ═══ 9) نظافة الكود والهوية (المادة 8 + Rule 61) ══════════════════════════════
print("\n[9] نظافة: صفر أسرار / صفر /home/ صلبة / ألوان مقدسة / SRP ≤ 400")
import re as _re

NEW_FILES = [
    "core/brands/identity.py", "core/lessons/__init__.py", "core/lessons/honesty.py",
    "core/lessons/glm_lessons.py", "core/lessons/catalog.py",
    "core/lessons/scene_types.py", "core/lessons/scenes.py",
    "core/lessons/editor_project.py", "core/lessons/storyboard_builder.py",
    "core/audio/tone_presets.py",
    "backend/routers/lessons.py", "studio-ui/src/components/studio/LessonsStudioPanel.tsx",
    "scripts/test_wave9b_lessons_smoke.py",
]
# أنماط أسرار حقيقية (regex) — تعريف النمط نفسه في الماسح لا يطابق نفسه
_SECRET_RE = [_re.compile(p) for p in (
    r"ghp_[A-Za-z0-9]{20,}", r"sk-[A-Za-z0-9_\-]{20,}", r"AKIA[A-Z0-9]{16}",
    r"api[_-]?key\s*=\s*[\"'][A-Za-z0-9]{16,}", r"Bearer\s+[A-Za-z0-9._-]{20,}")]
for rel in NEW_FILES:
    txt = (ROOT / rel).read_text(encoding="utf-8")
    check(f"لا أسرار في {rel.split('/')[-1]}",
          not any(rx.search(txt) for rx in _SECRET_RE))
home_hits = [rel for rel in NEW_FILES
             if rel != "scripts/test_wave9b_lessons_smoke.py"
             and "/home/meme" in (ROOT / rel).read_text(encoding="utf-8")]
check("صفر مسارات /home/meme صلبة", not home_hits, str(home_hits))
ui_txt = (ROOT / "studio-ui/src/components/studio/LessonsStudioPanel.tsx").read_text(encoding="utf-8")
check("الواجهة بألوان emerald/teal/amber/rose فقط",
      all(c not in ui_txt for c in ("indigo", "violet", "purple", "blue-")))
over = [rel for rel in NEW_FILES
        if rel.endswith(".py") and rel != "scripts/test_wave9b_lessons_smoke.py"
        and len((ROOT / rel).read_text(encoding="utf-8").splitlines()) > 400]
check("SRP: كل ملف Python جديد ≤ 400 سطر", not over,
      str({r: len((ROOT / r).read_text(encoding="utf-8").splitlines()) for r in over}))
server_src = (ROOT / "backend/server.py").read_text(encoding="utf-8")
check("الراوتر مسجل في server.py بجانب walkthrough",
      "from backend.routers.lessons import lessons_router" in server_src
      and "app.include_router(lessons_router)" in server_src)
# استيراد backend/server.py بعد التسجيل (نفس نمط 9A) — سريع بلا تشغيل خادم
try:
    import importlib
    spec = importlib.util.spec_from_file_location("w9b_server_probe", ROOT / "backend/server.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    def _collect_paths(objs):
        found = []
        for obj in objs:
            if hasattr(obj, "path"):
                found.append(obj.path)
            elif hasattr(obj, "routes"):
                found.extend(_collect_paths(obj.routes))
            elif hasattr(obj, "original_router") and hasattr(obj.original_router, "routes"):
                prefix = getattr(obj, "prefix", "") or ""
                found.extend(prefix + p for p in _collect_paths(obj.original_router.routes))
        return found
    routes = _collect_paths(mod.app.routes)
    check("server.py يقلع ويضم راوتر المصنع بكل مساراته",
          all(p in routes for p in ("/api/lessons/catalog/{source_id}",
                                    "/api/lessons/brand-logo/{source_id}",
                                    "/api/lessons/identity/{source_id}",
                                    "/api/lessons/tones",
                                    "/api/lessons/storyboard",
                                    "/api/lessons/open-in-editor")),
          str([p for p in routes if "lessons" in p]))
except Exception as exc:  # pragma: no cover
    check("server.py يقلع ويضم راوتر المصنع", False, f"{type(exc).__name__}: {exc}")

# ═══ الخلاصة ═══════════════════════════════════════════════════════════════════
print(f"\n{'=' * 70}")
print(f"النتيجة: ✓ {PASS} ناجح | ✗ {FAIL} فاشل")
if FAILURES:
    print("الفشل:")
    for f in FAILURES:
        print(f"  - {f}")
print(f"{'=' * 70}")
sys.exit(1 if FAIL else 0)
