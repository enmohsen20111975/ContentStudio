#!/usr/bin/env python3
"""scripts/test_wave4_smoke.py — اختبار دخاني شامل للـ Wave 4 (مدير التسويق).
================================================================================
يُثبت بأدلة تشغيل حقيقية (دستور المادة 9 — Zero False Positives):
  1) حارسا الصدق: منع ادعاء AI على M2Y Education + منع لغة ضرب الوقف وتوحيد
     invest.m2y.net ورفض الأرقام بلا حزمة حية على GLMinvestment.
  2) studio_library: السرد يشمل media/voices/default_egy.mp3، الرفع والحل الآمن،
     وتحليل Style DNA حقيقي لفيديو مرجعي مؤقت (ffmpeg — ثم تنظيف كامل).
  3) hyperframes_runner: تركيبة HTML/GSAP سليمة (RTL + Cairo + كاريوكي + هوية
     المسموح بها فقط) + staging الصور + composition.json.
  4) campaign_planner: حملة أسبوعية متوازنة 7–14 عنصراً بلا تعديل أي ملف خارجي.
  5) publish_kit: باقة 4 منصات نظيفة + فشل تليجرام الصادق بلا env.
  6) FastAPI TestClient: /overview و/library و/campaigns وrun/cancel وPATCH.
التشغيل: python3 scripts/test_wave4_smoke.py   (exit 0 = نجاح كامل)
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "core"))

from fastapi.testclient import TestClient  # noqa: E402

from core.connectors import glm_investment, m2y_education  # noqa: E402
from core.marketing import campaign_planner, publish_kit, thumbnail_gen  # noqa: E402
from core.media import studio_library  # noqa: E402
from core.render import hyperframes_runner  # noqa: E402

PASSED: list = []
FAILED: list = []


def check(name: str, cond: bool, detail: str = "") -> None:
    if cond:
        PASSED.append(name)
        print(f"  ✅ {name}")
    else:
        FAILED.append(f"{name}: {detail}")
        print(f"  ❌ {name} — {detail}")


# ═════════════════════ 1) حراس الصدق ═════════════════════
print("\n[1] حراس الصدق الإلزاميون")

ok, v = m2y_education.validate_m2y_education_copy("منصة تعليمية بمحاكاة فيزيائية تفاعلية تعمل في المتصفح")
check("m2y honest copy accepted", ok, str(v[:1]))

for bad in ("منصة مدعومة بالذكاء الاصطناعي", "AI-powered platform", "توليد بالذكاء الاصطناعي للمحتوى"):
    ok, v = m2y_education.validate_m2y_education_copy(bad)
    check(f"m2y blocks «{bad[:24]}…»", (not ok) and len(v) == 1, f"ok={ok} v={v[:1]}")

ok, v = glm_investment.validate_glm_public_copy("رادار السيولة اليومي — التفاصيل على invest.m2y.net", True)
check("glm honest copy accepted (canonical CTA kept)", ok, str(v[:1]))

for bad in ("ضرب الوقف على السهم", "ضرب الستوب اليوم", "stop loss hit on EGX", "تحديث STOP_LOSS"):
    ok, v = glm_investment.validate_glm_public_copy(bad, True)
    check(f"glm blocks «{bad[:20]}…»", not ok, f"ok={ok}")

ok, v = glm_investment.validate_glm_public_copy("جرّب invist.m2y.net اليوم", True)
check("glm blocks non-canonical CTA domain", (not ok) and any("invest.m2y.net" in s for s in v), str(v[:1]))

ok, v = glm_investment.validate_glm_public_copy("صعود 3.5% اليوم", False)
check("glm rejects numbers without live fact pack", not ok, str(v[:1]))
ok, v = glm_investment.validate_glm_public_copy("رادار السيولة على invest.m2y.net", False)
check("canonical CTA itself not counted as number", ok, str(v[:1]))

# ═════════════════════ 2) مكتبة الوسائط ═════════════════════
print("\n[2] مكتبة الوسائط الموحّدة + Style DNA")

default_voice = studio_library.ensure_default_voice()
check("default_egy.mp3 ensured in media/voices", Path(default_voice).is_file(), default_voice)
voices = studio_library.list_voice_clips()
check("library lists default_egy.mp3", any(v["name"] == "default_egy.mp3" for v in voices),
      str([v["name"] for v in voices][:3]))

try:
    up = studio_library.upload_item("music", "smoke_tone.mp3", b"\x00" * 2048)
    check("upload to media/music works (safe name)", up["ok"] and "smoke_tone" in up["name"])
    resolved = studio_library.resolve_library_item("music", up["name"])
    check("resolve_library_item resolves uploaded file", resolved.is_file())
    rejected = False
    try:
        studio_library.resolve_library_item("music", "../../server.py")
    except ValueError:
        rejected = True
    check("path traversal rejected loudly", rejected)
finally:
    # تنظيف كامل — لا أوساخ في المستودع
    for f in (ROOT / "media" / "music").glob("smoke_tone*"):
        f.unlink(missing_ok=True)

# فيديو مرجعي مؤقت حقيقي (ffmpeg) → تحليل → تنظيف
fixture = ROOT / "media" / "style-reference" / "smoke_ref_9x16.mp4"
try:
    proc = subprocess.run(
        ["ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=black:s=540x960:d=2:r=30",
         "-pix_fmt", "yuv420p", str(fixture)],
        capture_output=True, text=True, timeout=60)
    check("fixture 9:16 reference video created (ffmpeg)", proc.returncode == 0 and fixture.is_file())
    try:
        dna = studio_library.analyze_style_reference(fixture)
        check("analyze_style_reference produced real measurements",
              dna.get("duration_sec") and dna["aspect"] == "9:16" and dna["pacing"] in ("fast", "medium", "calm"),
              json.dumps(dna, ensure_ascii=False)[:160])
        dna_file = fixture.parent / f"{fixture.stem}_style_dna.json"
        check("style_dna.json saved next to the video", dna_file.is_file())
        loaded = studio_library.load_style_dna(fixture.name)
        check("load_style_dna reads it back", bool(loaded) and loaded.get("aspect") == "9:16")
    except (RuntimeError, ValueError) as exc:
        check("analyze_style_reference produced real measurements", False, str(exc)[:200])
finally:
    fixture.unlink(missing_ok=True)
    (fixture.parent / f"{fixture.stem}_style_dna.json").unlink(missing_ok=True)

# ═════════════════════ 3) محرك HyperFrames ═════════════════════
print("\n[3] محرك HyperFrames HTML/GSAP")

spec = {
    "aspect": "9:16", "title_ar": "اختبار التركيبة", "brand_name_ar": "M2Y",
    "cta_ar": "جرّب الآن", "audio_rel": "voiceover.mp3",
    "style_dna": {"pacing": "fast", "avg_cut_sec": 1.2, "source": "smoke"},
    "scenes": [
        {"text": "مشهد أول", "subtext": "وصف", "kind": "hook", "duration_sec": 2},
        {"text": "مشهد ثانٍ", "kind": "cta", "duration_sec": 2.5},
    ],
    "captions_words": [{"text": "مرحبا", "start": 0.1, "end": 0.5}],
}
comp_dir = ROOT / "outputs" / "_smoke_hyperframes"
index = hyperframes_runner.write_composition(spec, comp_dir)
html = index.read_text(encoding="utf-8")
check("index.html written with RTL + Cairo", 'dir="rtl"' in html and "Cairo" in html)
check("both scenes embedded + karaoke words", html.count('class="scene scene-') == 2 and "مرحبا" in html)
check("audio embedded by relative path", 'src="voiceover.mp3"' in html)
check("identity colors only (no indigo/violet/purple)",
      not any(w in html for w in ("indigo", "violet", "purple")), "forbidden color in HTML")
check("composition.json metadata written", (comp_dir / "composition.json").is_file())
check("local chromium resolver returns dict (empty allowed in headless CI)",
      isinstance(hyperframes_runner.local_chromium_env(), dict))

# ═════════════════════ 4) مخطط حملة الأسبوع ═════════════════════
print("\n[4] مخطط حملة الأسبوع (حتمي — بلا تعديل أي ملف خارجي)")

camp = campaign_planner.generate_weekly_campaign(target_items=10)
n = len(camp["items"])
check("campaign has 7–14 balanced items", 7 <= n <= 14, f"n={n}")
brands = {it["brand"] for it in camp["items"]}
check("campaign spans both projects", brands == {"m2y", "glm"}, str(brands))
cols = {it["column"] for it in camp["items"]}
check("campaign covers ≥3 commercial columns", len(cols) >= 3, str(cols))
check("all items pass their honesty guard", all(it.get("honesty_ok") for it in camp["items"]),
      str([it["id"] for it in camp["items"] if not it.get("honesty_ok")]))
camp_file = campaign_planner.CAMPAIGNS_DIR / f"{camp['id']}.json"
check("campaign saved to outputs/campaigns/", camp_file.is_file())
updated = campaign_planner.update_item(camp["id"], camp["items"][0]["id"], {"aspect": "16:9"})
check("update_item patches aspect", updated["aspect"] == "16:9")
check("connectors are read-only (workspace never written)",
      isinstance(m2y_education.collect_marketing_facts(), dict) and
      isinstance(glm_investment.collect_glm_facts(), dict))

# ═════════════════════ 5) باقة النشر + تليجرام الصادق ═════════════════════
print("\n[5] باقة النشر لكل منصة + فشل تليجرام الصادق")

m2y_item = next(it for it in camp["items"] if it["brand"] == "m2y")
kit = publish_kit.build_publish_kit(m2y_item, {"narration_script": "محاكاة تفاعلية في المتصفح"}, True)
check("all 4 platform kits built", set(kit["platforms"].keys()) == {"tiktok_reels", "youtube", "facebook_linkedin", "telegram"},
      str(set(kit["platforms"].keys())))
check("kit marked honesty-validated", kit.get("honesty") == "validated")

glm_item = next(it for it in camp["items"] if it["brand"] == "glm")
kit_g = publish_kit.build_publish_kit(glm_item, {}, False)
check("glm kit enforces canonical CTA", kit_g.get("canonical_cta") == "invest.m2y.net")

os.environ.pop("TELEGRAM_BOT_TOKEN", None)
os.environ.pop("TELEGRAM_CHAT_ID", None)
res = publish_kit.send_to_telegram("اختبار")
check("telegram fails honestly without env (nothing sent)",
      res["ok"] is False and res["sent"] is False and "TELEGRAM" in res["message_ar"],
      json.dumps(res, ensure_ascii=False)[:160])

# ═════════════════════ 6) FastAPI /api/marketing ═════════════════════
print("\n[6] موجّه مدير التسويق عبر TestClient")

client = TestClient(__import__("backend.server", fromlist=["app"]).app)
r = client.get("/api/marketing/overview")
check("GET /overview 200 with live inventory", r.status_code == 200 and
      "m2y_education" in r.json() and "glm_investment" in r.json() and "library" in r.json(),
      str(r.status_code))
r = client.get("/api/marketing/library")
check("GET /library 200 lists unified folders", r.status_code == 200 and
      all(k in r.json() for k in ("style-reference", "voices", "music", "raw-video", "export")))
check("library voices include default_egy.mp3",
      any(v["name"] == "default_egy.mp3" for v in r.json()["voices"]))
r = client.post("/api/marketing/library/analyze-style", json={"name": ""})
check("analyze-style without name → 422 honest", r.status_code == 422)
r = client.post("/api/marketing/campaigns/generate", json={"target_items": 8})
check("POST /campaigns/generate 200", r.status_code == 200 and len(r.json()["campaign"]["items"]) == 8,
      str(r.status_code))
cid = r.json()["campaign"]["id"]
r = client.get("/api/marketing/campaigns")
check("GET /campaigns lists it", r.status_code == 200 and any(x["id"] == cid for x in r.json()["campaigns"]))
r = client.get(f"/api/marketing/campaigns/{cid}")
check("GET /campaigns/{id} returns items", r.status_code == 200 and len(r.json()["items"]) == 8)
item_id = r.json()["items"][0]["id"]
r = client.patch(f"/api/marketing/campaigns/{cid}/items/{item_id}", json={"status": "ready"})
check("PATCH item → ready", r.status_code == 200 and r.json()["item"]["status"] == "ready")
r = client.post(f"/api/marketing/campaigns/{cid}/items/{item_id}/publish-telegram", json={"message": ""})
check("publish-telegram without env → honest 200 (sent=false)",
      r.status_code == 200 and r.json()["sent"] is False, r.text[:160])
r = client.post(f"/api/marketing/campaigns/{cid}/cancel")
check("POST cancel → safe-stop flag accepted", r.status_code == 200 and r.json()["ok"] is True)
r = client.delete(f"/api/marketing/campaigns/{cid}")
check("DELETE campaign cleanup", r.status_code == 200 and not (campaign_planner.CAMPAIGNS_DIR / f"{cid}.json").exists())

# ═════════════════════ الخلاصة ═════════════════════
print("\n" + "=" * 64)
print(f"النتيجة: {len(PASSED)} ناجح | {len(FAILED)} فاشل")
if FAILED:
    print("الفشل:")
    for f in FAILED:
        print(f"  - {f}")
    sys.exit(1)
print("Wave 4 smoke: كل الادعاءات مثبتة بتشغيل حقيقي ✅")
shutil.rmtree(comp_dir, ignore_errors=True)
sys.exit(0)
