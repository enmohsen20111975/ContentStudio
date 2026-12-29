"""_wave9_fixtures.py — fixtures مشتركة لاختبارات Wave 9B/9C (Rule 28 — نسخة واحدة).
================================================================================
بنى الملفات هنا مطابقة حرفياً لبنية المشروعين الفعلية (M2Y + GLM) — تستوردها
اختبارات المصنع مباشرة بلا تكرار ولا تشغيل أي حزمة فحوص عند الاستيراد.
"""
from __future__ import annotations

import json
from pathlib import Path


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
