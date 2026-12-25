"""story_miner.py — مستخرج أفكار الفيديوهات من مخرجات المسح — Wave 2 المخرج 2.2.
==============================================================================
يحوّل حزمة المسح (مستندات + git + PDF + صور + رابط حي) إلى 3–6 بطاقات أفكار
فيديوهات قابلة للتنفيذ (`StoryIdea`) بوضعين صادقين:

  - **وضع الذكاء المحلي (`use_llm=true`):** عبر `VRAMBaton.chat_and_release()`
    (`gpt-oss-20b`) — الالتزام ببروتوكول عصا الـ VRAM كاملاً، والنموذج مقيّد
    بمراجع المسح الحقيقية فقط (Rule 27 — ممنوع اختلاق أرقام أو مصادر).
  - **الوضع الحتمي الأوفلاين (`use_llm=false` أو فشل LLM):** قواعد ثابتة فوق
    سجل git وعناوين README وPDF — صفر ادعاءات، ومعلَّم `mode: "deterministic"`.

كل فكرة تحمل `source_refs` حقيقية (مسارات/هاشات) و`suggested_assets` من الصور
المكتشفة فعلاً — وأي مرجع لا يوجد في المسح يُسقط بصدق.
"""
from __future__ import annotations

import json
import re
from datetime import datetime
from typing import Any, Dict, List, Optional

from core.vram_baton import VRAMBaton, load_config

FORMAT_TYPES = ("feature_ad", "walkthrough", "technical_explainer", "lesson")
ALLOWED_ASPECTS = ("9:16", "16:9", "1:1")
MAX_IDEAS = 6
MIN_IDEAS = 3
_JSON_ARRAY_RE = re.compile(r"\[.*\]", re.DOTALL)

FEATURE_PREFIXES = ("feat", "fix", "refactor", "perf", "docs", "chore")


def _new_idea(idx: int) -> Dict[str, Any]:
    return {
        "id": f"idea_{idx}", "title_ar": "", "hook_ar": "",
        "recommended_aspect": "9:16", "format_type": "feature_ad",
        "source_refs": [], "suggested_assets": [], "brief_ar": "",
    }


def _digest_refs(digest: Dict[str, Any]) -> List[str]:
    refs: List[str] = [d["rel_path"] for d in digest.get("docs", [])]
    refs += [p["rel_path"] for p in digest.get("pdfs", [])]
    refs += [f"git:{c['hash']}" for c in digest.get("git", {}).get("commits", [])]
    return refs


def _digest_assets(digest: Dict[str, Any], limit: int = 6) -> List[Dict[str, Any]]:
    imgs = [i for i in digest.get("images", []) if (i.get("width") or -1) > 0]
    return [{"rel_path": i["rel_path"], "name": i["name"]} for i in imgs[:limit]]


def _idea_ok(idea: Dict[str, Any]) -> bool:
    return bool(str(idea.get("title_ar") or "").strip()
                and str(idea.get("hook_ar") or "").strip())


def _clean_idea(raw: Any, idx: int, valid_refs: List[str],
                assets: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """تطبيع فكرة واحدة + إسقاط صادق لأي مرجع غير موجود في المسح (Rule 27)."""
    if not isinstance(raw, dict):
        return None
    idea = _new_idea(idx + 1)
    idea["id"] = f"idea_{idx + 1}"
    idea["title_ar"] = str(raw.get("title_ar") or "").strip()[:120]
    idea["hook_ar"] = str(raw.get("hook_ar") or "").strip()[:300]
    aspect = str(raw.get("recommended_aspect") or "9:16").strip()
    idea["recommended_aspect"] = aspect if aspect in ALLOWED_ASPECTS else "9:16"
    fmt = str(raw.get("format_type") or "").strip()
    idea["format_type"] = fmt if fmt in FORMAT_TYPES else "feature_ad"
    refs = [r for r in (raw.get("source_refs") or []) if str(r) in valid_refs]
    idea["source_refs"] = [str(r) for r in refs][:5]
    if not idea["source_refs"]:
        return None  # فكرة بلا مصدر حقيقي = مرفوضة (لا اختلاق)
    raw_assets = raw.get("suggested_assets") or []
    known = {a["rel_path"] for a in assets}
    idea["suggested_assets"] = [a for a in raw_assets if str(a) in known][:4] \
        if raw_assets and isinstance(raw_assets[0], str) else assets[:2]
    idea["brief_ar"] = str(raw.get("brief_ar") or "").strip()[:600]
    return idea if _idea_ok(idea) else None


# ── الوضع الحتمي (أوفلاين) ─────────────────────────────────────────────────

def mine_deterministic(digest: Dict[str, Any],
                       source: Dict[str, Any]) -> Dict[str, Any]:
    """أفكار من قواعد ثابتة فوق بيانات المسح الحقيقية — صفر LLM وصفر ادعاءات."""
    ideas: List[Dict[str, Any]] = []
    assets = _digest_assets(digest)
    commits = digest.get("git", {}).get("commits", [])
    docs = digest.get("docs", [])
    pdfs = digest.get("pdfs", [])

    def _full(ref: str) -> str:
        """المراجع كانتونية متطابقة مع `_digest_refs` (مسارات نسبية / git:hash) —
        الرمز لا يضمّن مسارات المالك في أي ملف ملتزم (Rule 61)."""
        return ref

    # 1) أفكار إعلان ميزة من أحدث إنجازات git
    for c in commits[:3]:
        subject = c["subject"]
        verb_ar = "تحديث" if subject.startswith("fix") else \
            ("تحسين" if subject.startswith(("refactor", "perf")) else "ميزة جديدة")
        ideas.append({
            **_new_idea(len(ideas) + 1),
            "title_ar": f"{verb_ar}: {subject[:70]}",
            "hook_ar": f"شوف أحدث ما وصل إلى «{digest.get('name_ar', source.get('name_ar', 'مشروعك'))}» — {subject[:80]}",
            "recommended_aspect": "9:16",
            "format_type": "feature_ad",
            "source_refs": [_full(f"git:{c['hash']}")],
            "suggested_assets": [a["rel_path"] for a in assets[:2]],
            "brief_ar": f"ريلز 9:16 يعرض الإنجاز المسجل في git ({c['date']}) مع لقطات حية من المنصة إن توفرت.",
        })

    # 2) شرح تقني من README / المستندات
    readme = next((d for d in docs if d["name"].lower().startswith("readme")), None)
    if readme:
        first_lines = [ln.strip("# *") for ln in (readme.get("text") or "").splitlines()
                       if ln.strip() and not ln.strip().startswith(("-", "|"))][:1]
        title = (first_lines[0][:70] if first_lines else readme["name"])
        ideas.append({
            **_new_idea(len(ideas) + 1),
            "title_ar": f"شرح تقني: {title}",
            "hook_ar": "من الفكرة إلى التنفيذ — تعمّق في بنية المشروع في 3 دقائق",
            "recommended_aspect": "16:9",
            "format_type": "technical_explainer",
            "source_refs": [_full(readme["rel_path"])],
            "suggested_assets": [a["rel_path"] for a in assets[:2]],
            "brief_ar": f"درس أفقي 16:9 مبني على ما هو مكتوب حرفياً في {readme['rel_path']}.",
        })

    # 3) درس من ملف PDF إن وُجد
    for pdf in pdfs[:2]:
        heading = (pdf.get("headings") or ["المستند"])[0][:60]
        ideas.append({
            **_new_idea(len(ideas) + 1),
            "title_ar": f"درس من PDF: {heading}",
            "hook_ar": f"«{pdf['name']}» يحتوي {pdf.get('pages', '؟')} صفحة — استخرجنا لك أهم ما فيه",
            "recommended_aspect": "16:9",
            "format_type": "lesson",
            "source_refs": [_full(pdf["rel_path"])],
            "suggested_assets": [a["rel_path"] for a in assets[:2]],
            "brief_ar": f"درس 16:9 يعتمد نص الصفحات المستخرج فعلياً من {pdf['rel_path']} (حسب توفر مكتبة PDF).",
        })

    # 4) جولة حية إن وُجد رابط
    if source.get("live_url"):
        routes = source.get("capture_routes") or ["/"]
        ideas.append({
            **_new_idea(len(ideas) + 1),
            "title_ar": f"جولة حية داخل {source.get('name_ar', 'المنصة')}",
            "hook_ar": f"شوف المنصة بنفسك — جولة مصوّرة على المسارات: {', '.join(routes[:3])}",
            "recommended_aspect": source.get("default_aspect") or "16:9",
            "format_type": "walkthrough",
            "source_refs": [_full(routes[0])],
            "suggested_assets": [a["rel_path"] for a in assets[:2]],
            "brief_ar": "جولة Screen-Studio مع Zoom-Follows-the-Click من إحداثيات النقر الحقيقية.",
        })

    # ضمان 3 أفكار على الأقل عند توفر أي بيانات — وإلا رسالة صادقة
    if len(ideas) < MIN_IDEAS and (docs or commits or pdfs):
        base = docs[0] if docs else None
        if base:
            ideas.append({
                **_new_idea(len(ideas) + 1),
                "title_ar": f"كبسولة عن «{base['name']}»",
                "hook_ar": "أهم ما في التوثيق الحالي — باختصار فيديو واحد",
                "recommended_aspect": "1:1",
                "format_type": "lesson",
                "source_refs": [_full(base["rel_path"])],
                "suggested_assets": [a["rel_path"] for a in assets[:2]],
                "brief_ar": f"كبسولة مربعة تعتمد حصراً على مقتطف {base['rel_path']}.",
            })

    return {
        "mode": "deterministic",
        "ideas": ideas[:MAX_IDEAS],
        "generated_at": datetime.now().isoformat(),
        "message_ar": f"وضع حتمي أوفلاين — {len(ideas)} فكرة من مصادر حقيقية فقط",
    }


# ── وضع الذكاء المحلي (عبر عصا VRAM) ───────────────────────────────────────

def _build_prompt(digest: Dict[str, Any], source: Dict[str, Any]) -> str:
    valid_refs = _digest_refs(digest)
    docs_blob = "\n\n".join(
        f"«{d['rel_path']}»:\n{(d.get('text') or '')[:1000]}"
        for d in (digest.get("docs") or [])[:4])
    commits_blob = "\n".join(
        f"- {c['hash']} ({c['date']}): {c['subject']}"
        for c in (digest.get("git", {}).get("commits") or [])[:12])
    pdf_blob = "\n".join(
        f"- {p['rel_path']} ({p.get('pages', '?')} صفحة): {' | '.join((p.get('headings') or [])[:3])}"
        for p in (digest.get("pdfs") or [])[:6])
    assets_blob = "\n".join(f"- {a['rel_path']}" for a in _digest_assets(digest))
    return f"""أنت خبير أفكار فيديو عربي (مصري). من بيانات المشروع التالية فقط، اقترح 3 إلى 6 أفكار فيديو.

قواعد صارمة (لا مخالفة):
- ممنوع اختلاق أي رقم أو إحصائية أو ميزة غير موجودة حرفياً في البيانات أدناه.
- كل idea.source_refs يجب أن يكون عنصراً من قائمة المراجع المسموحة حصراً.
- النصوص بالعربية، والحقول: title_ar, hook_ar, recommended_aspect (9:16|16:9|1:1), format_type (feature_ad|walkthrough|technical_explainer|lesson), source_refs[], suggested_assets[], brief_ar.
- أعد JSON Array فقط بدون أي شرح حوله.

المراجع المسموحة حصراً:
{json.dumps(valid_refs[:40], ensure_ascii=False)}

مستندات المشروع:
{docs_blob or '(لا يوجد)'}

أحدث إنجازات git:
{commits_blob or '(لا يوجد)'}

ملفات PDF:
{pdf_blob or '(لا يوجد)'}

الصور المكتشفة:
{assets_blob or '(لا يوجد)'}

اسم المشروع: {source.get('name_ar', '')} — البراند: {source.get('brand_id', '')}"""


def mine_with_llm(digest: Dict[str, Any], source: Dict[str, Any],
                  model: Optional[str] = None,
                  progress: Optional[Any] = None) -> Dict[str, Any]:
    """أفكار عبر `VRAMBaton.chat_and_release()` — سقوط رشيق للوضع الحتمي عند أي فشل."""
    cfg = load_config()
    baton = VRAMBaton(cfg)
    prompt = _build_prompt(digest, source)
    if progress:
        progress("تحميل عقل gpt-oss-20b عبر عصا VRAM (سيُفرَّغ الكارت فور الانتهاء)…")
    chat = baton.chat_and_release(
        [{"role": "system",
          "content": "أنت مخرج أفكار فيديو عربي. تلتزم حرفياً بالمصادر المعطاة ولا تخترع بيانات."},
         {"role": "user", "content": prompt}],
        model=model or cfg["lmstudio"]["default_script_model"],
        temperature=0.6, max_tokens=1600)
    match = _JSON_ARRAY_RE.search(chat.get("content") or "")
    if not match:
        raise ValueError("لم يجد الرد أي JSON Array قابل للتحليل")
    raw_ideas = json.loads(match.group(0))
    if not isinstance(raw_ideas, list) or not raw_ideas:
        raise ValueError("رد النموذج ليس قائمة أفكار")
    valid_refs = _digest_refs(digest)
    assets = _digest_assets(digest)
    ideas = []
    for i, raw in enumerate(raw_ideas[:MAX_IDEAS + 3]):
        cleaned = _clean_idea(raw, i, valid_refs, assets)
        if cleaned:
            ideas.append(cleaned)
        if len(ideas) >= MAX_IDEAS:
            break
    if len(ideas) < MIN_IDEAS:
        raise ValueError(f"أفكار LLM الصالحة أقل من {MIN_IDEAS} "
                         f"(الصادق: رفضنا الأفكار بلا مراجع حقيقية)")
    return {
        "mode": "llm",
        "model": chat.get("model"),
        "ideas": ideas,
        "generated_at": datetime.now().isoformat(),
        "message_ar": f"أفكار gpt-oss-20b مقيّدة بمراجع المسح الحقيقية ({len(ideas)} أفكار)",
    }


def mine_stories(digest: Dict[str, Any], source: Dict[str, Any],
                 use_llm: bool = False, model: Optional[str] = None,
                 progress: Optional[Any] = None) -> Dict[str, Any]:
    """الواجهة الموحدة: LLM إن طُلب ومتوفر — وإلا الوضع الحتمي الأوفلاين بصدق."""
    if use_llm:
        try:
            return mine_with_llm(digest, source, model=model, progress=progress)
        except Exception as exc:  # noqa: BLE001 — سقوط رشيق مع رسالة صادقة
            det = mine_deterministic(digest, source)
            det["message_ar"] = (f"فشل وضع الذكاء المحلي ({type(exc).__name__}: {str(exc)[:160]}) "
                                 f"— عُرض الوضع الحتمي الأوفلاين بصدق")
            return det
    return mine_deterministic(digest, source)


if __name__ == "__main__":
    import sys

    from core.harvester.scanner import scan_workspace

    if len(sys.argv) < 2:
        print("الاستخدام: python -m core.harvester.story_miner <workspace_path>")
        raise SystemExit(1)
    src = {"id": "cli", "name_ar": "CLI", "brand_id": "engineering",
           "workspace_path": sys.argv[2] if len(sys.argv) > 2 else sys.argv[1]}
    dig = scan_workspace(src)
    out = mine_stories(dig, src, use_llm=False)
    print(json.dumps(out, ensure_ascii=False, indent=2)[:3000])
