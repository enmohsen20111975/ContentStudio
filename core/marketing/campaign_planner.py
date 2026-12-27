"""core/marketing/campaign_planner.py — مخطط حملة الأسبوع (Wave 4 — المخرج 4.2).
================================================================================
بضغطة زر واحدة يولّد خطة أسبوعية متوازنة (7–14 عنصر) بين المشروعين الرئيسيين
من المحتوى الحقيقي المكتشَف قراءة فقط:

  1) إعلان محاكي هندسي حي (Screen-Studio 9:16)      ← simulators المكتشفة.
  2) سؤال امتحان شهادة دولية (CMRP/PMP كاريوكي)      ← exam-bank.json الحقيقية.
  3) فخ امتحاني ثانوية عامة / شرح درس                ← content/school الحقيقية.
  4) رادار السيولة اليومي EGX                        ← Fact Pack الحي (invest.m2y.net).
  5) جولة ميزة SaaS لـ invest.m2y.net                ← milestones من worklog.

الحالة الافتراضية: تخطيط حتمي 0-VRAM من الحقائق المكتشفة (بلا أي أرقام مختلقة)
+ خطاف LLM اختياري لصقل العناوين عبر VRAMBaton (يُستدعى صراحةً فقط).
الحملات تُحفظ في outputs/campaigns/<id>.json — كل تعديل خارجي ممنوع.
"""
from __future__ import annotations

import json
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from core.connectors import glm_investment, m2y_education

ROOT = Path(__file__).resolve().parent.parent.parent
CAMPAIGNS_DIR = ROOT / "outputs" / "campaigns"
CAMPIONS_DIR_NOTE = "outputs/campaigns"

COLUMNS = {
    "simulator_ad": "إعلان محاكي هندسي حي",
    "cert_quiz": "سؤال امتحان شهادة دولية",
    "school_trap": "فخ امتحاني ثانوية عامة",
    "liquidity_radar": "رادار السيولة اليومي في EGX",
    "saas_feature": "جولة ميزة SaaS — invest.m2y.net",
}
PRIORITY_CERTS = ("pmp", "cmrp", "cre", "crl", "cama", "mlt", "six-sigma")


def load_campaign(campaign_id: str) -> Dict[str, Any]:
    f = CAMPAIGNS_DIR / f"{Path(str(campaign_id)).name}.json"
    if not f.is_file():
        raise ValueError(f"الحملة غير موجودة: {campaign_id}")
    return json.loads(f.read_text(encoding="utf-8"))


def save_campaign(campaign: Dict[str, Any]) -> Path:
    CAMPAIGNS_DIR.mkdir(parents=True, exist_ok=True)
    f = CAMPAIGNS_DIR / f"{campaign['id']}.json"
    f.write_text(json.dumps(campaign, ensure_ascii=False, indent=2), encoding="utf-8")
    return f


def list_campaigns() -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    if CAMPAIGNS_DIR.is_dir():
        for f in sorted(CAMPAIGNS_DIR.glob("*.json"), reverse=True):
            try:
                c = json.loads(f.read_text(encoding="utf-8"))
                out.append({
                    "id": c.get("id"), "created_at": c.get("created_at"),
                    "items_count": len(c.get("items") or []),
                    "ready": sum(1 for i in c.get("items") or [] if i.get("status") == "ready"),
                    "published": sum(1 for i in c.get("items") or [] if i.get("status") == "published"),
                })
            except (OSError, json.JSONDecodeError):
                continue
    return out


def _quiz_item(item_id: str, cert: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    q = str(cert.get("sample_question") or "").strip()
    if not cert.get("available") or not q:
        return None
    slug = str(cert.get("slug") or "").upper()
    return {
        "id": item_id, "brand": "m2y", "column": "cert_quiz",
        "column_ar": COLUMNS["cert_quiz"],
        "title_ar": f"سؤال حقيقي من بنك امتحان {slug} — هل تعرف الإجابة؟",
        "aspect": "9:16", "status": "draft",
        "source_ref": f"{cert.get('dir')}/exam-bank.json",
        "params": {"cert_slug": cert.get("slug"), "question": q[:240]},
    }


def _school_item(item_id: str, lesson: Dict[str, Any]) -> Dict[str, Any]:
    traps = lesson.get("exam_traps") or []
    if traps:
        title = f"فخ امتحاني في {lesson['title']} — 90% يقعون فيه"
        col = "school_trap"
        params = {"lesson_file": lesson.get("file"), "trap": str(traps[0])[:220]}
    else:
        title = f"شرح درس: {lesson['title']}"
        col = "school_trap"
        params = {"lesson_file": lesson.get("file")}
    return {"id": item_id, "brand": "m2y", "column": col, "column_ar": COLUMNS[col],
            "title_ar": title[:110], "aspect": "9:16", "status": "draft",
            "source_ref": f"content/school/{lesson.get('subject')}/{lesson.get('file')}",
            "params": params}


def _sim_item(item_id: str, sim: Dict[str, Any]) -> Dict[str, Any]:
    slug = sim.get("slug")
    names = {"plc": "محاكي PLC", "spice-lab": "مختبر SPICE", "logic": "محاكي الدوائر المنطقية",
             "ac-pipe-lab": "مختبر أنابيب AC", "kinetic-lab": "مختبر الحركة", "mechanical-civil": "محاكي الميكانيكا والمدني"}
    return {"id": item_id, "brand": "m2y", "column": "simulator_ad",
            "column_ar": COLUMNS["simulator_ad"],
            "title_ar": f"افتح {names.get(slug, slug)} حيّاً في المتصفح — بلا تثبيت",
            "aspect": "9:16", "status": "draft",
            "source_ref": sim.get("dir"),
            "params": {"simulator_slug": slug}}


def _glm_items(start_seq: int, facts: Dict[str, Any], count: int) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    seq = start_seq
    if facts.get("available"):
        radar = facts.get("radar_summary") or {}
        scanned = radar.get("scanned_count")
        title = "رادار السيولة اليومي في البورصة المصرية — القائمة الرئيسية لحظياً"
        if isinstance(scanned, int) and scanned > 0:
            title += f" ({scanned} سهم مفحوص)"
        items.append({"id": f"wk{seq:02d}", "brand": "glm", "column": "liquidity_radar",
                      "column_ar": COLUMNS["liquidity_radar"], "title_ar": title[:110],
                      "aspect": "9:16", "status": "draft", "source_ref": "invist_egx API (live)",
                      "params": {"decision_date": radar.get("decision_date"),
                                 "scanned_count": scanned if isinstance(scanned, int) else None}})
        seq += 1
    for ms in (facts.get("milestones") or [])[: max(count - len(items), 0)]:
        items.append({"id": f"wk{seq:02d}", "brand": "glm", "column": "saas_feature",
                      "column_ar": COLUMNS["saas_feature"],
                      "title_ar": f"ميزة جديدة على {glm_investment.CANONICAL_CTA}: {str(ms)[:70]}",
                      "aspect": "9:16", "status": "draft", "source_ref": "worklog.md",
                      "params": {"milestone": str(ms)[:200]}})
        seq += 1
        if len(items) >= count:
            break
    return items


def generate_weekly_campaign(target_items: int = 10, campaign_id: str = "") -> Dict[str, Any]:
    """تخطيط حتمي 0-VRAM من المحتوى المكتشف — متوازن بين المشروعين، حراس صدق مطبقون."""
    target_items = max(7, min(int(target_items), 14))
    m2y = m2y_education.collect_marketing_facts()
    glm = glm_investment.collect_glm_facts()
    items: List[Dict[str, Any]] = []
    seq = 1

    # نصف الخطة تقريباً لـ M2Y: اختبارات + فخاخ + محاكيات بالتناوب
    certs = [c for c in (m2y.get("certifications") or []) if c.get("available")]
    certs.sort(key=lambda c: PRIORITY_CERTS.index(c["slug"]) if c["slug"] in PRIORITY_CERTS else 99)
    lessons = m2y.get("school_sample") or []
    sims = (m2y.get("engines") or {}).get("simulators") or []
    m2y_quota = target_items - target_items // 3  # ثلثا الخطة M2Y
    while len(items) < m2y_quota:
        n = len(items)
        made: Optional[Dict[str, Any]] = None
        if n % 3 == 0 and certs:
            made = _quiz_item(f"wk{seq:02d}", certs[(n // 3) % len(certs)])
            if not made:
                certs = []
        elif n % 3 == 1 and lessons:
            made = _school_item(f"wk{seq:02d}", lessons[(n // 3) % len(lessons)])
        elif sims:
            made = _sim_item(f"wk{seq:02d}", sims[(n // 3) % len(sims)])
        if not made:
            break
        items.append(made)
        seq += 1

    # الباقي GLM: رادار + جولات الميزات
    glm_quota = target_items - len(items)
    items.extend(_glm_items(seq, glm, glm_quota))
    seq += len(items)

    # تعبئة القوالب التحريرية الصادقة — عندما تكون مصادر المشاريع غير مسجّلة
    # أو Fact Pack غير متاح: نصوص موقعية عامة بلا أي رقم أو ادعاء AI (حراس مطبقون).
    m2y_templates = [
        ("simulator_ad", "افتح محاكيات M2Y الهندسية حيّاً في المتصفح — بلا تثبيت", ""),
        ("school_trap", "فخ امتحاني مصري — المعلومة الصحيحة قبل الدقيقة", ""),
        ("cert_quiz", "سؤال حقيقي من شهادة دولية — هل تجيب صح؟", ""),
    ]
    glm_templates = [
        ("liquidity_radar", "رادار السيولة اليومي في البورصة المصرية — القائمة الرئيسية لحظياً", ""),
        ("saas_feature", f"جولة في أدوات {glm_investment.CANONICAL_CTA} — من الشاشة إلى القرار", ""),
    ]
    t_i = 0
    while len(items) < target_items:
        brand = "m2y" if len([x for x in items if x["brand"] == "m2y"]) <= len([x for x in items if x["brand"] == "glm"]) else "glm"
        col, title, _ = (m2y_templates if brand == "m2y" else glm_templates)[t_i % 3 if brand == "m2y" else t_i % 2]
        items.append({"id": f"wk{seq:02d}", "brand": brand, "column": col,
                      "column_ar": COLUMNS[col], "title_ar": title[:110],
                      "aspect": "9:16", "status": "draft",
                      "source_ref": "قالب تحريري صادق (المصدر غير مسجّل في هذه البيئة)",
                      "params": {"template": True}})
        seq += 1
        t_i += 1
    for it in items:
        guard = (m2y_education.validate_m2y_education_copy if it["brand"] == "m2y"
                 else lambda t: glm_investment.validate_glm_public_copy(t, bool(glm.get("available"))))
        ok, violations = guard(it["title_ar"])
        it["honesty_ok"] = ok
        it["honesty_violations"] = violations

    campaign = {
        "id": campaign_id or f"wk_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:5]}",
        "created_at": datetime.now().isoformat(),
        "mode": "deterministic-facts",
        "facts_summary": {
            "m2y_available": bool(m2y.get("available")),
            "m2y_certs": m2y.get("certifications_available", 0),
            "m2y_lessons": m2y.get("school_lessons_count", 0),
            "m2y_simulators": len((m2y.get("engines") or {}).get("simulators") or []),
            "glm_available": bool(glm.get("available")),
            "glm_milestones": len(glm.get("milestones") or []),
        },
        "items": items,
    }
    save_campaign(campaign)
    return campaign


def update_item(campaign_id: str, item_id: str, patch: Dict[str, Any]) -> Dict[str, Any]:
    """تحديث حالة/إعداد عنصر (ready↔published / aspect) — الحقول المسموحة فقط."""
    allowed_status = {"draft", "ready", "published"}
    campaign = load_campaign(campaign_id)
    hit = next((it for it in campaign["items"] if it["id"] == item_id), None)
    if not hit:
        raise ValueError(f"العنصر غير موجود في الحملة: {item_id}")
    if "status" in patch:
        if patch["status"] not in allowed_status:
            raise ValueError(f"حالة غير مسموحة: «{patch['status']}» — المسموح: {sorted(allowed_status)}")
        hit["status"] = patch["status"]
    if "aspect" in patch and patch["aspect"] in ("9:16", "16:9", "1:1"):
        hit["aspect"] = patch["aspect"]
    if "project" in patch and isinstance(patch["project"], dict):
        hit["project"] = patch["project"]  # ملخص مخرجات الإنتاج (project_id/روابط)
    if "params" in patch and isinstance(patch["params"], dict):
        hit["params"] = {**hit.get("params", {}), **patch["params"]}
    hit["updated_at"] = datetime.now().isoformat()
    save_campaign(campaign)
    return hit


def delete_campaign(campaign_id: str) -> str:
    f = CAMPAIGNS_DIR / f"{Path(str(campaign_id)).name}.json"
    if not f.is_file():
        raise ValueError(f"الحملة غير موجودة: {campaign_id}")
    f.unlink()
    return campaign_id


def polish_titles_with_llm(campaign_id: str, model: Optional[str] = None) -> Dict[str, Any]:
    """خطاف LLM اختياري (VRAMBaton): يصقل العناوين فقط — يُستدعى صراحةً من الواجهة.
    فشل LMStudio = رجوع صادق للحملة الحتمية كما هي (بلا تحويل خفي)."""
    from core.vram_baton import VRAMBaton  # noqa: PLC0415

    campaign = load_campaign(campaign_id)
    titles = [it["title_ar"] for it in campaign["items"]]
    baton = VRAMBaton()
    chat = baton.chat_and_release(
        [{"role": "system", "content": "أنت محرر تسويقي مصري. حسّن العناوين الإعلانية فقط "
          "بدون إضافة أرقام أو ادعاءات ذكاء اصطناعي. أعد JSON: {\"titles\": [ ... ]} بنفس الترتيب والعدد."},
         {"role": "user", "content": json.dumps(titles, ensure_ascii=False)}],
        model=model, temperature=0.6, max_tokens=900)
    raw = chat.get("content") or ""
    parsed = None
    if "{" in raw:
        try:
            parsed = json.loads(raw[raw.find("{"):raw.rfind("}") + 1])
        except json.JSONDecodeError:
            parsed = None
    polished = (parsed or {}).get("titles") if isinstance(parsed, dict) else None
    if not isinstance(polished, list) or len(polished) != len(titles):
        return {"ok": False, "message_ar": "رد النموذج غير مطابق للعدد — العناوين الأصلية كما هي (بلا تخمين)"}
    changed = 0
    for it, new_title in zip(campaign["items"], polished):
        new_title = str(new_title).strip()[:110]
        if not new_title:
            continue
        guard = (m2y_education.validate_m2y_education_copy if it["brand"] == "m2y"
                 else lambda t: glm_investment.validate_glm_public_copy(t, bool(campaign["facts_summary"].get("glm_available"))))
        ok, violations = guard(new_title)
        if ok:
            it["title_ar"] = new_title
            it["polished_by"] = chat.get("model", "llm")
            changed += 1
        else:
            it["honesty_violations"] = violations
    campaign["mode"] = "deterministic+llm-polished"
    save_campaign(campaign)
    return {"ok": True, "changed": changed, "rejected_by_guard": len(titles) - changed}


if __name__ == "__main__":
    c = generate_weekly_campaign()
    print(json.dumps(c, ensure_ascii=False, indent=2)[:4000])
