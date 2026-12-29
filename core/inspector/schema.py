"""schema.py — عقد `ScreenBlueprint` الموحّد + أدوات التحليل المشتركة (Wave 9A).
================================================================================
المخرج 1 من Wave 9A: مستكشف الشاشات الحتمي (0 VRAM / قراءة فقط).

قواعد ملزمة:
- **Rule 27 (صفر بيانات مختلقة):** كل نص أو selector داخل هذا العقد مستخرَج فعلياً
  من ملفات المشروع المقروءة — ما لم يُعثر عليه لا يُخترع؛ الحقول تبقى فارغة
  مع `note_ar` صادق بدل التزييف.
- **Rule 28 (لا تكرار):** أدوات التحليل المشتركة (نصوص عربية / عناصر تفاعلية /
  سمات بصرية) موجودة هنا حصراً ويستخدمها المحوّلان (glm + m2y_edu) — لا نسخة ثانية.
- **قراءة فقط:** لا شيء في هذا الملف يكتب خارج مجلد المخرجات.
"""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field
from typing import Any, Dict, List, Optional

# أنواع معتمدة حصراً (أي قيمة أخرى = رفض صريح)
KINDS = ("spa_view", "app_route", "simulator", "calculator")
CONTROL_ROLES = ("button", "link", "input", "slider", "select", "tab", "card")
ACTION_TYPES = ("click", "hover", "fill", "scroll", "none")
VISUAL_FEATURES = ("chart", "canvas", "svg", "table", "form", "cards")

ARABIC_RE = re.compile(r"[\u0600-\u06FF]")

# سمات بصرية حقيقية تُكشف من الكود الفعلي (لا تخمين): توكنز موجودة في المصدر
_VISUAL_TOKENS: Dict[str, tuple] = {
    "chart": ("recharts", "Chart>", "LineChart", "BarChart", "AreaChart", "PieChart", "ChartCard"),
    "canvas": ("<canvas", "canvasRef", "useCanvas", "Canvas>", "getContext("),
    "svg": ("<svg", "svg xmlns", "viewBox="),
    "table": ("<table", "<thead", "DataTable", "TableBody"),
    "form": ("<form", "<input", "<select", "<textarea", "useForm("),
    "cards": ("Card>", "CardTitle", "className=\"card", "grid-cols"),
}

# أنماط عناصر تفاعلية حقيقية من JSX/TSX — كل selector_hint مشتق من قيمة موجودة فعلاً
_ARIA_LABEL_RE = re.compile(r"aria-label=\{?[\"']([^\"'][^\"']{1,80})[\"']")
_ARIA_T_RE = re.compile(r"aria-label=\{\s*t\(\s*[\"']([\w.]{2,80})[\"']\s*\)\s*\}")
_PLACEHOLDER_RE = re.compile(r"placeholder=\{?[\"']([^\"']{1,80})[\"']")
_JSX_TEXT_RE = re.compile(r">\s*([\u0600-\u06FF][\u0600-\u06FF\s\d.,:؛،%-]{2,60})\s*<")
_BUTTON_HAS_TEXT_RE = re.compile(r"(?:button|Button)[^\n]{0,120}?has-text\([\"']([^\"']{1,60})[\"']")
# كتلة زر حقيقية من JSX — النص داخلها أصل أقوى من تخمين الكلمات المفتاحية
# (span حتى </button> الأول: الأزرار الحقيقية فيها `=>` داخل onClick وأسطر كثيرة)
_BUTTON_BLOCK_RE = re.compile(r"<button\b(?:(?!</button>).)*</button>", re.S)
_T_EXPR_RE = re.compile(r"\bt\(\s*[\"']([\w.]{2,80})[\"']\s*\)")
_MAX_CONTROL_LABEL = 60


@dataclass
class InteractiveControl:
    """عنصر تفاعلي مُستخرَج فعلياً من الكود — selector_hint فارغ إن لم يوجد نص حقيقي."""
    role: str
    label: str
    selector_hint: str
    action_type: str
    source_file: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class ScreenBlueprint:
    """عقد موحّد لشاشة واحدة مكتشفة من الكود — مصدر الحقيقة الواحد للـ planner."""
    source_id: str
    brand_id: str
    screen_id: str
    title_ar: str
    route_or_hash: str
    kind: str
    visible_texts_ar: List[str] = field(default_factory=list)
    interactive_controls: List[InteractiveControl] = field(default_factory=list)
    visual_features: List[str] = field(default_factory=list)
    source_files: List[str] = field(default_factory=list)
    note_ar: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return {
            "source_id": self.source_id, "brand_id": self.brand_id,
            "screen_id": self.screen_id, "title_ar": self.title_ar,
            "route_or_hash": self.route_or_hash, "kind": self.kind,
            "visible_texts_ar": list(self.visible_texts_ar),
            "interactive_controls": [c.to_dict() for c in self.interactive_controls],
            "visual_features": list(self.visual_features),
            "source_files": list(self.source_files),
            "note_ar": self.note_ar,
        }


def validate_blueprint(bp: ScreenBlueprint) -> str:
    """تحقق صريح من العقد — يعيد رسالة خطأ عربية أو سلسلة فارغة عند السلامة."""
    if not bp.source_id or not bp.screen_id:
        return "Blueprint بلا source_id أو screen_id — الاكتشاف غير صالح"
    if not bp.title_ar.strip():
        return f"الشاشة «{bp.screen_id}» بلا عنوان — حتى عنوان الكود الحرفي مطلوب (Rule 27)"
    if bp.kind not in KINDS:
        return f"الشاشة «{bp.screen_id}»: kind غير معروف «{bp.kind}» — المسموح: {KINDS}"
    for c in bp.interactive_controls:
        if c.role not in CONTROL_ROLES:
            return f"الشاشة «{bp.screen_id}»: دور عنصر غير معروف «{c.role}»"
        if c.action_type not in ACTION_TYPES:
            return f"الشاشة «{bp.screen_id}»: action_type غير معروف «{c.action_type}»"
    for f in bp.visual_features:
        if f not in VISUAL_FEATURES:
            return f"الشاشة «{bp.screen_id}»: سمة بصرية غير معروفة «{f}»"
    return ""


# ── أدوات التحليل المشتركة (Rule 28 — نسخة واحدة يستخدمها المحوّلان) ────────

# عناوين مرفوضة حصراً: رسائل خطأ/حالة فارغة/أزرار — وردت فعلياً كأول نص عربي
# في ملفات المشروعين (فحص e87ebcc الحي) فصارت هنا لمنع التقاطها كعنوان شاشة.
_BAD_TITLE_TOKENS = (
    "غير معروفة", "غير معروف", "غير موجود", "غير صالحة", "غير متاح",
    "غير متوفرة", "غير صالح", "نظام فارغ", "حاول مرة", "خطأ في", "فشل في",
    "إجمالي", "النتيجة النهائية", "غير مكتمل", "مطلوب", "أدخل",
)
_TEMPLATE_EXPR_RE = re.compile(r"\$\{|\{[^{}]{1,80}\}")
# شكل مسار تقني بحروف لاتينية حصراً (\w يلتقط العربية فلا يُستخدم هنا)
_ROUTE_LOOKING_RE = re.compile(r"^/?[A-Za-z0-9_\[\]().@/-]+$")
_TITLE_SUFFIX_RE = re.compile(
    r"\s*[|—–-]\s*(?:M2Y\s*Education|محاكيات\s*M2Y\s*الهندسية)\s*$", re.I)


def strip_title_suffix(title: str) -> str:
    """إسقاط لاحقة العلامة الحقيقية «| M2Y Education» من metadata.title الفعلي."""
    return _TITLE_SUFFIX_RE.sub("", (title or "").strip()).strip()


def is_clean_title_ar(text: str) -> bool:
    """عنوان شاشة مقبول؟ عربي، بلا رسائل خطأ/حالة، بلا تعابير `${}` أو `{var}`،
    وبلا شكل مسار تقني — الأداة الحارسة الوحيدة للعناوين (Rule 27)."""
    t = (text or "").strip()
    if not ARABIC_RE.search(t) or len(t) < 5:
        return False
    if any(bad in t for bad in _BAD_TITLE_TOKENS):
        return False
    if _TEMPLATE_EXPR_RE.search(t):
        return False
    if _ROUTE_LOOKING_RE.fullmatch(t) and not ARABIC_RE.search(
            _ROUTE_LOOKING_RE.sub("", t) or ""):
        return False
    if t.startswith(("زر ", "زر\"", "زر'", "العنوان (", "بالإضافة", "تم ", "جارٍ ")):
        return False  # «العنوان (عربي)» = تسمية حقل نموذج في admin (فحص الحي) لا عنوان
    return True


def extract_arabic_literals(source_text: str, limit: int = 12) -> List[str]:
    """النصوص العربية الحرفية الموجودة فعلاً في ملف مصدر — بلا ترتيب مختلق."""
    seen: List[str] = []
    for m in re.finditer(r"[\"'`]([\u0600-\u06FF][\u0600-\u06FF\s\d.,:؛،!؟()%-]{2,120})[\"'`]", source_text or ""):
        t = m.group(1).strip()
        if len(t) >= 3 and t not in seen:
            seen.append(t)
        if len(seen) >= limit:
            break
    return seen


def parse_interactive_controls(tsx_text: str, source_file: str = "",
                               limit: int = 8,
                               t_labels: Optional[Dict[str, str]] = None) -> List[InteractiveControl]:
    """عناصر تفاعلية حقيقية من كود الواجهة — الـ label وselector من الكود حصراً.
    `t_labels` خريطة اختيارية مفتاح-i18n ← نص عربي حقيقي (من messages/ar.json في
    المحوّل نفسه) لحل تعابير `{t('section.key')}` داخل الأزرار والـ aria-label.
    selector_hint يستخدم محرك `text=` في Playwright فقط عند وجود نص حقيقي مُستخرَج."""
    controls: List[InteractiveControl] = []
    seen: set = set()
    labels = t_labels or {}

    def _add(role: str, label: str, action: str) -> None:
        clean = label.strip()[:_MAX_CONTROL_LABEL]
        if not clean or clean in seen or not ARABIC_RE.search(clean):
            return  # بلا نص عربي حقيقي → لا عنصر مُختلق
        seen.add(clean)
        controls.append(InteractiveControl(
            role=role, label=clean,
            selector_hint=f'button:has-text("{clean}")' if role == "button" else "",
            action_type=action, source_file=source_file))
        if len(controls) >= limit:
            return

    def _t_key_label(key: str) -> str:
        return (labels.get(key) or "").strip()

    for m in _ARIA_LABEL_RE.finditer(tsx_text or ""):
        _add("button", m.group(1), "click")
        if len(controls) >= limit:
            break
    for m in _ARIA_T_RE.finditer(tsx_text or ""):
        _add("button", _t_key_label(m.group(1)), "click")
        if len(controls) >= limit:
            break
    for m in _BUTTON_BLOCK_RE.finditer(tsx_text or ""):
        if len(controls) >= limit:
            break
        block = m.group(0)
        resolved = next((lbl for lbl in (_t_key_label(tm.group(1))
                                         for tm in _T_EXPR_RE.finditer(block)) if lbl), "")
        if resolved:
            _add("button", resolved, "click")
            continue
        lit = _JSX_TEXT_RE.search(block)
        if lit:  # نص عربي حرفي داخل زر فعلي — أصل من الكود لا تخمين
            _add("button", lit.group(1).strip(), "click")
    for m in _BUTTON_HAS_TEXT_RE.finditer(tsx_text or ""):
        _add("button", m.group(1), "click")
        if len(controls) >= limit:
            break
    for m in _PLACEHOLDER_RE.finditer(tsx_text or ""):
        if len(controls) >= limit:
            break
        _add("input", m.group(1), "fill")
    for m in _JSX_TEXT_RE.finditer(tsx_text or ""):
        if len(controls) >= limit:
            break
        txt = m.group(1).strip()
        if any(k in txt for k in ("جديد", "حفظ", "إضافة", "عرض", "تحليل", "بحث", "فلتر", "طباعة", "تصدير", "ابدأ", "افتح", "شاهد", "جرّب", "تحديث", "تشغيل", "إيقاف", "مقارنة")):
            _add("button", txt, "click")
    return controls


def detect_visual_features(sources_text: str) -> List[str]:
    """سمات بصرية موجودة فعلاً في الكود — توكنز حقيقية فقط، ترتيب ثابت."""
    feats: List[str] = []
    for name in ("chart", "canvas", "svg", "table", "form", "cards"):
        for tok in _VISUAL_TOKENS[name]:
            if tok in (sources_text or ""):
                feats.append(name)
                break
    return feats


def blueprint_from_dict(d: Dict[str, Any]) -> ScreenBlueprint:
    """إعادة بناء العقد من JSON (تُستخدم للـ planner والاختبارات) — فشل صريح عند خرق العقد."""
    controls = [InteractiveControl(**{k: c.get(k, "") for k in
                                      ("role", "label", "selector_hint", "action_type", "source_file")})
                for c in (d.get("interactive_controls") or []) if isinstance(c, dict)]
    bp = ScreenBlueprint(
        source_id=str(d.get("source_id") or ""), brand_id=str(d.get("brand_id") or ""),
        screen_id=str(d.get("screen_id") or ""), title_ar=str(d.get("title_ar") or ""),
        route_or_hash=str(d.get("route_or_hash") or ""), kind=str(d.get("kind") or ""),
        visible_texts_ar=[str(t) for t in (d.get("visible_texts_ar") or [])],
        interactive_controls=controls,
        visual_features=[str(f) for f in (d.get("visual_features") or [])],
        source_files=[str(f) for f in (d.get("source_files") or [])],
        note_ar=str(d.get("note_ar") or ""))
    err = validate_blueprint(bp)
    if err:
        raise ValueError(f"Blueprint غير صالح: {err}")
    return bp
