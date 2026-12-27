#!/usr/bin/env python3
"""scripts/test_wave6_smoke.py — اختبار دخاني شامل للـ Wave 6 (الفيديو المتقن).
================================================================================
يُثبت بأدلة تشغيل حقيقية (Zero False Positives — المادة 9):
  1) audit_egyptian_script يرفض: الخواجاتي المحرّم + حروف إنجليزية في tts_text
     + «ذكاء اصطناعي/AI» على M2Y + «وقف الخسارة/الستوب» على GLM + أرقام خارج Fact Pack.
  2) run_creative_stages بالوضع deterministic: brief + hooks_5 + winning_hook +
     مشاهد ثنائية الطبقة (tts_text بلا إنجليزي / screen_text مختصر) + critic_score.
  3) مسار التوجل: start (pause_after_script=True) → awaiting_approval → approve.
  4) recommend_egypt_slot (التوقيت المصري) + الذاكرة التسويقية ومنع التكرار
     + first_comment_ar لفيسبوك في publish_kit.
  5) GET/PUT /api/marketing/personas/voices + الملف المحلي مستبعد من Git
     + عينة النطق تفشل بصدق واضح عند غياب بيئة الصوت (لا نجاح مزيّف).
  6) quiz_countdown + pain_contrast في hyperframes_templates أوفلاين 100%.
التشغيل: python3 scripts/test_wave6_smoke.py   (exit 0 = نجاح كامل)
"""
from __future__ import annotations

import json
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient  # noqa: E402

from backend.server import app  # noqa: E402
from core.marketing import egypt_calendar, publish_kit  # noqa: E402
from core.marketing.audio_director import resolve_live_demo_image  # noqa: E402
from core.marketing.egyptian_director import (  # noqa: E402
    load_run_state, package_to_script_payload, run_creative_stages)
from core.marketing.egyptian_prompts import (  # noqa: E402
    BANNED_CLICHES, audit_egyptian_script)
from core.render import hyperframes_runner  # noqa: E402
from core.media import studio_library  # noqa: E402

PASSED: list = []
FAILED: list = []


def check(name: str, cond: bool, detail: str = "") -> None:
    if cond:
        PASSED.append(name)
        print(f"  ✅ {name}")
    else:
        FAILED.append(f"{name}: {detail}")
        print(f"  ❌ {name} — {detail}")


# ═════════════════════ 1) الحارس الحتمي المصري ═════════════════════
print("\n[1] audit_egyptian_script — حراس الهوية والصدق")

def _sc(*tts):  # سكريبت مختصر لمشاهد
    return {"scenes": [{"tts_text": t, "screen_text": "شاهد بنفسك"} for t in tts]}

cliche = _sc("أهلاً بكم في الفيديو ده")
check("rejects banned khawagati cliché (أهلاً بكم)",
      not audit_egyptian_script(cliche, "m2y")["ok"]
      and "أهلاً بكم" in audit_egyptian_script(cliche, "m2y")["violations_ar"][0])
check("rejects English letters inside tts_text",
      not audit_egyptian_script(_sc("افتح الـ Dashboard دلوقتي"), "m2y")["ok"])
check("rejects AI mention for M2Y Education",
      not audit_egyptian_script(_sc("المنصة بذكاء اصطناعي"), "m2y")["ok"])
check("rejects stop-loss mention for GLMinvestment",
      not audit_egyptian_script(_sc("حط وقف الخسارة تحت"), "glm", fact_pack={"x": 1})["ok"])
check("rejects fabricated number outside Fact Pack (GLM)",
      not audit_egyptian_script(_sc("السهم طلع 33.7 بالمية"), "glm", fact_pack={"egx": "+1.4%"})["ok"])
check("accepts honest Egyptian script with in-pack number (GLM)",
      audit_egyptian_script(
          {"scenes": [{"tts_text": "بص على السيولة بقى", "screen_text": "EGX30 +1.4%"}]},
          "glm", fact_pack={"egx30": "+1.4%"})["ok"])
check("BANNED_CLICHES has the full mandated list (12)",
      len(BANNED_CLICHES) == 12, str(len(BANNED_CLICHES)))

# ═════════════════════ 2) الحزمة الحتمية الفورية ═════════════════════
print("\n[2] run_creative_stages (deterministic) — 0 ثانية · 0 VRAM")

t0 = time.time()
pkg = run_creative_stages({"brand": "m2y", "column": "simulator_ad",
                           "title_ar": "محاكاة دايرة PLC"}, llm_mode="deterministic", job=None)
elapsed = time.time() - t0
check("deterministic package produced instantly", elapsed < 3.0, f"{elapsed:.2f}s")
check("package has brief + 5 hooks + winning hook",
      pkg["brief"] and len(pkg["hooks_5"]) == 5 and pkg["winning_hook"], str(pkg.get("run_id")))
check("4 dual-layer scenes (tts_text + screen_text) + persona",
      len(pkg["scenes"]) == 4 and pkg["persona"] == "mohandes_mawqe3"
      and all("tts_text" in s and "screen_text" in s for s in pkg["scenes"]))
check("tts_text layer has zero English letters",
      all(not any(c.isascii() and c.isalpha() for c in s["tts_text"]) for s in pkg["scenes"]))
check("screen_text layer is short (≤ 5 words)",
      all(len(str(s["screen_text"]).split()) <= 5 for s in pkg["scenes"]))
check("critic_score present + run state saved to outputs/director_runs",
      pkg["critic_score"] is not None
      and load_run_state(pkg["run_id"]) is not None
      and load_run_state(pkg["run_id"])["status"] == "script_ready")
payload = package_to_script_payload(pkg)
check("package converts to project script payload",
      payload["scenes"] and payload["narration_script"], payload["model"])

# ═════════════════════ 3) التقويم المصري + الذاكرة التسويقية ═════════════════════
print("\n[3] recommend_egypt_slot + marketing_memory")

for col, plat in (("liquidity_radar", "تليجرام"), ("saas_feature", "فيسبوك"),
                  ("school_trap", "تيك توك"), ("simulator_ad", "فيسبوك"),
                  ("cert_quiz", "لينكدإن")):
    s = egypt_calendar.recommend_egypt_slot("glm", col)
    check(f"slot policy for {col} (platforms + Cairo window)",
          bool(s["start_iso"]) and plat in s["platforms"] and "القاهرة" in s["label_ar"],
          s["label_ar"])
mem_before = egypt_calendar.MEMORY_PATH.read_text(encoding="utf-8") if egypt_calendar.MEMORY_PATH.exists() else "[]"
rec = egypt_calendar.record_production({"brand": "glm", "column": "liquidity_radar",
                                        "topic_key": "smoke_w6_topic", "winning_hook": "بص على السيولة",
                                        "persona": "ibn_el_balad", "critic_score": 90, "run_id": "smoke-w6"})
check("memory record saved with full fields",
      rec["topic_key"] == "smoke_w6_topic" and rec["date"] and rec["critic_score"] == 90)
check("get_recent_memory(brand) returns it",
      any(m["topic_key"] == "smoke_w6_topic" for m in egypt_calendar.get_recent_memory("glm")))
check("is_topic_recent blocks repetition",
      egypt_calendar.is_topic_recent("smoke_w6_topic", brand="glm")
      and not egypt_calendar.is_topic_recent("fresh_w6_topic", brand="glm"))

# ═════════════════════ 4) باقة النشر المصرية (first_comment_ar) ═════════════════════
print("\n[4] build_egypt_publish_kit — تكييف المنصات")

slot = egypt_calendar.recommend_egypt_slot("glm", "liquidity_radar")
kit = publish_kit.build_egypt_publish_kit(
    {"id": "w6", "brand": "glm", "title_ar": "بص على السيولة قبل ما تدخل", "aspect": "9:16",
     "params": {"cta_ar": ""}},
    {"winning_hook": "بص على السيولة قبل ما تدخل",
     "director_scenes": pkg["scenes"]},
    glm_fact_pack_available=True, egypt_slot=slot)
fb = kit["platforms"]["facebook"]
check("facebook post has NO link + separate first_comment_ar with canonical URL",
      "invest.m2y.net" not in str(fb["post"]) and "invest.m2y.net" in str(fb["first_comment_ar"]),
      str(fb["first_comment_ar"])[:80])
check("tiktok caption carries interaction question",
      bool(kit["platforms"]["tiktok_reels"]["question_ar"]))
check("youtube title is realistic Egyptian search style",
      "دليل الاستثمار" in str(kit["platforms"]["youtube"]["title"]))
check("linkedin/telegram carry Egyptian publish recommendation",
      all("publish_recommendation_ar" in kit["platforms"][p]
          for p in ("linkedin", "telegram")) and "القاهرة" in kit["platforms"]["telegram"]["publish_recommendation_ar"])
check("kit honesty validated + variant marked", kit["honesty"] == "validated" and kit["variant"] == "egyptian-wave6")
kit_m2y = publish_kit.build_egypt_publish_kit(
    {"id": "w6m", "brand": "m2y", "title_ar": "محاكاة PLC قبل المعمل", "aspect": "9:16",
     "params": {"cta_ar": ""}}, {"winning_hook": "جرب الدايرة على المتصفح", "director_scenes": []},
    glm_fact_pack_available=True, egypt_slot=egypt_calendar.recommend_egypt_slot("m2y", "simulator_ad"))
check("m2y kit passes honesty guard with zero AI mention",
      kit_m2y["honesty"] == "validated" and "ذكاء" not in json.dumps(kit_m2y, ensure_ascii=False))

# ═════════════════════ 5) قوالب Wave 6 البصرية ═════════════════════
print("\n[5] hyperframes templates: quiz_countdown + pain_contrast (أوفلاين)")

html = hyperframes_runner.build_hyperframes_html({
    "aspect": "9:16", "title_ar": "ت", "brand_name_ar": "ب", "cta_ar": "cta",
    "audio_rel": "", "beats_sec": [0.0, 0.5],
    "style_dna": {"pacing": "fast", "avg_cut_sec": 1.2},
    "scenes": [
        {"text": "جاوب قبل العد", "kind": "quiz_countdown", "count_value": "10", "duration_sec": 2},
        {"text": "الفرق بين الغلط والصح", "kind": "pain_contrast",
         "wrong_ar": "الحفظ بالسطر", "right_ar": "الفهم بالتجربة", "duration_sec": 2},
    ],
})
check("quiz_countdown renders glowing count badge", 'class="count-badge"' in html and ">10<" in html)
check("pain_contrast renders rose/emerald pair",
      'class="pain-wrong"' in html and 'class="pain-right"' in html)
check("still offline + identity colors only",
      "http://" not in html and not any(c in html for c in ("indigo", "violet", "purple")))
check("timeline contract intact", "window.__timelines.main" in html)
check("live demo asset resolution honest without live_url",
      resolve_live_demo_image("__no_brand__") == "")

# ═════════════════════ 6) الموجّه: الشخصيات + التوجل + الاعتماد ═════════════════════
print("\n[6] TestClient — personas/voices + pause_after_script → approve")

client = TestClient(app)
r = client.get("/api/marketing/personas/voices")
body = r.json()
check("GET personas/voices lists the 4 Egyptian personas",
      r.status_code == 200 and len(body["personas"]) == 4
      and {p["id"] for p in body["personas"]} == {"ibn_el_balad", "ostaz_shater", "mohandes_mawqe3", "coach_interview"},
      str(r.status_code))
voice_name = studio_library.ensure_default_voice()
r = client.put("/api/marketing/personas/voices",
               json={"persona": "coach_interview", "voice_file": voice_name})
vmap_file = ROOT / "config" / "voice_personas.local.json"
check("PUT saves real binding file", r.status_code == 200
      and vmap_file.is_file() and r.json()["mapping"].get("coach_interview") == voice_name)
ignored = subprocess.run(["git", "check-ignore", "-q", "config/voice_personas.local.json"],
                         cwd=str(ROOT)).returncode == 0
check("voice_personas.local.json is git-ignored", ignored)
r = client.put("/api/marketing/personas/voices",
               json={"persona": "coach_interview", "voice_file": ""})
check("PUT empty unsets binding honestly", r.status_code == 200 and "coach_interview" not in r.json()["mapping"])
from core.marketing import audio_director as _ad_mod
venv_py = _ad_mod._venv_python()
check("_venv_python preserves venv symlink (never resolves to /usr/bin)",
      ".venv-gpu" in str(venv_py) and not str(venv_py).startswith("/usr/bin"),
      str(venv_py))
_orig_venv_fn = _ad_mod._venv_python
_ad_mod._venv_python = lambda: ROOT / ".venv-nonexistent-smoke" / "bin" / "python"
try:
    r = client.post("/api/marketing/voices/audition",
                    json={"persona": "ibn_el_balad", "voice_file": voice_name})
    detail = str((r.json() or {}).get("detail") or "")
    check("audition fails LOUDLY without .venv-gpu (no fake success)",
          r.status_code == 502 and ("بيئة الصوت" in detail or "venv" in detail.lower()),
          f"{r.status_code} {detail[:80]}")

    # مسار التوجل الصغير كاملاً
    r = client.post("/api/marketing/director/start",
                    json={"brand": "glm", "column": "liquidity_radar", "llm_mode": "deterministic",
                          "render_engine": "hyperframes", "voice_engine": "habibi_clone",
                          "pause_after_script": True, "topic_hint": "سيولة سهم متداول"})
    check("director/start accepts the full graphical request", r.status_code == 200 and r.json().get("job_id"),
          r.text[:120])
    jid = r.json()["job_id"]
    for _ in range(60):
        st = client.get(f"/api/jobs/{jid}").json()
        if st.get("status") in ("done", "error"):
            break
        time.sleep(0.25)
    run_id = str((st.get("result") or {}).get("run_id") or "")
    check("pause_after_script landed on awaiting_approval + VRAM freed",
          st.get("status") == "done" and run_id
          and load_run_state(run_id)["status"] == "awaiting_approval"
          and client.get("/api/vram").json()["baton"]["stage"] == "idle",
          f"status={st.get('status')} run={run_id}")
    run = client.get(f"/api/marketing/director/{run_id}").json()
    check("run report exposes hooks + slot + critic for the owner",
          len(run.get("hooks_5") or []) == 5 and (run.get("egypt_slot") or {}).get("label_ar")
          and "critic_score" in run)
    ar = client.post(f"/api/marketing/director/{run_id}/approve", json={"selected_hook_index": 2})
    check("approve accepts selected hook and starts continuation job",
          ar.status_code == 200 and ar.json().get("job_id"), ar.text[:120])
    ajob = ar.json()["job_id"]
    for _ in range(120):
        ast = client.get(f"/api/jobs/{ajob}").json()
        if ast.get("status") in ("done", "error"):
            break
        time.sleep(0.5)
    err = str(ast.get("error") or "")
    check("continuation fails honestly without TTS venv (or completes with it)",
          ast.get("status") == "error" and "بيئة الصوت" in err,
          f"status={ast.get('status')} err={err[:100]}")
    check("GET /runs lists the new run", any(x["run_id"] == run_id for x in
          client.get("/api/marketing/director/runs").json()["runs"]))
finally:
    _ad_mod._venv_python = _orig_venv_fn

# ═════════════════════ 7) أمان المستودع ═════════════════════
print("\n[7] لا مسارات صلبة ولا ألوان محرّمة")

w6_files = [
    "core/marketing/egyptian_prompts.py", "core/marketing/egyptian_director.py",
    "core/marketing/audio_director.py", "core/marketing/egypt_calendar.py",
    "core/marketing/publish_kit.py", "backend/routers/director.py",
    "backend/server.py", "core/render/hyperframes_templates.py",
    "studio-ui/src/components/studio/MasterpieceDirectorPanel.tsx",
    "studio-ui/src/components/studio/MarketingDirectorHub.tsx",
]
bad_paths = [f for f in w6_files if "/home/" in (ROOT / f).read_text(encoding="utf-8")]
bad_colors = [f for f in w6_files if any(c in (ROOT / f).read_text(encoding="utf-8")
              for c in ("indigo", "violet", "purple"))]
check("no hardcoded /home/ paths in Wave 6 files", not bad_paths, str(bad_paths))
check("no forbidden colors (indigo/violet/purple)", not bad_colors, str(bad_colors))

# ═════════════════════ تنظيف + الخلاصة ═════════════════════
egypt_calendar.MEMORY_PATH.write_text(mem_before, encoding="utf-8")  # الذاكرة تعود كما كانت
vmap_file.unlink(missing_ok=True)

print("\n" + "=" * 64)
print(f"النتيجة: {len(PASSED)} ناجح | {len(FAILED)} فاشل")
if FAILED:
    print("الفشل:")
    for f in FAILED:
        print(f"  - {f}")
    sys.exit(1)
print("Wave 6 smoke: كل الادعاءات مثبتة بتشغيل حقيقي ✅")
sys.exit(0)
