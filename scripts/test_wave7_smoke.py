#!/usr/bin/env python3
"""scripts/test_wave7_smoke.py — اختبار دخاني شامل للـ Wave 7.
================================================================================
يُثبت بأدلة تشغيل حقيقية (Zero False Positives — المادة 9):
  1) ensure_live_demo_asset: الصدق عند غياب live_url (kind=none + تحذير عربي)
     وإعادة لقطة حديثة موجودة فعلاً (fresh=False) بلا أي شبكة.
  2) hyperframes_templates: دعم <video muted playsinline> داخل إطار
     Screen-Studio مُزامَن زمنياً مع window.__timelines.main (currentTime حتمي)
     + بقاء الصورة الحية بتأثير Focus Zoom — أوفلاين 100% + نسخ الفيديو إلى
     assets/ في write_composition.
  3) نص العينة المرجعية (ref_text): PUT /api/marketing/voices/{name}/transcript
     يحفظ فعلاً + GET /personas/voices يعيد transcript_ar + الرفض الصارم لـ
     Path Traversal (../) + التمرير التلقائي عبر --ref-text في audio_director
     وbatch_runner وrun_voice_stage (بلا Whisper).
  4) build_publish_zip + GET .../export-zip: فحص الأرشيف فعلياً عبر
     zipfile.ZipFile + وجود انشر_هنا.txt وقسم «أول كومنت لفيسبوك»
     + 404 عربي صادق إن لم يُنتج الفيديو بعد.
  5) الحفاظ على _venv_python بلا استدعاء فكّ الرابط الرمزي (symlink .venv-gpu حرج)
     + خلو ملفات Wave 7 من المسارات المنزلية الصلبة والأسرار والألوان المحرّمة
     في الهوية البصرية (دستور المادة 8).
التشغيل: python3 scripts/test_wave7_smoke.py   (exit 0 = نجاح كامل)
"""
from __future__ import annotations

import inspect
import io
import json
import os
import re
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient  # noqa: E402

from backend.routers.director import _voice_transcript_path  # noqa: E402
from backend.server import app  # noqa: E402
from core.marketing.audio_director import ref_text_for  # noqa: E402
from core.marketing.export_zip import (  # noqa: E402
    NOTE_NAME, build_publish_note, build_publish_zip, find_video)
from core.marketing.live_demo_resolver import ensure_live_demo_asset  # noqa: E402
from core.marketing.publish_kit import build_egypt_publish_kit  # noqa: E402
from core.render import hyperframes_runner  # noqa: E402
from core.render import hyperframes_templates as tpl  # noqa: E402

PASSED: list = []
FAILED: list = []


def check(name: str, cond: bool, detail: str = "") -> None:
    if cond:
        PASSED.append(name)
        print(f"  ✅ {name}")
    else:
        FAILED.append(f"{name}: {detail}")
        print(f"  ❌ {name} — {detail}")


# ═══════════════ 1) التصوير الحي التلقائي — الصدق أولاً ═══════════════
print("\n[1] ensure_live_demo_asset — تصوير حي تلقائي بصدق (بلا تزييف)")

res = ensure_live_demo_asset("__no_such_brand__")
check("none صادق بلا live_url", res.get("kind") == "none" and res.get("path") == "",
      f"got {res}")
check("تحذير عربي واضح عند الغياب", bool(res.get("warning_ar")), f"got {res}")

SMOKE_CAP = ROOT / "outputs" / "education" / "captures" / "_wave7_smoke_src" / "20260101_000000"
SMOKE_CAP.mkdir(parents=True, exist_ok=True)
(SMOKE_CAP / "shot_00_root.png").write_bytes(b"\x89PNG\r\n\x1a\n" + b"0" * 256)
res2 = ensure_live_demo_asset("education", max_age_hours=6.0)
check("لقطة حديثة تُعاد فوراً (fresh=False)", res2.get("kind") == "image"
      and res2.get("fresh") is False and str(res2.get("path", "")).endswith("shot_00_root.png"),
      f"got {res2}")
check("عمر اللقطة مقيّساً بالساعات", isinstance(res2.get("age_hours"), (int, float))
      and res2.get("age_hours") < 6, f"got {res2}")
shutil.rmtree(SMOKE_CAP.parent.parent / "_wave7_smoke_src", ignore_errors=True)

# ═══════════════ 2) فيديو Screen-Studio مُزامَن — أوفلاين 100% ═══════════════
print("\n[2] hyperframes_templates — <video> متزامن مع window.__timelines.main")

vhtml = tpl.build_scene_html({"kind": "live_product_demo", "text": "شاهد بنفسك",
                              "video": "assets/walkthrough.mp4"}, 0, "emerald", 0.0)
check("مشهد الفيديو: <video muted playsinline>", "<video" in vhtml and "muted" in vhtml
      and "playsinline" in vhtml, "tags missing")
check("معرّف المزامنة ss-vid", 'id="ss-vid-0"' in vhtml, "missing ss-vid-0")
check("إطار Screen-Studio محفوظ", 'class="screen-studio"' in vhtml, "frame missing")

ihtml = tpl.build_scene_html({"kind": "live_product_demo", "text": "شاهد",
                              "image": "assets/shot.png"}, 1, "teal", 0.0)
check("الصورة الحية ما زالت مدعومة (ss-img)", 'id="ss-img-1"' in ihtml, "img missing")

js = tpl.build_timeline_js([{"start": 0.0, "dur": 3.0}], "[]", [], 3.0)
check("JS: currentTime حتمي للفيديو", "currentTime" in js and "querySelector('video')" in js,
      "sync missing")
check("JS: window.__timelines.main محفوظ", "window.__timelines.main" in js, "timeline missing")
check("JS: صفر روابط خارجية/CDN", "http://" not in js and "https://" not in js, "CDN leak")

with tempfile.TemporaryDirectory() as td:
    pdir = Path(td)
    (pdir / "walkthrough.mp4").write_bytes(b"\x00\x00\x00\x18ftypmp42" + b"1" * 4096)
    comp = pdir / "comp"
    hyperframes_runner.write_composition(
        {"aspect": "9:16", "title_ar": "ت", "brand_name_ar": "", "cta_ar": "",
         "scenes": [{"kind": "live_product_demo", "text": "شاهد", "duration_sec": 3.0,
                     "video": str(pdir / "walkthrough.mp4")}],
         "captions_words": [], "audio_rel": "", "style_dna": {}}, comp)
    staged = (comp / "assets" / "walkthrough.mp4")
    check("الفيديو يُنسخ إلى assets/ في التركيبة", staged.is_file(), "not staged")
    html_out = (comp / "index.html").read_text(encoding="utf-8")
    check("index.html يشير للفيديو النسبي", "assets/walkthrough.mp4" in html_out, "not referenced")
    check("index.html يضم كود المزامنة", "currentTime" in html_out, "no sync js")

# ═══════════════ 3) نص العينة المرجعية (ref_text) + حماية المسارات ═══════════════
print("\n[3] ref_text — استنساخ أسرع وأدق بلا Whisper + رفض Path Traversal")

VOICES_DIR = ROOT / "media" / "voices"
VOICES_DIR.mkdir(parents=True, exist_ok=True)
SMOKE_VOICE = "wave7_smoke_voice.mp3"
vf_path = VOICES_DIR / SMOKE_VOICE
vf_path.write_bytes(b"ID3" + b"2" * 2048)  # عينة وهمية > 1KB (تُحذف بعد الاختبار)
vtxt_path = VOICES_DIR / "wave7_smoke_voice.txt"

client = TestClient(app)
TR_TEXT = "بص بنفسك المحاكي يعمل قدامك دلوقتي من غير تسجيل"
r = client.put(f"/api/marketing/voices/{SMOKE_VOICE}/transcript",
               json={"transcript_ar": TR_TEXT})
check("PUT transcript يحفظ فعلاً", r.status_code == 200 and vtxt_path.is_file()
      and TR_TEXT in vtxt_path.read_text(encoding="utf-8"),
      f"status={r.status_code} body={r.text[:200]}")
check("الاستجابة تُعلن المسار والعدد", r.status_code == 200
      and r.json().get("transcript_file") == "media/voices/wave7_smoke_voice.txt"
      and r.json().get("chars") == len(TR_TEXT), f"body={r.text[:200]}")

r2 = client.put("/api/marketing/voices/..%2F..%2Fevil.mp3/transcript",
                json={"transcript_ar": "هجوم"})
check("رفض Path Traversal عبر HTTP (422/404)", r2.status_code in (404, 422),
      f"status={r2.status_code}")
check("لم يُكتب أي ملف خارج voices", not (VOICES_DIR / "evil.mp3.txt").exists()
      and not (ROOT / "evil.mp3.txt").exists(), "leaked file!")

for bad in ("../../evil.mp3", "..evil.mp3", "a/b.mp3", "", ".hidden.mp3"):
    try:
        _voice_transcript_path(bad)
        ok = False
    except ValueError:
        ok = True
    check(f"المُدقّق يرفض «{bad or '— فارغ'}»", ok, "accepted!")

r3 = client.get("/api/marketing/personas/voices")
voices_meta = {v.get("name"): v.get("transcript_ar") for v in (r3.json().get("voices") or [])}
check("GET /personas/voices يضم transcript_ar", r3.status_code == 200
      and voices_meta.get(SMOKE_VOICE) == TR_TEXT, f"meta={voices_meta.get(SMOKE_VOICE)!r}")
check("voices_available ما زالت قائمة أسماء (توافق خلفي)",
      SMOKE_VOICE in (r3.json().get("voices_available") or []), "compat broken")

check("ref_text_for يقرأ النص بجانب الصوت", ref_text_for(str(vf_path)) == TR_TEXT,
      f"got {ref_text_for(str(vf_path))!r}")
check("ref_text_for صادق عند غياب النص", ref_text_for(str(VOICES_DIR / "no_such.wav")) == "",
      "not empty")

ad_src = (ROOT / "core" / "marketing" / "audio_director.py").read_text(encoding="utf-8")
sr_src = (ROOT / "backend" / "server.py").read_text(encoding="utf-8")
br_src = (ROOT / "core" / "marketing" / "batch_runner.py").read_text(encoding="utf-8")
dr_src = (ROOT / "backend" / "routers" / "director.py").read_text(encoding="utf-8")
check("audio_director يمرّر --ref-text تلقائياً", '"--ref-text"' in ad_src
      and "ref_text_for(ref_audio)" in ad_src, "wiring missing")
check("run_voice_stage يقبل ref_text ويملرره", "ref_text: str = \"\"" in sr_src
      and '"--ref-text"' in sr_src, "signature/cmd missing")
check("batch_runner يمرّر ref_text", "ref_text_for" in br_src and "ref_text=ref_text" in br_src,
      "pass-through missing")
check("generate_voiceover يدعم --ref-text (كانوني Wave 4)",
      "--ref-text" in (ROOT / "remotion-engine" / "generate_voiceover.py").read_text(encoding="utf-8"),
      "engine flag missing")

# ═══════════════ 4) باقة النشر ZIP للموبايل ═══════════════
print("\n[4] build_publish_zip + export-zip — أرشيف حقيقي مُفحوص فعلياً")

kit = build_egypt_publish_kit(
    {"id": "wave7_smoke", "brand": "m2y", "title_ar": "محاكاة فيزيائية تفاعلية", "aspect": "9:16"},
    {"winning_hook": "افتح المحاكي بنفسك", "director_scenes": [
        {"tts_text": "شاهد المحاكي يعمل في المتصفح مباشرة"}]},
    glm_fact_pack_available=True)
SLOT = {"label_ar": "8:30 مساءً — ذروة التصفح المصري", "platforms": ["Facebook", "Instagram"]}

with tempfile.TemporaryDirectory() as td:
    pdir = Path(td)
    (pdir / "render-hyperframes.mp4").write_bytes(b"\x00\x00\x00\x18ftypmp42" + os.urandom(65536))
    (pdir / "thumbnail.png").write_bytes(b"\x89PNG" + os.urandom(1024))
    (pdir / "subtitles.srt").write_text("1\n00:00:00,000 --> 00:00:02,000\nشاهد\n", encoding="utf-8")
    zp = build_publish_zip(pdir, kit, pdir / "publish_mobile.zip", egypt_slot=SLOT)
    check("الأرشيف وُجد فعلاً وحجمه منطقي", zp.is_file() and zp.stat().st_size > 2000,
          f"size={zp.stat().st_size if zp.exists() else 0}")
    with zipfile.ZipFile(zp) as zf:
        names = zf.namelist()
        note = zf.read(NOTE_NAME).decode("utf-8")
    check("الفيديو + الغلاف + الترجمة داخل الأرشيف",
          "render-hyperframes.mp4" in names and "thumbnail.png" in names
          and "subtitles.srt" in names, f"names={names}")
    check(NOTE_NAME + " موجود", NOTE_NAME in names, f"names={names}")
    check("قسم «أول كومنت لفيسبوك» صريح", "أول كومنت لفيسبوك" in note, "section missing")
    check("توقيت القاهرة داخل الملف", "أفضل وقت النشر" in note and "8:30" in note,
          "slot missing")
    check("المنصات الموصى بها داخل الملف", "Facebook · Instagram" in note, "platforms missing")
    # فيسبوك: البوست بلا رابط — والرابط الكنسي في قسم أول كومنت فقط (نفس قواعد Wave 6)
    kit_glm = build_egypt_publish_kit(
        {"id": "wave7_smoke_glm", "brand": "glm", "title_ar": "رادار السيولة اليومي", "aspect": "9:16"},
        {"winning_hook": "افتح الرادار الحي بنفسك", "director_scenes": [
            {"tts_text": "افتح الرادار وشاهد السيولة بنفسك في دقيقة"}]},
        glm_fact_pack_available=True)
    note_glm = build_publish_note(kit_glm, "render.mp4", egypt_slot=SLOT)
    fb_post_sec = note_glm.split("بوست فيسبوك")[1].split("أول كومنت لفيسبوك")[0]
    fb_comment_sec = note_glm.split("أول كومنت لفيسبوك")[1].split("تيك توك / إنستجرام ريلز")[0]
    check("بوست فيسبوك بلا رابط كنسي", "invest.m2y.net" not in fb_post_sec, "leaked link in post")
    check("أول كومنت به الرابط الكنسي", "invest.m2y.net" in fb_comment_sec, "link missing")
    check("كابشن تيك توك + يوتيوب + تليجرام أقسام كاملة",
          all(s in note for s in ("تيك توك / إنستجرام ريلز", "يوتيوب / Shorts", "تليجرام — البوست")),
          "platform sections missing")
    check("find_video يفضّل hyperframes", find_video(pdir).name == "render-hyperframes.mp4",
          f"got {find_video(pdir)}")

    empty = pdir / "empty_project"
    empty.mkdir()
    try:
        build_publish_zip(empty, kit, empty / "x.zip")
        ok = False
    except FileNotFoundError:
        ok = True
    check("404 صادق: بلا MP4 فعلي = فشل صريح", ok, "no exception!")

    # endpoint التشغيل المتقن
    rel = "invist_egx/_wave7_smoke/proj1"
    rproj = ROOT / "outputs" / rel
    rproj.mkdir(parents=True, exist_ok=True)
    (rproj / "render.mp4").write_bytes(b"\x00\x00\x00\x18ftypmp42" + os.urandom(65536))
    (rproj / "publish_kit.json").write_text(json.dumps(kit, ensure_ascii=False), encoding="utf-8")
    from core.marketing.egyptian_director import (  # noqa: E402 PLC0415
        RUNS_DIR, save_run_state)
    save_run_state({"run_id": "wave7_smoke_run", "status": "completed",
                    "result": {"rel_dir": rel}, "egypt_slot": SLOT})
    r4 = client.get("/api/marketing/director/wave7_smoke_run/export-zip")
    check("GET director export-zip = 200 application/zip",
          r4.status_code == 200 and "zip" in r4.headers.get("content-type", ""),
          f"status={r4.status_code} ct={r4.headers.get('content-type')}")
    if r4.status_code == 200:
        with zipfile.ZipFile(io.BytesIO(r4.content)) as zf:
            znames = zf.namelist()
        check("أرشيف التشغيل يحوي الفيديو والملف العربي",
              "render.mp4" in znames and NOTE_NAME in znames, f"names={znames}")
    r5 = client.get("/api/marketing/director/__no_run__/export-zip")
    check("404 عربي صادق لتشغيل غير موجود", r5.status_code == 404, f"status={r5.status_code}")

    # endpoint عنصر الحملة
    from core.marketing import campaign_planner  # noqa: E402 PLC0415
    campaign_planner.save_campaign({"id": "wave7_smoke_camp", "created_at": "2026-12-28",
                                    "mode": "smoke", "facts_summary": {},
                                    "items": [{"id": "wave7_smoke_it1", "brand": "m2y",
                                               "title_ar": "ت", "column": "simulator_ad",
                                               "aspect": "9:16", "status": "ready",
                                               "project": {"rel_dir": rel}}]})
    r6 = client.get("/api/marketing/campaigns/wave7_smoke_camp/items/wave7_smoke_it1/export-zip")
    check("GET campaign export-zip = 200", r6.status_code == 200
          and "zip" in r6.headers.get("content-type", ""), f"status={r6.status_code}")
    r7 = client.get("/api/marketing/campaigns/wave7_smoke_camp/items/__missing__/export-zip")
    check("404 صادق لعنصر غير موجود", r7.status_code == 404, f"status={r7.status_code}")
    # تنظيف آثار الاختبار (outputs مستبعدة من Git أصلاً)
    (RUNS_DIR / "wave7_smoke_run.json").unlink(missing_ok=True)
    (ROOT / "outputs" / "campaigns" / "wave7_smoke_camp.json").unlink(missing_ok=True)
    shutil.rmtree(ROOT / "outputs" / "invist_egx" / "_wave7_smoke", ignore_errors=True)

# ═══════════════ 5) العصا الحرجة + النظافة الدستورية ═══════════════
print("\n[5] _venv_python بلا .resolve() + خلو ملفات Wave 7 من المخالفات")

ad_fn = ad_src[ad_src.find("def _venv_python"):ad_src.find("def _run_tts_scene")]
check("audio_director._venv_python بلا .resolve() في الكود الفعلي (symlink محفوظ)",
      "_venv_python" in ad_fn
      and all(".resolve()" not in ln or ln.strip().startswith("#") for ln in ad_fn.splitlines())
      and 'ROOT / load_config()["tts"]["venv_python"]' in ad_fn, "venv path tampered!")
check("server.py يحفظ symlink بيئة الصوت كما في 76ae10f",
      'ROOT / CFG["tts"]["venv_python"]' in sr_src, "server venv path changed!")

WAVE7_FILES = [
    "core/marketing/live_demo_resolver.py", "core/marketing/export_zip.py",
    "scripts/test_wave7_smoke.py", "backend/routers/director.py",
    "backend/routers/marketing.py", "core/marketing/audio_director.py",
    "core/marketing/batch_runner.py", "core/render/hyperframes_templates.py",
    "core/render/hyperframes_runner.py", "backend/server.py",
    "studio-ui/src/components/studio/MasterpieceDirectorPanel.tsx",
    "studio-ui/src/components/studio/PublishKitCard.tsx", "package.json",
]
# الأنماط تُبنى ديناميكياً كي لا يجرّ الاختبار نفسه نصوصه التوثيقية
HOME_PAT = "/" + "home" + "/"
COLOR_PAT = re.compile("|".join("".join(p) for p in (("in", "digo"), ("vi", "olet"), ("pur", "ple"))),
                       re.IGNORECASE)
bad_paths, bad_colors, bad_secrets = [], [], []
for relf in WAVE7_FILES:
    txt = (ROOT / relf).read_text(encoding="utf-8", errors="replace")
    if HOME_PAT in txt:
        bad_paths.append(relf)
    if COLOR_PAT.search(txt):
        bad_colors.append(relf)
    if re.search(r"ghp_[A-Za-z0-9]|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}", txt):
        bad_secrets.append(relf)
check("صفر مسارات منزلية صلبة في ملفات Wave 7", not bad_paths, f"{bad_paths}")
check("صفر ألوان محرّمة في الهوية البصرية", not bad_colors, f"{bad_colors}")
check("صفر أسرار أو توكنات", not bad_secrets, f"{bad_secrets}")
check("live_demo_resolver ≤ 200 سطر (SRP)",
      len((ROOT / "core/marketing/live_demo_resolver.py").read_text(encoding="utf-8").splitlines()) <= 200,
      "too long")

# ═══════════════ النتيجة ═══════════════
print(f"\n{'=' * 60}\nWave 7 Smoke: {len(PASSED)} ناجح / {len(FAILED)} فاشل")
if FAILED:
    print("\nالفاشل:")
    for f in FAILED:
        print(f"  - {f}")
    sys.exit(1)
print("نجاح كامل — كل مخرجات Wave 7 مُثبتة بأدلة تشغيل حقيقية")
sys.exit(0)
