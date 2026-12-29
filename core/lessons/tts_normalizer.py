r"""tts_normalizer.py — مطبّع النطق العربي والرموز الرياضية (Wave 9C — المخرج 1).
================================================================================
ينظّف نص النطق (tts_text) فقط: يفكّ قوائم Python، وينظّف Markdown/LaTeX، ويحوّل
الرموز الرياضية والوحدات إلى كلام سلس يقرؤه محرك الصوت العربي دون كسر:
  \\frac{a}{b} → «a على b» · \\Omega/Ω → «أوم» · \\mu → «مايكرو» · R_1 → «آر واحد»
  R_{\text{توالي}} → «آر توالي» · ×/\cdot → «في» · = → «بيساوي»
  10^{-3} → «عشرة أس سالب تلاتة» · V→فولت · A→أمبير · W→واط · Hz→هرتز

**screen_text لا يمر هنا إطلاقاً** — رموزه الرياضية تبقى كما هي على الشاشة.
(القيم الحرفية من تكليف Wave 9C — Rule 27: بلا اختراع، والإنجليزية لها جدولها).
"""
from __future__ import annotations

import re
from typing import Any

# ── الجداول الحرفية (عربي / إنجليزي) ─────────────────────────────────────────

_NUM_AR = {0: "صفر", 1: "واحد", 2: "اتنين", 3: "تلاتة", 4: "أربعة", 5: "خمسة",
           6: "ستة", 7: "سبعة", 8: "تمانية", 9: "تسعة", 10: "عشرة", 11: "حداشر",
           12: "اتناشر", 13: "تلتاشر", 14: "اربعتاشر", 15: "خمستاشر", 16: "ستاشر",
           17: "سبعتاشر", 18: "تمنتاشر", 19: "تسعتاشر", 20: "عشرين", 30: "تلاتين",
           40: "أربعين", 50: "خمسين", 60: "ستين", 70: "سبعين", 80: "تمانين",
           90: "تسعين", 100: "مية", 200: "ميتين", 300: "تلاتمية", 400: "أربعمية",
           500: "خمسمية", 600: "ستمية", 700: "سبعمية", 800: "تمانمية", 900: "تسعمية",
           1000: "الف"}

_GREEK_AR = {"alpha": "ألفا", "beta": "بيتا", "gamma": "جاما", "delta": "دلتا",
             "Delta": "دلتا", "epsilon": "إبسيلون", "theta": "ثيتا", "lambda": "لامدا",
             "mu": "مايكرو", "pi": "باي", "rho": "رو", "sigma": "سيجما",
             "phi": "فاى", "omega": "أوميغا", "Omega": "أوم"}

_SYMBOL_AR = {"R": "آر", "V": "في", "I": "أي", "Q": "كيو", "P": "بي", "C": "سي",
              "F": "إف", "W": "دبليو", "H": "إتش", "t": "تي", "T": "تي", "m": "إم",
              "E": "إي", "U": "يو", "L": "إل", "N": "إن", "S": "إس", "G": "جي"}

_UNITS_ALWAYS_AR = [("kΩ", "كيلو أوم"), ("kHz", "كيلو هرتز"), ("Hz", "هرتز"),
                    ("Ω", "أوم"), ("°C", "درجة مئوية")]
# وحدات تُنطق فقط بعد رقم — حتى لا يتحول رمز المساحة A أو الجهد V المستقل:
_UNITS_AFTER_DIGIT_AR = [("kV", "كيلو فولت"), ("kW", "كيلو واط"),
                         ("mA", "ملي أمبير"), ("mV", "ملي فولت"),
                         ("V", "فولت"), ("A", "أمبير"), ("W", "واط")]

_UNITS_ALWAYS_EN = [("Ω", "ohms"), ("Hz", "hertz"), ("°C", "degrees celsius")]

_LUT = {
    "ar": {"frac": "على", "times": "في", "equals": "بيساوي", "approx": "قرابت",
           "propto": "يتناسب مع", "plus": "زايد", "minus": "ناقص", "sqrt": "جذر",
           "exp": "أس", "neg": "سالب", "percent": "بالمئة", "deg": "درجة"},
    "en": {"frac": "over", "times": "times", "equals": "equals", "approx": "about",
           "propto": "proportional to", "plus": "plus", "minus": "minus",
           "sqrt": "square root of", "exp": "to the power", "neg": "minus",
           "percent": "percent", "deg": "degrees"},
}

_AR_TOKEN = r"(?<![A-Za-z\u0600-\u06FF])"
_NO_TOKEN = r"(?![A-Za-z\u0600-\u06FF])"


def join_value(value: Any) -> str:
    """دمج قيمة قد تكون list/str إلى نص واحد سلس — للعرض على الشاشة بلا تحويل رموز.
    العناصر تفصل بعلامة توقف «. » حرفياً من التكليف."""
    if isinstance(value, (list, tuple)):
        parts = [str(x).strip() for x in value if str(x).strip()]
        return ". ".join(parts)
    return str(value or "").strip()


def _num_ar_words(n: int) -> str:
    """رقم صحيح (0..1000) إلى كلمة مصرية واضحة — الأكبر يبقى رقماً للنطق."""
    neg = n < 0
    n = abs(int(n))
    if n in _NUM_AR:
        w = _NUM_AR[n]
    elif 21 <= n <= 99:                      # 25 → «خمسة وعشرين»
        u, tens = n % 10, (n // 10) * 10
        w = f"{_NUM_AR.get(u, '')} و{_NUM_AR[tens]}"
    elif 101 <= n <= 999:                    # 250 → «ميتين وخمسين»
        h, rest = (n // 100) * 100, n % 100
        w = _NUM_AR.get(h, str(n)) + (f" و{_num_ar_words(rest)}" if rest else "")
    else:
        w = str(n)
    return ("" if not neg else "سالب ") + w


def _take_group(s: str, i: int):
    """محتوى المجموعة {…} المتوازنة بدءاً من الموضع i — (المحتوى, الموضع التالي)."""
    if i >= len(s) or s[i] != "{":
        return None, i
    depth = 0
    for j in range(i, len(s)):
        if s[j] == "{":
            depth += 1
        elif s[j] == "}":
            depth -= 1
            if depth == 0:
                return s[i + 1:j], j + 1
    return None, i


def _latex_to_words(s: str, L: dict) -> str:
    """تفكيك LaTeX المتوازن إلى كلام — تكراري للكسور المتداخلة.
    أوامر المعاملات تُستبدل بـ placeholders فريدة أولاً كي لا تلتهمها قاعدة
    الحروف اليونانية، وتُفكّ placeholders في _clean_latex."""
    s = re.sub(r"\\(?:text|mathrm|operatorname|mathbf)\{([^{}]*)\}", r"\1", s)
    for cmd, key in (("\\times", "times"), ("\\cdot", "times"),
                     ("\\approx", "approx"), ("\\propto", "propto")):
        s = s.replace(cmd, f" @@{key}@@ ")
    s = s.strip()
    for head in ("\\dfrac", "\\tfrac", "\\frac"):
        while head in s:
            idx = s.find(head)
            i = idx + len(head)
            a, j = _take_group(s, i)
            if a is None:
                break
            b, k = _take_group(s, j)
            if b is None:
                break
            s = (s[:idx] + f"{_latex_to_words(a, L)} {L['frac']} "
                 f"{_latex_to_words(b, L)}" + s[k:])
    while "\\sqrt" in s:
        idx = s.find("\\sqrt")
        i = idx + len("\\sqrt")
        if s[i:i + 1] == "[":
            end = s.find("]", i)
            i = end + 1 if end > 0 else i
        a, j = _take_group(s, i) if i < len(s) and s[i] == "{" else (s[i:i + 1], i + 1)
        if a is None:
            break
        s = s[:idx] + f"{L['sqrt']} {_latex_to_words(a, L)}" + s[j:]
    # الأسس: 10^{-3} → «عشرة أس سالب تلاتة»
    def _exp(m: re.Match) -> str:
        base, expo = m.group(1), m.group(2)
        ex = expo.strip("{} ")
        base_w = _num_ar_words(int(base)) if base.isdigit() else base
        if re.fullmatch(r"-?\d+", ex):
            ex_w = _num_ar_words(int(ex))
        else:
            ex_w = _latex_to_words(ex, L)
        return f"{base_w} {L['exp']} {ex_w}"
    s = re.sub(r"(\d+(?:\.\d+)?)\^\{?(-?\d+)\}?", _exp, s)
    s = re.sub(r"([A-Za-z])\^\{?(-?\d+)\}?",
               lambda m: f"{_SYMBOL_AR.get(m.group(1), m.group(1))} {L['exp']} "
                         f"{_num_ar_words(int(m.group(2)))}", s)
    # الرموز السفلية: R_1 → «آر واحد» و R_{توالي} → «آر توالي» (بعد فك \\text أعلاه)
    def _sub(m: re.Match) -> str:
        c = m.group(1)
        inner = m.group(2).strip("{} ")
        tail = _num_ar_words(int(inner)) if re.fullmatch(r"-?\d+", inner) else inner
        return f"{_SYMBOL_AR.get(c, c)} {tail}".strip()
    s = re.sub(r"([A-Za-z])_\{([^{}]+)\}", _sub, s)
    s = re.sub(r"([A-Za-z])_(-?\d+)", _sub, s)

    # الحروف اليونانية مع/بدون سفلية: \mu_0 → «مايكرو صفر»، \pi → «باي»، \Omega → «أوم»
    def _greek(m: re.Match) -> str:
        word = _GREEK_AR.get(m.group(1), " " + m.group(1))
        tail = (m.group(2) or m.group(3) or "").strip("{} ")
        if tail:
            word += (f" {_num_ar_words(int(tail))}" if re.fullmatch(r"-?\d+", tail)
                     else f" {tail}")
        return f" {word} "
    s = re.sub(r"\\([A-Za-z]+)(?:_\{([^{}]+)\}|_(-?\d+))?", _greek, s)
    return s


def _clean_latex(s: str, lang: str, L: dict) -> str:
    """التنظيف الرئيسي: LaTeX → كلام، ثم وحدات ومؤثرات لغوية."""
    s = s.replace("$", " ").replace("$$", " ")
    s = _latex_to_words(s, L)
    s = re.sub(r"\\left|\\right|\\displaystyle|\\text\{([^}]*)\}|\\mathrm\{([^}]*)\}",
               lambda m: (m.group(1) or m.group(2) or " "), s)
    s = re.sub(r"\\[a-zA-Z]+", " ", s)          # أي أمر LaTeX متبقٍ
    for key in ("times", "approx", "propto"):
        s = s.replace(f"@@{key}@@", f" {L[key]} ")
    s = s.replace("×", f" {L['times']} ").replace("·", f" {L['times']} ")
    s = s.replace("=", f" {L['equals']} ")
    s = re.sub(r"\\[,;!\d]+", " ", s)              # \, و \; و \! و \,123
    s = re.sub(r"(\d)\s*\+\s*(\d)", rf"\1 {L['plus']} \2", s)
    s = re.sub(r"(\d)\s*-\s*(\d)", rf"\1 {L['minus']} \2", s)
    s = re.sub(r"(\d+)\s*/\s*(\d+)", rf"\1 {L['frac']} \2", s)
    s = s.replace("°", f" {L['deg']} ").replace("%", f" {L['percent']} ")
    for unit, word in (_UNITS_ALWAYS_AR if lang == "ar" else _UNITS_ALWAYS_EN):
        s = re.sub(_AR_TOKEN + re.escape(unit) + _NO_TOKEN, f" {word} ", s)
    if lang == "ar":
        for unit, word in _UNITS_AFTER_DIGIT_AR:   # بعد رقم فقط (وحدات V/A/W)
            s = re.sub(r"(?<=[\d\u0660-\u0669])\s*" + re.escape(unit) + _NO_TOKEN,
                       f" {word} ", s)
    s = re.sub(r"[*_`#>|]{1,3}", " ", s)         # بقايا Markdown
    s = s.replace("{", " ").replace("}", " ").replace("^", " ")
    return re.sub(r"\s{2,}", " ", s).strip(" .,-")


def normalize_for_tts(value: Any, lang: str = "ar") -> str:
    """الواجهة الوحيدة: أي قيمة (list/str) + لغة → نص نطق نظيف غير فارغ إن كان
    الإدخال غير فارغ. list يُدمج بعلامة توقف «. » ثم يُنظّف كاملاً."""
    lang = "en" if lang == "en" else "ar"
    L = _LUT[lang]
    raw = join_value(value)
    if not raw:
        return ""
    out = _clean_latex(raw, lang, L)
    out = re.sub(r"[«»\"']", "", out)            # علامات تربك النطق العربي
    return re.sub(r"\s{2,}", " ", out).strip()


if __name__ == "__main__":
    import sys
    for sample in sys.argv[1:] or [r"I = \frac{Q}{t}", "R_{\\text{توالي}}",
                                   "10^{-3}", "المقاومة = 12 V / 3 A"]:
        print(repr(sample), "→", normalize_for_tts(sample))
