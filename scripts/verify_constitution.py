#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""verify:constitution — حارس دستور المحتوى التعليمي (ContentStudio).

يفحص كل ملفات content/school/**/*.json ويتحقق من:
  1) حالة المحتوى: status = draft-needs-teacher-review (المادة 6: لا بيانات نهائية بلا مراجعة مدرس).
  2) ممنوع نسبة 98% في أي نص (قرار صاحب العمل: التحدي اسمه «تحدي المتفوقين» challenge-top).
  3) ممنوع العناصر النائبة (TODO / XXX / 【) أو الروابط الخارجية داخل نصوص المحتوى.
  4) كل سؤال له 4 اختيارات و correctIndex صحيح وشرح (explanationAr أو deepBreakdown).
  5) لا تكرار في question.id على مستوى كل المحتوى.

الفشل = كود خروج 1 مع رسائل عربية واضحة (المبدأ التوجيهي: الفشل الصريح قبل الصمت).
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCHOOL = ROOT / "content" / "school"
STATUS_REQUIRED = "draft-needs-teacher-review"
FORBIDDEN_TEXT = ("98%", "TODO", "XXX", "【")
FORBIDDEN_LINK_PREFIX = ("http://", "https://")

errors: list[str] = []
checked_files = 0
checked_questions = 0
all_ids: dict[str, str] = {}


def walk_strings(obj):
    if isinstance(obj, str):
        yield obj
    elif isinstance(obj, list):
        for item in obj:
            yield from walk_strings(item)
    elif isinstance(obj, dict):
        for value in obj.values():
            yield from walk_strings(value)


def collect_questions(data):
    questions = []
    units = data.get("units")
    if isinstance(units, list):
        for unit in units:
            if not isinstance(unit, dict):
                continue
            for lesson in unit.get("lessons") or []:
                if not isinstance(lesson, dict):
                    continue
                for q in lesson.get("questions") or []:
                    if isinstance(q, dict):
                        questions.append(q)
    archetypes = data.get("archetypes")
    if isinstance(archetypes, list):
        for q in archetypes:
            if isinstance(q, dict):
                questions.append(q)
    return questions


def main() -> int:
    global checked_files, checked_questions

    if not SCHOOL.is_dir():
        print("فشل: لا يوجد مجلد content/school داخل المستودع — لا يمكن التحقق من المحتوى.")
        return 1

    json_files = sorted(SCHOOL.rglob("*.json"))
    if not json_files:
        print("فشل: لا توجد ملفات JSON داخل content/school.")
        return 1

    for path in json_files:
        rel = path.relative_to(ROOT).as_posix()
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, UnicodeDecodeError) as exc:
            errors.append(f"{rel}: ملف JSON غير صالح — {exc}")
            continue
        checked_files += 1

        if not isinstance(data, dict):
            errors.append(f"{rel}: الجذر ليس كائن JSON صحيح.")
            continue

        status = data.get("status")
        if status != STATUS_REQUIRED:
            errors.append(f"{rel}: status يجب أن يكون '{STATUS_REQUIRED}' والقيمة الحالية '{status}'.")

        raw_text = path.read_text(encoding="utf-8")
        for token in FORBIDDEN_TEXT:
            if token in raw_text:
                errors.append(f"{rel}: نص ممنوع موجود: {token}")

        for text in walk_strings(data):
            for prefix in FORBIDDEN_LINK_PREFIX:
                if prefix in text:
                    errors.append(f"{rel}: رابط خارجي ممنوع داخل المحتوى: {text[:60]}...")
                    break

        for question in collect_questions(data):
            checked_questions += 1
            qid = str(question.get("id") or "?")
            options = question.get("options")
            correct_index = question.get("correctIndex")
            if not isinstance(options, list) or len(options) != 4:
                errors.append(f"{rel}:{qid}: الخيارات يجب أن تكون 4 والقيمة الحالية {options}.")
            else:
                if not isinstance(correct_index, int) or not (0 <= correct_index < 4):
                    errors.append(f"{rel}:{qid}: correctIndex خارج النطاق: {correct_index}.")
            has_explanation = (
                str(question.get("explanationAr") or "").strip()
                or isinstance(question.get("deepBreakdown"), dict)
            )
            if not has_explanation:
                errors.append(f"{rel}:{qid}: لا يوجد شرح (explanationAr أو deepBreakdown).")
            qid_str = str(question.get("id"))
            if qid_str in all_ids:
                errors.append(f"{rel}:{qid_str}: تكرار معرف السؤال مع {all_ids[qid_str]}.")
            else:
                all_ids[qid_str] = rel

    print(f"فحص الدستور: {checked_files} ملف محتوى و {checked_questions} سؤالاً.")
    if errors:
        print(f"فشل: {len(errors)} مخالفة:")
        for error in errors:
            print(f" - {error}")
        return 1
    print("نجاح: المحتوى مطابق لقيود الدستور (حالة مسودة + لا 98% + لا روابط + أسئلة سليمة).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
