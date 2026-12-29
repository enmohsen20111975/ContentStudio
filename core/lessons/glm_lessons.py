"""glm_lessons.py — قراءة دروس أكاديمية GLM الحقيقية (Wave 9B).
================================================================================
مصدر الحقيقة الوحيد في المشروع الفعلي:
  GLMinvestment/src/modules/education/components/academy-encyclopedia/lessons.ts
  (export const LESSONS: Lesson[] — 15 درساً مع quiz لكل درس).

القراءة **توكنزر Python صارم** لعناصر كائن TS (بلا node ولا typescript ولا
أي اعتماد جديد — حماية الباقة). المدعوم حصراً: مفاتيح بلا اقتباس، نصوص
'...' و"..." و`...` (ممنوع ${ داخلها — رفض صريح)، أرقام، true/false/null،
قوائم وكائنات متداخلة، فواصل زائدة، تعليقات. أي بناء آخر (spread / دالة /
حساب) = رفض صريح برسالة عربية (Rule 27 — لا تخمين ولا ترجمة مختلقة).
"""
from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Dict, List, Optional

_LESSONS_PATH = ("src/modules/education/components/"
                 "academy-encyclopedia/lessons.ts")


class GlmLessonsError(ValueError):
    """فشل صريح في قراءة دروس GLM — رسالة عربية واضحة."""


# ── التوكينزasyon ────────────────────────────────────────────────────────────

_STR_START = {"'", '"', "`"}
_NUM_RE = re.compile(r"-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?")


def _strip_comments(src: str) -> str:
    """يزيل تعليقات // و/* */ مع الحفاظ على النصوص — بلا regex عام (حالة آلة)."""
    out: List[str] = []
    i, n = 0, len(src)
    state = ""  # '' | "'" | '"' | '`'
    while i < n:
        c = src[i]
        nxt = src[i + 1] if i + 1 < n else ""
        if state:
            out.append(c)
            if c == "\\" and state != "`" and i + 1 < n:  # escape داخل النص المقتبس
                out.append(nxt)
                i += 2
                continue
            if c == state:
                state = ""
            i += 1
            continue
        if c in _STR_START:
            state = c
            out.append(c)
            i += 1
            continue
        if c == "/" and nxt == "/":
            while i < n and src[i] != "\n":
                i += 1
            continue
        if c == "/" and nxt == "*":
            i += 2
            while i < n and not (src[i] == "*" and i + 1 < n and src[i + 1] == "/"):
                i += 1
            i += 2
            continue
        out.append(c)
        i += 1
    return "".join(out)


class _Parser:
    """محلل عناصر كائن TS — subset صارم مُختبَر على الشكل الفعلي للملف."""

    def __init__(self, text: str) -> None:
        self.s = text
        self.i = 0

    def _ws(self) -> None:
        while self.i < len(self.s) and self.s[self.i] in " \t\r\n":
            self.i += 1

    def _expect(self, ch: str) -> None:
        self._ws()
        if self.i >= len(self.s) or self.s[self.i] != ch:
            near = self.s[self.i:self.i + 24].replace("\n", " ")
            raise GlmLessonsError(f"بناء غير مدعوم في lessons.ts: توقعت «{ch}» ووجدت «{near}»")
        self.i += 1

    def parse_value(self) -> Any:
        self._ws()
        if self.i >= len(self.s):
            raise GlmLessonsError("نهاية غير متوقعة أثناء قراءة lessons.ts")
        c = self.s[self.i]
        if c in _STR_START:
            return self._parse_string(c)
        if c == "{":
            return self._parse_obj()
        if c == "[":
            return self._parse_arr()
        m = _NUM_RE.match(self.s[self.i:])
        if m:
            self.i += m.end()
            txt = m.group(0)
            return float(txt) if ("." in txt or "e" in txt or "E" in txt) else int(txt)
        for lit, val in (("true", True), ("false", False), ("null", None)):
            if self.s.startswith(lit, self.i):
                self.i += len(lit)
                return val
        near = self.s[self.i:self.i + 24].replace("\n", " ")
        raise GlmLessonsError(
            f"بناء غير مدعوم في lessons.ts (spread/دالة/معرّف؟): «{near}» — "
            "المحلل يدعم حصراً نصوص/أرقام/true/false/null/كائنات/قوائم")

    def _parse_string(self, quote: str) -> str:
        self.i += 1
        out: List[str] = []
        while self.i < len(self.s):
            c = self.s[self.i]
            if quote != "`" and c == "\\" and self.i + 1 < len(self.s):
                nxt = self.s[self.i + 1]
                out.append({"n": "\n", "t": "\t", "'": "'", '"': '"',
                            "\\": "\\", "`": "`"}.get(nxt, nxt))
                self.i += 2
                continue
            if c == quote:
                self.i += 1
                return "".join(out)
            if quote == "`" and c == "$" and self.i + 1 < len(self.s) and self.s[self.i + 1] == "{":
                raise GlmLessonsError(
                    "قالب ${...} داخل lessons.ts غير مدعوم — المحتوى حرفي فقط (Rule 27)")
            out.append(c)
            self.i += 1
        raise GlmLessonsError("نص غير مغلق في lessons.ts — الملف تالف أو تغيّرت بنيته")

    def _parse_obj(self) -> Dict[str, Any]:
        self._expect("{")
        obj: Dict[str, Any] = {}
        while True:
            self._ws()
            if self.i < len(self.s) and self.s[self.i] == "}":
                self.i += 1
                return obj
            m = re.match(r"[A-Za-z_$][\w$]*", self.s[self.i:])
            if not m:
                raise GlmLessonsError("مفتاح غير صالح في كائن lessons.ts (أو فاصلة زائدة في مكان خطأ)")
            key = m.group(0)
            self.i += len(key)
            self._expect(":")
            obj[key] = self.parse_value()
            self._ws()
            if self.i < len(self.s) and self.s[self.i] == ",":
                self.i += 1

    def _parse_arr(self) -> List[Any]:
        self._expect("[")
        arr: List[Any] = []
        while True:
            self._ws()
            if self.i < len(self.s) and self.s[self.i] == "]":
                self.i += 1
                return arr
            arr.append(self.parse_value())
            self._ws()
            if self.i < len(self.s) and self.s[self.i] == ",":
                self.i += 1


# ── الواجهة العامة ───────────────────────────────────────────────────────────

_EXPORT_RE = re.compile(r"export\s+const\s+LESSONS\s*:\s*[A-Za-z_$][\w$]*(?:\[\])?\s*=")


def load_glm_lessons(workspace_path: str) -> List[Dict[str, Any]]:
    """يقرأ دروس GLM الحقيقية من lessons.ts — فشل صريح إن غاب الملف أو تغيّر التصدير."""
    ws = Path(workspace_path).expanduser().resolve()
    path = ws / _LESSONS_PATH
    if not path.is_file():
        raise GlmLessonsError(
            f"ملف الدروس غير موجود في المشروع الفعلي: {path.relative_to(ws) if path.is_relative_to(ws) else path}")
    src = path.read_text(encoding="utf-8")
    m = _EXPORT_RE.search(src)
    if not m:
        raise GlmLessonsError(
            "لم يُعثر على «export const LESSONS» في lessons.ts — تغيّرت بنية الملف؛ "
            "حدّث المحلل بدل التخمين (Rule 27)")
    p = _Parser(_strip_comments(src[m.end():]))
    lessons = p.parse_value()
    if not isinstance(lessons, list) or not all(isinstance(x, dict) for x in lessons):
        raise GlmLessonsError("LESSONS ليست قائمة كائنات — بنية غير متوقعة (رفض صادق)")
    return lessons
