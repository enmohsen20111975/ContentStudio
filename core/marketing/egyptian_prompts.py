"""core/marketing/egyptian_prompts.py — عقل الوكالة المصرية (Wave 6 — المخرج 6.1).
================================================================================
الشخصيات الأربع الحقيقية + الكلمات الخواجاتي المحرّمة + الحارس الحتمي
`audit_egyptian_script` + قوالب البرومبتات الأربعة بالعامية المصرية الصارمة:

  1) الاستراتيجي: فكرة واحدة غير مكررة من الذاكرة + الشريحة الدقيقة + الوجع.
  2) حلبة الـ 5 هوكات: زوايا مختلفة وفائز ≤ 9 كلمات وصفر مقدمات.
  3) الكاتب ثنائي الطبقة: كل مشهد بطبقتين — tts_text منطوق لـ Habibi-TTS
     (صفر حروف إنجليزي أو رموز) وscreen_text ضخم 3-5 كلمات + الرقم النظيف.
  4) الناقد القاسي: تقييم من 100 بمحور موزون وJSON صارم.

كل البرومبتات تُلزم النموذج بـ Rule 27: صفر أرقام خارج FACT_PACK، وصفر
«ذكاء اصطناعي/AI» على M2Y، وصفر «وقف الخسارة/ستوب» على GLM.
"""
from __future__ import annotations

import json
import re
from typing import Any, Dict, List, Optional

# ── الشخصيات المصرية الأربع (هوية الصوت والجمهور والوجع) ────────────────────

EGYPTIAN_PERSONAS: Dict[str, Dict[str, Any]] = {
    "ibn_el_balad": {
        "id": "ibn_el_balad",
        "label_ar": "صاحبك الفاهم على القهوة",
        "audience_ar": "شاب مصري 22-40 سنة بيتفرج على البورصة والفلوس، عايز يفهم بسرعة قبل ما يدخل سوق بيتحرك في ثوانٍ",
        "daily_pain_ar": "بيسمع كلام كتير عن الأسهم لكن ماعندوش وقت ولا صبر لتحليل معقد، وخايف يدخل على سهم من غير ما يعرف اللي داخليين بيقولوه",
        "tone_ar": "كلام صاحب لصاحب على القهوة: جمل قصيرة مباشرة، أمثلة من الشارع، صفر تنطير أكاديمي",
        "columns": ["liquidity_radar", "saas_feature"],
        "example_hook_ar": "السهم ده اللي الكل بيتكلم عنه… بص على السيولة قبل ما تدخل",
    },
    "ostaz_shater": {
        "id": "ostaz_shater",
        "label_ar": "المدرس الشاطر الهادي",
        "audience_ar": "طالب ثانوية عامة ووالديه، عايز يفهم الدرس بسرعة بأسلوب بسيط بدون مذاكرة مضغوطة",
        "daily_pain_ar": "بيذاكر ساعات من الكتب التقيلة وبيحس إنه بيحفظ من غير فهم، والوقت قبل الامتحان ضيق جداً",
        "tone_ar": "نبرة مدرس هادي واثق بيشرح بمثال من البيت والحارة، يطمن الطالب ويبسّط أصعب نقطة",
        "columns": ["school_trap"],
        "example_hook_ar": "أغلب الطلبة بيغلطوا في السؤال ده… والغلطة بسيطة جداً",
    },
    "mohandes_mawqe3": {
        "id": "mohandes_mawqe3",
        "label_ar": "مهندس الموقع العملي",
        "audience_ar": "طالب/مهندس كهرباء ومتحكمات عايز يطبق PLC وSPICE وLogic بأيده قبل معمله",
        "daily_pain_ar": "نظري الكلية بعيد عن المعمل، والبرامج الثقيلة مش متاحة، وعايز يحس بنفس تجربة الجهاز الحقيقي",
        "tone_ar": "نبرة مهندس عملي: خطوة بخطوة، رقم الحقل واسم الإشارة، صفر كلام نظري زايد",
        "columns": ["simulator_ad"],
        "example_hook_ar": "جرب الدايرة دي على المتصفح قبل معمل الغد… هتفرق معاك",
    },
    "coach_interview": {
        "id": "coach_interview",
        "label_ar": "المدير اللي بيمتحنك في الإنترفيو",
        "audience_ar": "مهندس صيانة ومشاريع بيستعد لشهادات CMRP وPMP وSix Sigma وإنترفيو حقيقي",
        "daily_pain_ar": "بيذاكر آلاف صفحات المناهج ومش عارف الأسئلة بتيجي إزاي، وخايف يروح الامتحان من غير اختبار حقيقي",
        "tone_ar": "نبرة مدير صارم عادل: سؤال مباشر، تخطئة صريحة، وشرح قصير للإجابة الصح",
        "columns": ["cert_quiz"],
        "example_hook_ar": "سؤال الـ CMRP ده بيرسب 7 من كل 10… جاوب قبل ما تشوف الإجابة",
    },
}

PERSONA_BY_COLUMN: Dict[str, str] = {
    "liquidity_radar": "ibn_el_balad",
    "saas_feature": "ibn_el_balad",
    "school_trap": "ostaz_shater",
    "simulator_ad": "mohandes_mawqe3",
    "cert_quiz": "coach_interview",
}

# ── الكلمات الخواجاتي/الفصحى المحرّمة (تقتل الطابع المصري فوراً) ────────────

BANNED_CLICHES = [
    "أهلاً بكم", "مرحباً", "في هذا الفيديو", "نقدم لكم", "اكتشف الآن",
    "الحل الأمثل", "يُتيح لك", "بناءً على ذلك", "استكشف الآن", "ثوري",
    "غير مسبوق", "مرحبا بكم",
]

_ENGLISH_RE = re.compile(r"[A-Za-z]")
_AI_RE = re.compile(r"ذكاء\s?اصطناعي|\bAI\b|ChatGPT|الذكاء\s?الاصطناعي", re.IGNORECASE)
_STOPLOSS_RE = re.compile(r"وقف\s?الخسارة|الستوب|استوب|ستوب\s?لوس|stop\s?loss", re.IGNORECASE)
_DIGITS_RE = re.compile(r"\d+(?:[.,]\d+)?")

VISUAL_TYPES = ("hook_punch", "pain_contrast", "live_product_demo",
                "proof_card", "quiz_countdown", "cta_endcard")


def _collect_text(script_obj: Any, depth: int = 0) -> str:
    """يجمّع كل النصوص من كائن السكريبت للفحص الحتمي."""
    if depth > 6 or script_obj is None:
        return ""
    if isinstance(script_obj, str):
        return script_obj
    if isinstance(script_obj, dict):
        return " ".join(_collect_text(v, depth + 1) for v in script_obj.values())
    if isinstance(script_obj, (list, tuple)):
        return " ".join(_collect_text(v, depth + 1) for v in script_obj)
    return str(script_obj)


def audit_egyptian_script(script_obj: Any, brand: str,
                          fact_pack: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """الحارس الحتمي للهوية والصدق (Rule 27) — يرفض تلقائياً:
      1) أي عبارة خواجاتي من BANNED_CLICHES.
      2) حروف إنجليزية/رموز داخل tts_text (الطبقة المنطوقة فقط — screen_text
         مسموح فيه الرمز النظيف مثل EGX30 أو CMRP).
      3) ذكر «ذكاء اصطناعي/AI» نهائياً على M2Y Education.
      4) ذكر وقف الخسارة/الستوب نهائياً على GLMinvestment.
      5) أي رقم خارج Fact Pack على GLM.
    يعيد {ok, violations_ar, banned_found} — صمت عند النجاح (بلا زيت على الحطب)."""
    brand = str(brand or "m2y").lower()
    violations: List[str] = []
    full_text = _collect_text(script_obj)

    for phrase in BANNED_CLICHES:
        if phrase in full_text:
            violations.append(f"عبارة خواجاتي محرّمة: «{phrase}»")

    scenes = script_obj.get("scenes") if isinstance(script_obj, dict) else None
    for i, sc in enumerate(scenes or [], start=1):
        tts = str(sc.get("tts_text") or "")
        if _ENGLISH_RE.search(tts):
            violations.append(f"مشهد {i}: حروف إنجليزية في tts_text (المفروض مصري منطوق بالحروف)")
        if any(ch in tts for ch in ("%", "+", "#", "@", "&")):
            violations.append(f"مشهد {i}: رموز غير منطوقة في tts_text")

    if brand == "m2y":
        if _AI_RE.search(full_text):
            violations.append("ذكر «ذكاء اصطناعي/AI» ممنوع نهائياً على M2Y Education (حراس الصدق)")
    else:  # glm
        if _STOPLOSS_RE.search(full_text):
            violations.append("ذكر وقف الخسارة/الستوب ممنوع نهائياً على GLMinvestment (حراس الصدق)")
        if fact_pack:
            pack_text = json.dumps(fact_pack, ensure_ascii=False)
            for num in _DIGITS_RE.findall(full_text):
                clean = num.replace(",", ".")
                if clean not in pack_text:
                    violations.append(f"رقم خارج Fact Pack: «{num}» (Rule 27 — صفر اختلاق)")
        else:
            for num in _DIGITS_RE.findall(full_text):
                violations.append(f"رقم «{num}» بلا Fact Pack متاح — ممنوع (Rule 27)")

    return {"ok": not violations, "violations_ar": violations,
            "banned_found": [p for p in BANNED_CLICHES if p in full_text]}


# ── قوالب البرومبتات الأربعة (عامية مصرية صارمة) ────────────────────────────

def _persona_block(persona: Dict[str, Any]) -> str:
    return (
        f"الشخصية: «{persona['label_ar']}»\n"
        f"- الجمهور: {persona['audience_ar']}\n"
        f"- الوجع اليومي: {persona['daily_pain_ar']}\n"
        f"- نبرة الحديث: {persona['tone_ar']}\n"
        f"- مثال على الهوك الطبيعي: {persona['example_hook_ar']}"
    )


_STRICT_RULES = (
    "قواعد غير قابلة للنقاش:\n"
    "1) عامية مصرية شوارع طبيعية — ممنوع أي كلمة فصحى أو خواجاتي مثل: "
    + "، ".join(BANNED_CLICHES) + ".\n"
    "2) صفر أرقام غير موجودة حرفياً في FACT_PACK — ولا رقم على M2Y أصلاً إلا من مصدر المشروع.\n"
    "3) على M2Y: ممنوع نهائياً ذكر «ذكاء اصطناعي» أو AI — المنصة محاكاة وتفاعل فقط.\n"
    "4) على GLM: ممنوع نهائياً ذكر وقف الخسارة أو الستوب، والرابط الوحيد invest.m2y.net.\n"
    "5) ردّك JSON واحد صالح فقط — بلا شرح وبلا علامات ```.\n"
)


def build_strategist_prompt(facts: Dict[str, Any], memory: List[Dict[str, Any]],
                            cairo_now: str, brand: str,
                            persona: Dict[str, Any]) -> List[Dict[str, str]]:
    """(1) الاستراتيجي: فكرة واحدة فقط غير مكررة من الذاكرة + الشريحة الدقيقة."""
    recent = [
        f"- {m.get('date', '')} | {m.get('column', '')} | {m.get('topic_key', '')} | {m.get('winning_hook', '')}"
        for m in (memory or [])[:30]
    ] or ["- (الذاكرة فاضية — أول فيديو)"]
    persona_cols = " أو ".join(persona["columns"])
    system = (
        "أنت الاستراتيجي الإبداعي في وكالة إعلانات مصرية، بتشتغل على فيديو واحد متقن مش كمية.\n"
        + _STRICT_RULES
        + "مهمتك: اختار فكرة واحدة بس، غير مكررة من الذاكرة، تلمس الوجع اليومي بتاع الشريحة المصرية بالظبط."
    )
    user = (
        f"التوقيت الحالي بالقاهرة: {cairo_now}\n"
        f"البراند: {brand} | الأعمدة المسموحة للشخصية: {persona_cols}\n"
        + _persona_block(persona)
        + "\n\nالذاكرة التسويقية (ممنوع تكرار أي سهم/سؤال/محاكي/هوك منها):\n" + "\n".join(recent)
        + "\n\nالحقائق المتاحة (FACT_PACK — المرجع الوحيد للأرقام):\n"
        + json.dumps(facts or {}, ensure_ascii=False)[:2500]
        + '\n\nأعد JSON بالشكل: {"topic_key": "مفتاح قصير لاتيني للفكرة", '
          '"column": "أحد الأعمدة المسموحة", "title_ar": "عنوان واقعي مصري", '
          '"brief": "٣ جمل: الفكرة والوجع والزاوية", "why_now_ar": "ليه دلوقتي بالظبط"}'
    )
    return [{"role": "system", "content": system}, {"role": "user", "content": user}]


def build_hook_arena_prompt(brief: str, persona: Dict[str, Any]) -> List[Dict[str, str]]:
    """(2) حلبة الـ 5 هوكات: زوايا مختلفة + فائز ≤ 9 كلمات وصفر مقدمات."""
    system = (
        "أنت كاتب هوكات في وكالة إعلانات مصرية — أول ثانيتين حياة أو موت للفيديو.\n"
        + _STRICT_RULES
        + "مهمتك: اكتب 5 هوكات مختلفة الزوايا تماماً، واختار الفائز. الهوك ممنوع يبدأ بمقدمة "
          "أو تحية — يدخل في اللحم على طول، وأقصى حد 9 كلمات."
    )
    user = (
        "الفكرة المعتمدة من الاستراتيجي:\n" + brief[:800]
        + "\n\n" + _persona_block(persona)
        + "\n\nالزوايا الخمسة الإلزامية: (1) غلطة شائعة (2) فلوس ووقت (3) تحدّي سريع "
          "(4) موقف واقعي من الشارع (5) فضول صادم.\n"
        + 'أعد JSON: {"hooks": [{"index": 1, "angle_ar": "غلطة شائعة", "text": "..."} ×5], '
          '"winner_index": رقم الأقوى, "why_winner_ar": "سبب واحد قصير"}'
    )
    return [{"role": "system", "content": system}, {"role": "user", "content": user}]


def build_dual_layer_copywriter_prompt(brief: str, winning_hook: str, facts: Dict[str, Any],
                                       persona: Dict[str, Any],
                                       issues_ar: Optional[List[str]] = None) -> List[Dict[str, str]]:
    """(3) الكاتب ثنائي الطبقة: 4 ضربات hook→pain→live_proof→cta بكل مشهد طبقتين."""
    system = (
        "أنت كاتب سكريبتات الإعلانات المصرية — بتكتب طبقتين منفصلتين لكل مشهد.\n"
        + _STRICT_RULES
        + "طبقة الصوت tts_text: عامية منطوقة طبيعية لـ Habibi-TTS — جمل 5-9 كلمات، "
          "الكلمات كما تُنطق (دايرة/تلاتة/دلوقتي/ببلاش/عشان)، وصفر حروف إنجليزي أو رموز، "
          "والأرقام بالحروف المصرية (تلاتة مش 3).\n"
        "طبقة الشاشة screen_text: من 3 لـ 5 كلمات ضخمة بس + الرقم/الرمز النظيف "
        "(مثل EGX30 +1.4% أو CMRP) — الرقم لازم يكون موجود حرفياً في FACT_PACK.\n"
        "أربعة مشاهد بالترتيب: hook → pain → live_proof → cta."
    )
    issues = ""
    if issues_ar:
        issues = "\n\nعيوب الناقد اللي لازم تصلحها كلها في النسخة الجديدة:\n- " + "\n- ".join(issues_ar[:8])
    user = (
        "الفكرة:\n" + brief[:800]
        + "\n\nالهوك الفائز (استخدمه حرفياً في أول مشهد):\n" + winning_hook[:200]
        + "\n\n" + _persona_block(persona)
        + "\n\nFACT_PACK:\n" + json.dumps(facts or {}, ensure_ascii=False)[:1800]
        + issues
        + '\n\nأعد JSON: {"scenes": [{"beat": "hook|pain|live_proof|cta", '
          '"visual_type": "hook_punch|pain_contrast|live_product_demo|proof_card|quiz_countdown|cta_endcard", '
          '"tts_text": "الجملة المنطوقة", "screen_text": "٣-٥ كلمات + الرقم النظيف", '
          '"subtext_ar": "سطر ثانوي اختياري"} ×4]}'
    )
    return [{"role": "system", "content": system}, {"role": "user", "content": user}]


def build_critic_prompt(script_obj: Dict[str, Any], brief: str,
                        brand: str) -> List[Dict[str, str]]:
    """(4) الناقد المصري القاسي: تقييم من 100 بمحور موزون + قائمة عيوب."""
    system = (
        "أنت الناقد القاسي في وكالة إعلانات مصرية — رصين ومالك، بيرفض أي سكريبت سطحي.\n"
        "تقييمك من 100 كده بالظبط: لهجة الشارع المصري 25 + قوة أول ثانيتين 20 + "
        "الصدق وعدم الوعود الفاضية 25 + سلاسة النطق بالصوت 15 + وحدة الفكرة والـ CTA 15.\n"
        "المعيار: 85 فأعلى يعدّي. اكتب العيوب بالعامية وبالتحديد — مش كلام عام.\n"
        + _STRICT_RULES
    )
    user = (
        f"البراند: {brand}\nالفكرة:\n{brief[:500]}\n\nالسكريبت المرشّح:\n"
        + json.dumps(script_obj, ensure_ascii=False)[:2500]
        + '\n\nأعد JSON: {"score": رقم من 100, "breakdown": {"dialect": 0-25, '
          '"hook_power": 0-20, "honesty": 0-25, "speech_flow": 0-15, "unity_cta": 0-15}, '
          '"issues_ar": ["عيب محدد ×عدد"], "passed": true/false}'
    )
    return [{"role": "system", "content": system}, {"role": "user", "content": user}]


def persona_for_column(column: str) -> Dict[str, Any]:
    """الشخصية المرتبطة بالعمود — والافتراضي صاحب القهوة (بلا تخمين غريب)."""
    pid = PERSONA_BY_COLUMN.get(str(column or ""), "ibn_el_balad")
    return EGYPTIAN_PERSONAS[pid]


if __name__ == "__main__":
    demo = {"scenes": [{"tts_text": "أهلاً بكم في الفيديو ده", "screen_text": "EGX30 +1.4%"}]}
    print(json.dumps(audit_egyptian_script(demo, "glm", fact_pack={"egx30": "+1.4%"}),
                     ensure_ascii=False, indent=2))
