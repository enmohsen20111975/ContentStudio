"""exam_tips.py — حصاد «فخاخ الامتحان» الحقيقية من محتوى M2Y-Education (Wave 9A.1).
================================================================================
مصدران حقيقيان فقط (قراءة فقط / 0 VRAM / Rule 27):
- كتل `exam-tip` داخل JSON المنهج: `content/school/<subject>/**/*.json` — كل كتلة
  تحمل `tip` و`commonMistake` كما هي (نفس بنية `ExamTipBlock` في المكونات).
- بنوك امتحانات الشهادات: `content/certifications/<cert>/exam-bank.json` —
  حقل `explanationAr` لكل سؤال (شرح الإجابة الحقيقي = الفخ والسبب معاً).

الحد الآمن: ≤ 5 نقاط لكل شاشة/شهادة (MAX_EXAM_POINTS) — بلا اختلاق ولا تجميع
من مواد لا علاقة لها بالمسار.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import List, Tuple

MAX_EXAM_POINTS = 5
_SCHOOL_CONTENT_DIR = "content/school"
_CERTS_CONTENT_DIR = "content/certifications"
_MAX_LESSON_FILES = 4


def _read_json(path: Path):
    """قراءة JSON آمنة — ملف تالف أو غائب = None (الحكم بصدق لا تزوير)."""
    try:
        return json.loads(path.read_text(encoding="utf-8")[:4 * 1024 * 1024])
    except (OSError, json.JSONDecodeError):
        return None


def _walk_exam_tip_blocks(node, out: List[Tuple[str, str]]) -> None:
    """جمع كتل exam-tip كما وردت في الملف — tip ثم commonMistake إن وُجدت."""
    if len(out) >= MAX_EXAM_POINTS * 3:
        return
    if isinstance(node, dict):
        if node.get("type") == "exam-tip":
            tip = str(node.get("tip") or "").strip()
            mistake = str(node.get("commonMistake") or "").strip()
            if tip:
                out.append((tip, mistake))
        for v in node.values():
            _walk_exam_tip_blocks(v, out)
    elif isinstance(node, list):
        for v in node:
            _walk_exam_tip_blocks(v, out)


def harvest_school_exam_tips(ws: Path, subject: str) -> Tuple[List[str], List[str]]:
    """فخاخ امتحانية حقيقية لمادة مدرسية من JSON المنهج — (نصوص, ملفات مصدر).
    تعيد قائمتين فارغتين بصدق إن كانت المادة بلا محتوى exam-tip."""
    subject_dir = ws / _SCHOOL_CONTENT_DIR / subject
    if not subject_dir.is_dir():
        return [], []
    points: List[Tuple[str, str]] = []
    source_files: List[str] = []
    for f in sorted(subject_dir.rglob("*.json"))[:_MAX_LESSON_FILES]:
        data = _read_json(f)
        if data is None:
            continue
        before = len(points)
        _walk_exam_tip_blocks(data, points)
        if len(points) > before and len(source_files) < 3:
            source_files.append(f.relative_to(ws).as_posix())
        if len(points) >= MAX_EXAM_POINTS:
            break
    texts: List[str] = []
    for tip, mistake in points:
        if len(texts) >= MAX_EXAM_POINTS:
            break
        texts.append(tip[:200])
        if mistake and len(texts) < MAX_EXAM_POINTS:
            texts.append(mistake[:200])
    return texts[:MAX_EXAM_POINTS], source_files


def harvest_cert_exam_bank(ws: Path, cert: str) -> Tuple[List[str], List[str]]:
    """شروحات الأسئلة الحقيقية من بنك امتحان الشهادة (explanationAr — الفخ وسببه).
    سؤال بلا explanationAr يسقط بهدوء؛ بنك غائب = قائمتان فارغتان بصدق."""
    bank_file = ws / _CERTS_CONTENT_DIR / cert / "exam-bank.json"
    if not bank_file.is_file():
        return [], []
    data = _read_json(bank_file)
    questions = data.get("questions") if isinstance(data, dict) else None
    if not isinstance(questions, list):
        return [], []
    texts: List[str] = []
    for q in questions:
        if len(texts) >= MAX_EXAM_POINTS:
            break
        if not isinstance(q, dict):
            continue
        expl = str(q.get("explanationAr") or "").strip()
        if expl and expl not in texts:
            texts.append(expl[:200])
    return texts[:MAX_EXAM_POINTS], [bank_file.relative_to(ws).as_posix()] if texts else []


def attach_exam_points(route_or_hash: str, texts: List[str], source_files: List[str],
                       ws: Path) -> Tuple[List[str], List[str]]:
    """ربط النقاط بالشاشة حسب مسارها الحقيقي — بلا تخمين:
    `/certifications/<cert>…` مع مجلد محتوى موجود ← بنك الامتحان؛
    `/school/…/<subject>…` بمقطع مادة موجودة في content ← كتل exam-tip."""
    extra_texts: List[str] = []
    extra_files: List[str] = []
    segs = [s for s in route_or_hash.split("/") if s]
    for seg in segs:
        if extra_texts:
            break
        if seg.startswith(("[", ":")) or "[" in seg:
            continue  # مسار ديناميكي — المادة/الشهادة غير معلومة هنا بصدق
        cert_texts, cert_files = harvest_cert_exam_bank(ws, seg)
        if cert_texts:
            extra_texts, extra_files = cert_texts, cert_files
            break
        school_texts, school_files = harvest_school_exam_tips(ws, seg)
        if school_texts:
            extra_texts, extra_files = school_texts, school_files
            break
    if not extra_texts:
        return texts, source_files
    merged = list(texts)
    for t in extra_texts:
        if t not in merged:
            merged.append(t)
    return merged, list(dict.fromkeys(source_files + extra_files))


if __name__ == "__main__":
    import sys
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    demo_t, demo_f = harvest_school_exam_tips(root, "chemistry")
    print(json.dumps({"chemistry_points": len(demo_t), "sources": demo_f},
                     ensure_ascii=False))
