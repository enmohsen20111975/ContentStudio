"""core/marketing/export_zip.py — باقة نشر موبايل ZIP بنقرة واحدة (Wave 7 — 7.3).
================================================================================
يجمع باقة `zipfile` القياسية (صفر تبعيات جديدة — حماية باقة الإنترنت) من
الملفات الموجودة **فعلياً** في مجلد المشروع:

  - الفيديو المُنتَج فعلاً (*.mp4) + الغلاف thumbnail.png + الترجمة subtitles.srt.
  - ملف عربي منظّم للقراءة والنسخ على الموبايل **انشر_هنا.txt** يتضمن:
      أفضل وقت نشر بتوقيت القاهرة + المنصات الموصى بها (توصية صادقة لا أمر).
      بوست فيسبوك (بدون رابط) + قسم منفصل واضح «أول كومنت لفيسبوك» (به الرابط).
      كابشن تيك توك / إنستجرام ريلز + سؤال التفاعل.
      عنوان ووصف يوتيوب / Shorts + بوست لينكدإن + بوست تليجرام.

النصوص تأتي حصراً من publish_kit.json المحفوظ بعد حراس الصدق (Rule 27) —
هذا الملف لا يولّد نصاً جديداً ولا يلمس الحرس، فقط ينسّق للقراءة على الموبايل.
"""
from __future__ import annotations

import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional

ZIP_NAME = "publish_mobile.zip"
NOTE_NAME = "انشر_هنا.txt"
PREFERRED_VIDEOS = ("render-hyperframes.mp4", "render.mp4")


def _platforms(kit: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
    return dict(kit.get("platforms") or {})


def _pick(p: Dict[str, Any], *keys: str) -> str:
    for k in keys:
        v = str(p.get(k) or "").strip()
        if v:
            return v
    return ""


def find_video(project_dir: Path) -> Optional[Path]:
    """الفيديو المُنتَج فعلاً — المفضّل أولاً ثم الأحدث مطلقاً (بلا ملفات وهمية)."""
    project_dir = Path(project_dir)
    for name in PREFERRED_VIDEOS:
        f = project_dir / name
        if f.is_file() and f.stat().st_size > 0:
            return f
    vids = sorted((f for f in project_dir.glob("*.mp4")
                   if f.is_file() and f.stat().st_size > 0), key=lambda f: f.stat().st_mtime)
    return vids[-1] if vids else None


def build_publish_note(publish_kit: Dict[str, Any], video_name: str,
                       egypt_slot: Optional[Dict[str, Any]] = None) -> str:
    """ينسّق نص «انشر_هنا.txt» من باقة النشر المحفوظة — تنسيق فقط بلا توليد نص."""
    plats = _platforms(publish_kit)
    fb = plats.get("facebook") or plats.get("facebook_linkedin") or {}
    first_comment = _pick(fb, "first_comment_ar")
    tt = plats.get("tiktok_reels") or {}
    yt = plats.get("youtube") or {}
    li = plats.get("linkedin") or fb
    tg = plats.get("telegram") or {}
    slot = dict(egypt_slot or publish_kit.get("egypt_slot") or {})
    slot_line = _pick(slot, "label_ar")
    slot_platforms = slot.get("platforms") or []
    lines: List[str] = [
        "باقة النشر — ContentStudio (انسخي من الموبايل مباشرة)",
        "=" * 46,
        "",
        "أولاً — أفضل وقت النشر (توقيت القاهرة):",
        f"  {slot_line or 'اختار المالك الوقت المناسب — لا توصية محفوظة لهذا الفيديو'}",
    ]
    if slot_platforms:
        lines.append(f"  المنصات الموصى بها: {' · '.join(str(p) for p in slot_platforms)}")
    lines += ["", f"الفيديو المرفق: {video_name}", "",
              "-" * 46,
              "بوست فيسبوك (انشره بدون أي رابط):",
              "-" * 46,
              _pick(fb, "post") or "— لا بوست محفوظ —", ""]
    lines += ["-" * 46,
              "أول كومنت لفيسبوك (الرابط هنا فقط — لا تضعه في البوست):",
              "-" * 46,
              first_comment or "— لا أول كومنت محفوظ —", ""]
    lines += ["-" * 46,
              "تيك توك / إنستجرام ريلز — الكابشن:",
              "-" * 46,
              _pick(tt, "caption", "hook") or "— لا كابشن محفوظ —", ""]
    if tt.get("question_ar"):
        lines += [f"سؤال التفاعل: {tt['question_ar']}", ""]
    if tt.get("hashtags"):
        lines += [str(tt["hashtags"]), ""]
    lines += ["-" * 46,
              "يوتيوب / Shorts:",
              "-" * 46,
              f"العنوان: {_pick(yt, 'title') or '— لا عنوان محفوظ —'}", "",
              "الوصف:", _pick(yt, "description") or "— لا وصف محفوظ —", ""]
    lines += ["-" * 46,
              "لينكدإن — البوست:",
              "-" * 46,
              _pick(li, "post") or "— لا بوست محفوظ —", "",
              "-" * 46,
              "تليجرام — البوست:",
              "-" * 46,
              _pick(tg, "post") or "— لا بوست محفوظ —", "",
              "=" * 46,
              "النشر قرار المالك وحده بمراجعته أولاً (دستور المادة 10)."]
    return "\n".join(lines)


def build_publish_zip(project_dir: Path, publish_kit: Dict[str, Any], out_zip: Path,
                      egypt_slot: Optional[Dict[str, Any]] = None) -> Path:
    """يبني الأرشيف من الملفات الموجودة فعلاً — يرفع FileNotFoundError بصدق إن
    لم يُنتج الفيديو بعد (النهاية تترجمه إلى 404 عربي واضح)."""
    project_dir = Path(project_dir)
    video = find_video(project_dir)
    if video is None:
        raise FileNotFoundError(
            "لم يُنتج الفيديو بعد — لا يوجد ملف MP4 فعلي في مجلد المشروع")
    out_zip = Path(out_zip)
    out_zip.parent.mkdir(parents=True, exist_ok=True)
    extras = [f for f in (project_dir / "thumbnail.png", project_dir / "subtitles.srt")
              if f.is_file() and f.stat().st_size > 0]
    note = build_publish_note(publish_kit, video.name, egypt_slot)
    with zipfile.ZipFile(out_zip, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.write(video, arcname=video.name)
        for f in extras:
            zf.write(f, arcname=f.name)
        zf.writestr(NOTE_NAME, note)
    return out_zip


if __name__ == "__main__":
    import json  # noqa: PLC0415

    print(json.dumps({"zip_name": ZIP_NAME, "note_name": NOTE_NAME,
                      "preferred_videos": PREFERRED_VIDEOS}, ensure_ascii=False))
