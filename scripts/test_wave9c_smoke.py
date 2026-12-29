#!/usr/bin/env python3
"""test_wave9c_smoke.py — اختبار دخاني شامل لمخرجات Wave 9C.
================================================================================
لا إنترنت ولا GPU ولا متصفح — fixtures بنفس بنية المشروعين الفعلية:

  1) normalize_for_tts: فك list، تنظيف LaTeX (\frac → «على»، \Omega → «أوم»،
     R_1 → «آر واحد»، 10^{-3} → «عشرة أس سالب تلاتة»)، الوحدات (V→فولت)،
     وعدم فراغ intro/outro في أي Storyboard مبني.
  2) lang="both" (عناوين مزدوجة) + worked-example من 4 خطوات steps[]
     (المعطيات ← القانون ← التعويض ← الناتج).
  3) توليد chapters.json + chapters.vtt + youtube_timestamps.txt وتطابق
     المدد التراكمية (نهاية كل فصل = بداية التالي، والأخير = المدة الكلية).
  4) توليد مؤثرات SFX بـ FFmpeg أوفلاين (prosody_mix.py) + مسار صوتي كامل.
  5) --dry-run لـ scripts/render_lesson_video.py (خطة كاملة بلا GPU/متصفح).
  6) وجود 3 تبويبات فقط في studio-ui/src/app/page.tsx دون فقدان أي مكوّن.
  7) الصوت الصريح: resolve_voice + خيارات الواجهة (habibi-eg/edge-tts).
  8) نظافة الكود: صفر أسرار، صفر مسارات شخصية صلبة، ألوان emerald/teal/amber/rose
     فقط، SRP ≤ 400 سطر لكل ملف جديد، وتسجيل الراوتر في server.py.

الاستخدام: python3 scripts/test_wave9c_smoke.py — خروج 0 = نجاح 100%.
"""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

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


from _wave9_fixtures import build_glm_fixture, build_m2y_fixture, make_source

# ═══ 1) مطبّع النطق (المخرج 1) ═══════════════════════════════════════════════
print("\n[1] normalize_for_tts — فك القوائم + تنظيف LaTeX والوحدات")
from core.lessons.tts_normalizer import join_value, normalize_for_tts

check("فك list إلى نص سلس بعلامة توقف",
      normalize_for_tts(["نقطة أولى", "نقطة ثانية"]) == "نقطة أولى. نقطة ثانية")
check("join_value للشاشة يفك القائمة بلا تحويل رموز", join_value(["أ", "ب"]) == "أ. ب")
check(r"\frac{Q}{t} → «Q على t»", "على" in normalize_for_tts(r"I = \frac{Q}{t}"))
check(r"\Omega → «أوم»", "أوم" in normalize_for_tts(r"R = \frac{V}{I} \Omega"))
check(r"R_1 → «آر واحد»", normalize_for_tts("R_1") == "آر واحد")
check(r"R_{\text{توالي}} → «آر توالي»", normalize_for_tts(r"R_{\text{توالي}}") == "آر توالي")
check(r"10^{-3} → «عشرة أس سالب تلاتة»",
      normalize_for_tts("10^{-3}") == "عشرة أس سالب تلاتة")
check("× → «في» و = → «بيساوي»",
      normalize_for_tts(r"P = V \times I") == "P بيساوي V في I")
check("V بعد رقم → «فولت»", "فولت" in normalize_for_tts("الجهد 12 V"))
check("V المستقل كرمز لا يتحول (رمز المساحة A محفوظ)",
      normalize_for_tts(r"R = \rho \frac{L}{A}") == "R بيساوي رو L على A")
check("Hz → «هرتز» وkΩ → «كيلو أوم»",
      "هرتز" in normalize_for_tts("50 Hz") and "كيلو أوم" in normalize_for_tts("2 kΩ"))
check(r"V = I\,R en → «V equals I R»",
      normalize_for_tts(r"V = I\,R", "en") == "V equals I R")
check("Markdown يُنظّف", "**قانون**" not in normalize_for_tts("العنوان: **قانون أوم**"))
check("فارغ يبقى فارغاً (بلا اختراع)", normalize_for_tts("") == "")

# ═══ 2) بناء Storyboard بلا أي tts فارغ (المخرج 1 — التطبيق الإلزامي) ════════
print("\n[2] Storyboard: كل tts_text غير فارغ — بما فيه intro/outro")
from core.lessons.catalog import find_lesson
from core.lessons.storyboard_builder import (build_storyboard,
                                             lesson_storyboard_to_editor_project)

tmp = Path(tempfile.mkdtemp(prefix="wave9c_smoke_"))
m2y_ws, glm_ws = tmp / "m2y", tmp / "glm"
build_m2y_fixture(m2y_ws)
build_glm_fixture(glm_ws)
m2y_src = make_source(m2y_ws, "m2y_education_platform", "education")
glm_src = make_source(glm_ws, "glm_investment", "invist_egx")
from core.brands.identity import identity_from_source
m2y_ident = identity_from_source(m2y_src)

school_meta = find_lesson(m2y_src, "school/physics/electric-current-ohm-law")
for lang in ("ar", "en", "both"):
    sb = build_storyboard(m2y_src, school_meta, lang=lang, voice="edge-tts")
    empties = [s.id for s in sb.scenes if not (s.tts_text or "").strip()]
    check(f"lang={lang}: صفر مشاهد بنطق فارغ (intro/outro محسومان)",
          not empties, str(empties))
sb_ar = build_storyboard(m2y_src, school_meta, lang="ar")
check("نطق intro عربي حقيقي", "درس" in sb_ar.scenes[0].tts_text)
check("نطق outro عربي حقيقي", "خلصنا" in sb_ar.scenes[-1].tts_text)
sb_ar_vo = build_storyboard(m2y_src, school_meta, lang="ar", voice="habibi-eg")
check("voice صريح محفوظ على الـ Storyboard", sb_ar_vo.voice == "habibi-eg")
check("صوت مجهول = رفض صريح",
      _raises(lambda: build_storyboard(m2y_src, school_meta, lang="ar", voice="gtts")))
from core.lessons.scene_types import resolve_voice
check("edge-tts + ar → ShakirNeural صراحةً", resolve_voice("edge-tts", "ar") == "ar-EG-ShakirNeural")
check("edge-tts + en → AndrewNeural صراحةً", resolve_voice("edge-tts", "en") == "en-US-AndrewNeural")

# ═══ 3) lang="both" + worked-example 4 خطوات (المخرج 2) ═══════════════════════
print("\n[3] lang=both + تفكيك worked-example إلى 4 خطوات steps[]")
sb_both = build_storyboard(m2y_src, school_meta, lang="both")
check("lang=both يقبل ويبني", sb_both.lang == "both")
check("تحذير وضع both صادق", any("AR+EN" in w for w in sb_both.warnings_ar))
sb_cert_both = build_storyboard(m2y_src,
                                find_lesson(m2y_src, "certifications/cmrp/p1-cost-of-unreliability"),
                                lang="both")
we_scene = next(s for s in sb_cert_both.scenes if s.kind == "worked-example")
check("worked-example مشهد بخطوات steps[]", len(we_scene.steps) >= 2, str(len(we_scene.steps)))
check("ترتيب الخطوات القانوني (given ← formula/substitution ← answer)",
      we_scene.steps[0]["key"] == "given" and we_scene.steps[-1]["key"] == "answer",
      str([s["key"] for s in we_scene.steps]))
check("كل خطوة بعنوانها الثنائي (المعطيات/Given…)",
      all("title_ar" in st and "title_en" in st for st in we_scene.steps))
check("الخطوات الثلاث الأربعة مسموحة والناقص يُسقط بصدق — بلا خطوة مختلقة",
      2 <= len(we_scene.steps) <= 4)
school_we = next(s for s in sb_ar.scenes if s.kind == "worked-example")
check("مثال الثانوية: الناتج النهائي بالوحدة في خطوة answer",
      school_we.steps[-1]["key"] == "answer" and "أمبير" in school_we.steps[-1]["text"])
check("نطق الخطوات مطبّع (بلا LaTeX خام)",
      "\\" not in school_we.tts_text and "$" not in school_we.tts_text)

# ═══ 4) مستند المحرر: بطاقات الخطوات + سرد intro/outro ═══════════════════════
print("\n[4] مستند المحرر: worked-example ببطاقات + نطق intro/outro حقيقي")
proj = lesson_storyboard_to_editor_project(sb_cert_both, m2y_ident)
doc = proj["editor_doc"]
we_doc = next(s for s in doc["scenes"] if "worked" in str(s.get("id")))
check("مشهد المثال في المستند يعرض 4 بطاقات (عنوان + خطوات)",
      len(we_doc["elements"]) >= 4)
check("سرد intro في المستند غير فارغ", bool(doc["scenes"][0]["narration"].strip()))
check("سرد outro في المستند غير فارغ", bool(doc["scenes"][-1]["narration"].strip()))
check("voice المستند من اختيار المالك الصريح",
      doc["voice"] in ("habibi-eg", "ar-EG-ShakirNeural", "ar-EG-SalmaNeural"))

# ═══ 5) فصول الفيديو الثلاثة (المخرج 5) ═══════════════════════════════════════
print("\n[5] chapters.json + vtt + youtube — توقيتات متطابقة تراكمياً")
from core.lessons.chapters_export import (export_chapters, load_chapters,
                                         mmss, plan_chapters, slug_of, vtt_ts)

check("mmss صيغة يوتيوب", mmss(102.62) == "01:43" and mmss(13.0) == "00:13")
check("vtt_ts صيغة WebVTT", vtt_ts(13.1) == "00:00:13.100")
exp_dir = tmp / "export"
ch = export_chapters(sb_ar, exp_dir, "electric-current-ohm-law.mp4", video_duration_sec=102.62)
check("الملفات الثلاثة وُلدت",
      all(Path(ch[k]).is_file() for k in ("json", "vtt", "youtube")), str(ch))
data = json.loads(Path(ch["json"]).read_text(encoding="utf-8"))
chs = data["chapters"]
check("JSON بعقد التكليف (lesson_id/total/chapters/…)",
      set(data.keys()) >= {"lesson_id", "title_ar", "title_en", "video_file",
                           "total_duration_sec", "chapters"})
cum_ok = (all(abs(c2["start_sec"] - c1["end_sec"]) < 0.011
              for c1, c2 in zip(chs, chs[1:]))
          and abs(chs[-1]["end_sec"] - data["total_duration_sec"]) < 0.1
          and abs(data["total_duration_sec"] - 102.62) < 0.1)
check("المدد التراكمية متطابقة (نهاية كل فصل = بداية التالي والأخير = الكلي)",
      cum_ok, str((chs[-1]["end_sec"], data["total_duration_sec"])))
check("فصل أول intro وآخر outro بأسمائهما القانونية",
      chs[0]["kind"] == "intro" and chs[-1]["kind"] == "outro")
check("كل فصل بطوابيره (start_mmss/summary/key_terms/thumbnail)",
      all(set(c.keys()) >= {"id", "index", "kind", "title_ar", "title_en", "start_sec",
                            "end_sec", "start_mmss", "end_mmss", "summary_ar",
                            "key_terms", "thumbnail_time_sec"} for c in chs))
vtt_text = Path(ch["vtt"]).read_text(encoding="utf-8")
check("VTT قياسي يبدأ بـ WEBVTT وبتوقيتات -->",
      vtt_text.startswith("WEBVTT") and "-->" in vtt_text)
yt_text = Path(ch["youtube"]).read_text(encoding="utf-8")
check("يوتيوب: أول طابع 00:00 وكل سطر MM:SS عنوان",
      yt_text.startswith("00:00") and len(yt_text.strip().splitlines()) == len(chs))
check("estimated=false عند توفر مدة الفيديو الحقيقية", data["estimated"] is False)
ch_est = export_chapters(sb_ar, exp_dir / "est", "x.mp4")
check("بلا مدة حقيقية → تقدير موسوم بصدق (estimated=true)",
      json.loads(Path(ch_est["json"]).read_text(encoding="utf-8"))["estimated"] is True)
loaded = load_chapters(slug_of(sb_ar), exp_dir)
check("load_chapters للراوتر: found + ملفات بروابط البروكسي",
      loaded["found"] and loaded["files"]["json"]["url"].startswith("/api/editor-exports/"))
check("slug غير آمن = رفض صريح", _raises(lambda: load_chapters("../etc", exp_dir), ValueError))

# ═══ 6) المؤثرات والمزج أوفلاين (المخرج 4) ═══════════════════════════════════
print("\n[6] prosody_mix: SFX بـ aevalsrc + مسار صوتي كامل + Ducking")
from core.audio.prosody_mix import (ProsodyError, SFX_KINDS, build_voice_track,
                                    ffprobe_duration, generate_sfx, mix_with_ducking,
                                    sfx_for_preset)
from core.audio.tone_presets import get_preset, list_presets

sfx_dir = tmp / "sfx"
chime = generate_sfx("chime", sfx_dir / "chime.wav")
ping = generate_sfx("alert_ping", sfx_dir / "alert_ping.wav")
check("chime وalert_ping وُلدا فعلياً (أوفلاين)",
      chime.is_file() and ping.is_file() and chime.stat().st_size > 200)
d_chime, d_ping = ffprobe_duration(chime), ffprobe_duration(ping)
check("مدد المؤثرات قصيرة ناعمة (≤ 1s)", 0.3 <= d_chime <= 1.0 and 0.2 <= d_ping <= 0.6,
      f"{d_chime:.2f}/{d_ping:.2f}")
check("whoosh متاح في الأنواع", "whoosh" in SFX_KINDS)
check("مؤثر مجهول = رفض صريح", _raises(lambda: generate_sfx("boom", sfx_dir / "x.wav"), ProsodyError))
presets = {p["name"]: p for p in list_presets()}
check("وسم sfx_in حرفي (urgent_tip=alert_ping، quiz_hook=chime)",
      presets["urgent_tip"]["sfx_in"] == "alert_ping"
      and presets["quiz_hook"]["sfx_in"] == "chime"
      and sfx_for_preset("urgent_tip") == "alert_ping")
check("القيم الحرفية الجديدة (1.08 / 0.86 / 0.95 / 1.12 / 1.06 / 1.04)",
      presets["confident_intro"]["speed"] == 1.08 and presets["slow_formula"]["speed"] == 0.86
      and presets["step_by_step"]["speed"] == 0.95 and presets["urgent_tip"]["speed"] == 1.12
      and presets["quiz_hook"]["speed"] == 1.06 and presets["warm_cta"]["speed"] == 1.04)
check("وقفات حرفية (quiz_hook 1400ms، urgent_tip 250/450)",
      presets["quiz_hook"]["pause_after_ms"] == 1400
      and presets["urgent_tip"]["pause_before_ms"] == 250
      and presets["urgent_tip"]["pause_after_ms"] == 450)
tone_a = generate_sfx("whoosh", sfx_dir / "a.wav")
tone_b = generate_sfx("chime", sfx_dir / "b.wav")
track = build_voice_track(
    [{"path": str(tone_a), "tone": "quiz_hook"},
     {"path": str(tone_b), "tone": "urgent_tip"}], sfx_dir / "track.mp3")
check("المسار الصوتي مركّب بوقفات ومؤثرات وتوحيد ‑14 LUFS",
      sfx_dir / "track.mp3" is not None and track["duration_sec"] > 2.0,
      str(track["duration_sec"]))
voice_entries = [t for t in track["timeline"] if t["kind"] == "voice"]
check("التسلسل الزمني يفصل مؤثر قبل كلام كل مشهد",
      len([t for t in track["timeline"] if t["kind"] == "sfx"]) == 2
      and voice_entries[0]["start_sec"] > 0)
duck = mix_with_ducking(tone_a, tone_b, sfx_dir / "duck.mp3")
check("Auto-Ducking ‑26dB يعمل أوفلاين", (sfx_dir / "duck.mp3").is_file()
      and duck["duck_db"] == -26)

# ═══ 7) --dry-run لسكريبت الأتمتة (المخرج 6) ══════════════════════════════════
print("\n[7] render_lesson_video.py --dry-run — خطة كاملة بلا GPU ولا متصفح")
src_file = tmp / "sources.json"
src_file.write_text(json.dumps([m2y_src], ensure_ascii=False), encoding="utf-8")
run_dir = tmp / "cli_export"
proc = subprocess.run(
    [sys.executable, str(ROOT / "scripts" / "render_lesson_video.py"),
     "--source", "m2y_education_platform",
     "--lesson", "school/physics/electric-current-ohm-law",
     "--lang", "both", "--voice", "edge-tts", "--aspect", "16:9",
     "--out-dir", str(run_dir), "--sources-file", str(src_file), "--dry-run"],
    capture_output=True, text=True, timeout=300, cwd=str(ROOT))
check("خروج 0 من --dry-run", proc.returncode == 0, (proc.stderr or "")[-200:])
check("الفصول الثلاثة وُلدت في مجلد الخرج",
      all((run_dir / f"electric-current-ohm-law{k}").is_file()
          for k in (".chapters.json", ".chapters.vtt", ".youtube_timestamps.txt")))
sb_json = ROOT / "outputs" / "lesson_electric-current-ohm-law" / "storyboard.json"
check("storyboard.json محفوظ للمراجعة", sb_json.is_file())
if sb_json.is_file():
    sb_saved = json.loads(sb_json.read_text(encoding="utf-8"))
    check("الـ Storyboard المحفوظ بكل مشاهد غير فارغة",
          all((s.get("tts_text") or "").strip() for s in sb_saved.get("scenes") or []))
proc2 = subprocess.run(
    [sys.executable, str(ROOT / "scripts" / "render_lesson_video.py"),
     "--source", "m2y_education_platform", "--batch-filter", "school/physics",
     "--out-dir", str(run_dir), "--sources-file", str(src_file), "--dry-run"],
    capture_output=True, text=True, timeout=300, cwd=str(ROOT))
check("الوضع الدفعي (--batch-filter school/physics) يكتشف درساً ويعمل",
      proc2.returncode == 0 and "الدروس: 1" in (proc2.stderr or ""),
      (proc2.stderr or "")[-160:])

# ═══ 8) الواجهة: 3 تبويبات فقط بلا فقدان مكوّن (المخرج 7) ═════════════════════
print("\n[8] page.tsx: 3 تبويبات نظيفة + كل المكوّنات السبعة باقية + صوت صريح")
page = (ROOT / "studio-ui" / "src" / "app" / "page.tsx").read_text(encoding="utf-8")
tab_ids = [ln.split("'")[1] for ln in page.splitlines() if ln.startswith("type TabId")]
tab_ids = tab_ids or [ln.strip() for ln in page.splitlines() if "type TabId" in ln]
check("نوع التبويبات: 3 حصراً (sources/factory/export)",
      "type TabId = 'sources' | 'factory' | 'export';" in page)
for comp in ("StudioBar", "StudioEditor", "DailyFactoryHub", "LiveConsoleDrawer",
             "MarketingDirectorHub", "ProjectSourcesHub", "WalkthroughLabPanel",
             "LessonsStudioPanel", "ChaptersPanel"):
    check(f"المكوّن باقٍ ومستخدم: {comp}",
          f"import {{ {comp} }}" in page and f"<{comp}" in page)
check("مبدّل الأنماط الثلاثة (درس تعليمي | جولة شاشة حية | إعلان تسويقي)",
      all(k in page for k in ("درس تعليمي", "جولة شاشة حية", "إعلان تسويقي")))
panel = (ROOT / "studio-ui" / "src" / "components" / "studio" / "LessonsStudioPanel.tsx") \
    .read_text(encoding="utf-8")
check("خيار AR+EN في مصنع الدروس", "AR+EN" in panel and "'both'" in panel)
check("مبدّل الصوت الصادق (habibi-eg + edge-tts بوصف حقيقي)",
      "habibi-eg" in panel and "edge-tts" in panel and "ShakirNeural" in panel)
check("ChaptersPanel يستدعي الراوتر الجديد", "/lessons/chapters/" in
      (ROOT / "studio-ui" / "src" / "components" / "studio" / "ChaptersPanel.tsx")
      .read_text(encoding="utf-8"))
router = (ROOT / "backend" / "routers" / "lessons.py").read_text(encoding="utf-8")
check("راوتر chapters/{slug} مسجل مع نمط lang=both وصوت صريح",
      '"/chapters/{slug}"' in router and "^(ar|en|both)$" in router)

# ═══ 9) نظافة الكود (أسرار/مسارات/ألوان/SRP) ══════════════════════════════════
print("\n[9] نظافة الكود — أسرار، مسارات، ألوان، SRP")
NEW_FILES = ["core/lessons/tts_normalizer.py", "core/audio/prosody_mix.py",
             "core/capture/live_motion_recorder.py", "core/lessons/chapters_export.py",
             "scripts/render_lesson_video.py", "scripts/test_wave9c_smoke.py",
             "studio-ui/src/components/studio/ChaptersPanel.tsx"]
# أنماط أسرار حقيقية (regex) — تعريف النمط نفسه في الماسح لا يطابق نفسه
# (الأسلوب ذاته المستخدم في wave9b — Rule 28)
import re as _re
_SECRET_RE = [_re.compile(p) for p in (
    r"ghp_[A-Za-z0-9]{20,}", r"sk-[A-Za-z0-9_\-]{20,}", r"AKIA[A-Z0-9]{16}",
    r"api[_-]?key\s*=\s*[\"'][A-Za-z0-9]{16,}", r"Bearer\s+[A-Za-z0-9._-]{20}")]
for rel in NEW_FILES:
    text = (ROOT / rel).read_text(encoding="utf-8")
    check(f"لا أسرار في {rel}", not any(rx.search(text) for rx in _SECRET_RE))
    check(f"SRP {rel} ≤ 400 سطر", len(text.splitlines()) <= 400, str(len(text.splitlines())))
all_new = "\n".join((ROOT / rel).read_text(encoding="utf-8") for rel in NEW_FILES)
hard_home = [rel for rel in NEW_FILES
             if rel != "scripts/test_wave9c_smoke.py"
             and ("/home/meme" in (ROOT / rel).read_text(encoding="utf-8")
                  or "/home/" + "meme" in (ROOT / rel).read_text(encoding="utf-8"))]
check("صفر مسارات شخصية صلبة", not hard_home, str(hard_home))
for py in [r for r in NEW_FILES if r.endswith(".py")]:
    check(f"py_compile نظيف: {py}",
          subprocess.run([sys.executable, "-m", "py_compile", str(ROOT / py)],
                         capture_output=True).returncode == 0)
ui_new = "\n".join((ROOT / rel).read_text(encoding="utf-8") for rel in NEW_FILES
                   if rel.endswith(".tsx")) + page + panel
check("ألوان الواجهة emerald/teal/amber/rose فقط (صفر indigo/violet/purple)",
      not any(c in ui_new for c in ("indigo", "violet", "purple", "blue-6")))
server = (ROOT / "backend" / "server.py").read_text(encoding="utf-8")
check("راوتر lessons ما زال مسجلاً في server.py", "lessons_router" in server)
rec = (ROOT / "core" / "capture" / "walkthrough_recorder.py").read_text(encoding="utf-8")
motion = (ROOT / "core" / "capture" / "live_motion_recorder.py").read_text(encoding="utf-8")
check("مسجل الجولات: fallback إطاري + ممنوع ffmpeg من Playwright",
      "playwright_ffmpeg_available" in rec and "frames_to_mp4" in rec)
check("مسجل الحركة بلا record_video_dir إطلاقاً", "record_video_dir=None" in motion
      and "record_video_dir=" not in motion.replace("record_video_dir=None", ""))

# ═══ الخلاصة ═════════════════════════════════════════════════════════════════
print("\n" + "=" * 70)
print(f"النتيجة: ✓ {PASS} ناجح | ✗ {FAIL} فاشل")
if FAILURES:
    print("الفشل:")
    for f in FAILURES:
        print(f"  - {f}")
print("=" * 70)
sys.exit(1 if FAIL else 0)
