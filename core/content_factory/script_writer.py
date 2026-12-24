"""script_writer.py — محرك كتابة السكربت بالعامية المصرية (Wave 1 + 1.2).

عميل LMStudio المحلي (يجرب 1234 ثم 1235 تلقائياً) بثلاثة أوضاع صوتية + حارس أرقام
صارم يمنع أي هلوسة خارج الـ Fact Pack + قوالب مصرية احتياطية لو LMStudio غير متصل.
Rule 27: visual_data يأتي من الـ Fact Pack حصراً، وشموع الرسوخ تُختصر للـ LLM.
"""
from __future__ import annotations

import json
import os
import re
import logging
from typing import Any, Dict, List, Optional, Tuple

from content_factory.official_brand import (
    build_social_kit, normalize_for_egyptian_tts,
)

logger = logging.getLogger(__name__)

VOICE_MODES = {"solo_male", "solo_female", "podcast"}
_HOST_M, _HOST_F = "host_m", "host_f"
_SCENE_KINDS = {"hook", "indices", "investor_flow", "candlestick_chart", "stock_card", "winning_chart", "lesson_point", "cta"}
_REL_TOL = 0.15  # هامش تقريب منطقي للنسب/الأسعار المقربة
_WORDS_PER_SEC = 2.5

_AR_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")
_NUM_TOKEN_RE = re.compile(r"-?\d+(?:\.\d+)?")
_LATIN_RE = re.compile(r"\b[A-Za-z]{2,10}\b")
_ALLOWED_LATIN = {"egx", "egx30", "egx70", "egx100", "egp", "usd", "sar", "kwd", "qar",
                  "us", "uk", "cpi", "pmi", "eps", "pe", "roe", "rr", "atr", "rsi", "tts"}

# Wave 1.2: بدون LMSTUDIO_BASE_URL — يجرب البورت 1234 ثم 1235 (جهاز المالك على 1235)
_DEFAULT_LMS_PORTS = ("http://127.0.0.1:1234/v1", "http://127.0.0.1:1235/v1")


class LMStudioClient:
    """عميل خفيف لـ LMStudio المحلي — فشل الاتصال ليس خطأ، بل حالة صادقة."""

    def __init__(self, base_url: Optional[str] = None, timeout: float = 12.0):
        explicit = str(base_url or os.environ.get("LMSTUDIO_BASE_URL") or "").strip().rstrip("/")
        self._candidates = [explicit] if explicit else list(_DEFAULT_LMS_PORTS)
        self.base_url = self._candidates[0]
        self.timeout = float(os.environ.get("LMSTUDIO_TIMEOUT", timeout))
        self._model_cache: Optional[str] = None

    def _request(self, method: str, path: str, payload: Optional[Dict] = None) -> Optional[Dict]:
        try:
            import requests
            url = f"{self.base_url}{path}"
            r = requests.request(method, url, json=payload, timeout=self.timeout)
            if r.status_code != 200:
                logger.warning("[LMStudio] %s %s → HTTP %s", method, path, r.status_code)
                return None
            return r.json()
        except Exception as exc:
            logger.warning("[LMStudio] %s %s failed: %s", method, path, exc)
            return None

    def is_available(self) -> bool:
        """Wave 1.2: يجرب البورتات المرشحة بالترتيب ويثبّت أول واحد يستجيب."""
        for cand in self._candidates:
            self.base_url = cand
            if self._request("GET", "/models") is not None:
                return True
        self.base_url = self._candidates[0]
        return False

    def list_models(self) -> List[str]:
        data = self._request("GET", "/models") or {}
        return [m.get("id") for m in (data.get("data") or []) if m.get("id")]

    def resolve_model(self) -> Optional[str]:
        if self._model_cache:
            return self._model_cache
        env = os.environ.get("LMSTUDIO_MODEL", "").strip()
        self._model_cache = env or next(iter(self.list_models() or []), None)
        return self._model_cache

    def chat(self, messages: List[Dict[str, str]], temperature: float = 0.7,
             max_tokens: int = 1800) -> Optional[str]:
        model = self.resolve_model()
        if not model:
            return None
        data = self._request("POST", "/chat/completions", {
            "model": model, "messages": messages,
            "temperature": temperature, "max_tokens": max_tokens,
            "stream": False,
        })
        try:
            return data["choices"][0]["message"]["content"]
        except Exception:
            return None


def _collect_allowed_numbers(obj: Any, acc: List[float]) -> None:
    """اجمع كل الأرقام الحقيقية + مشتقات المليون/المليار للتسامح. الدرجات الداخلية
    (score/confidence) مستثناة — ليست أرقاماً منطوقة وتمنع تسلل هلوسة قريبة."""
    if isinstance(obj, (int, float)) and not isinstance(obj, bool):
        v = float(obj)
        acc.append(v)
        if abs(v) >= 1000:
            acc.extend([v / 1e3, v / 1e6, v / 1e9])
    elif isinstance(obj, dict):
        for k, val in obj.items():
            if k in {"candles"} or (isinstance(k, str) and (k.endswith("_score") or k == "score")):
                continue
            _collect_allowed_numbers(val, acc)
    elif isinstance(obj, list):
        for item in obj:
            _collect_allowed_numbers(item, acc)


def _collect_allowed_tokens(fact_pack: Dict[str, Any]) -> List[str]:
    toks = set(_ALLOWED_LATIN)
    def _walk(obj: Any) -> None:
        if isinstance(obj, dict):
            for k, val in obj.items():
                if k in {"ticker", "symbol"} and val:
                    toks.add(str(val).upper())
                elif k in {"name", "name_ar"} and val:
                    for w in _LATIN_RE.findall(str(val)):
                        toks.add(w.upper())
                _walk(val)
        elif isinstance(obj, list):
            for item in obj:
                _walk(item)
    _walk(fact_pack)
    return sorted(toks)


def validate_script_against_facts(script_text: str,
                                  fact_pack: Dict[str, Any]) -> Tuple[bool, List[str]]:
    """حارس الأرقام: كل رقم/نسبة/رمز في النص يجب أن يكون في الـ Fact Pack."""
    if not script_text:
        return False, ["empty_script"]
    text = str(script_text).translate(_AR_DIGITS)
    allowed_acc: List[float] = []
    _collect_allowed_numbers(fact_pack, allowed_acc)
    toks = _collect_allowed_tokens(fact_pack)
    # أرقام داخل رموز مسموحة (EGX30 / EGX70 / BTC_USD...) ليست هلوسة — تُقص قبل الفحص
    for tok in toks:
        text = re.sub(rf"\b{re.escape(tok)}\b", " ", text, flags=re.IGNORECASE)
    violations = [f"number:{tok}" for tok in _NUM_TOKEN_RE.findall(text)
                  if not any(abs(float(tok) - a) <= _REL_TOL * max(1.0, abs(a))
                             for a in allowed_acc)]
    violations += [f"symbol:{lat}" for lat in _LATIN_RE.findall(text)
                   if lat.upper() not in set(toks) and lat.lower() not in _ALLOWED_LATIN]
    return (not violations), violations


def _speakers(voice_mode: str, scene_idx: int) -> str:
    if voice_mode == "solo_female":
        return _HOST_F
    if voice_mode == "podcast":
        return _HOST_M if scene_idx % 2 == 0 else _HOST_F
    return _HOST_M


def _est_sec(text: str) -> int:
    return max(2, round(len((text or "").split()) / _WORDS_PER_SEC))


def _fmt_pct(v: Optional[float]) -> str:
    if v is None:
        return "غير متاح"
    return f"{'+' if v >= 0 else ''}{v:.2f}%"


def _fmt_num(v: Optional[float], suffix: str = "") -> str:
    if v is None:
        return "غير متاح"
    if abs(v) >= 1e9:
        return f"{v/1e9:.2f} مليار{suffix}"
    if abs(v) >= 1e6:
        return f"{v/1e6:.2f} مليون{suffix}"
    return f"{v:,.2f}{suffix}"


def _flow_phrase(flows: Optional[Dict[str, Any]]) -> str:
    if not flows or not flows.get("flows"):
        return ""
    nice = {"egyptian": "المصريين", "arab": "العرب", "foreign": "الأجانب"}
    parts: List[str] = []
    for f in flows["flows"][:3]:
        nv = f.get("net_value")
        if nv is None or f.get("nationality") not in nice:
            continue
        kind = "مؤسسات" if f.get("investor_type") == "institutions" else "أفراد"
        verb = "اشترت صافي" if nv >= 0 else "باعت صافي"
        parts.append(f"{nice[f['nationality']]} {kind} {verb} {_fmt_num(abs(nv), ' جنيه')}")
    as_of = flows.get("data_as_of") or ""
    return f"بيانات الفلوس بتاريخ {as_of}: " + "، ".join(parts) if parts else ""


def _template_scenes(fp: Dict[str, Any], voice_mode: str) -> List[Dict[str, Any]]:
    """قوالب عامية مصرية احتياطية مبنية على الأرقام الفعلية فقط."""
    fmt, mkt = fp.get("format"), fp.get("market")
    scenes: List[Dict[str, Any]] = []

    def add(kind: str, text: str, visual: Optional[Dict] = None):
        scenes.append({"kind": kind, "spoken_text": text, "visual_data": visual})

    if fmt == "daily_recap":
        idx = fp.get("indices") or []
        hook_bits = []
        for i in idx[:1]:
            cp = i.get("change_pct")
            if cp is not None:
                nm = str(i.get("name_ar") or "")
                prefix = "" if nm.startswith("مؤشر") else "مؤشر "
                hook_bits.append(f"{prefix}{nm} {('حصل ارتفاع' if cp >= 0 else 'حصل هبوط')} {_fmt_pct(abs(cp))}")
        add("hook", "الوقفة دي هتخليك تعرف السوق ماشي فين النهاردة! " + "، ".join(hook_bits))
        if idx:
            add("indices", "المؤشرات قفلت كده: " + "، ".join(
                f"{i.get('name_ar')} على {i.get('value')} بنسبة {_fmt_pct(i.get('change_pct'))}" for i in idx),
                {"indices": idx})
        phrase = _flow_phrase(fp.get("investor_flows"))
        if phrase:
            add("investor_flow", phrase, {"investor_flows": fp.get("investor_flows")})
        for s in (fp.get("active_stocks") or [])[:3]:
            add("stock_card", f"سهم {s.get('name_ar')} شغال عند {s.get('price')} بنسبة {_fmt_pct(s.get('change_pct'))}",
                {"stock": s})
        add("cta", "لو عاجبك الكلام ده، تابعنا وادخل مجتمعنا — اللينكات تحت في أول تعليق.")
    elif fmt == "radar_charts":
        charts = fp.get("charts") or []
        c0 = charts[0] if charts else {}
        add("hook", f"رادار الفرص جاب ليك أقوى {len(charts)} شارتات حقيقية على شارتات تاريخية — تعالى نشوف!")
        for c in charts:
            levels = ""
            if c.get("support") is not None and c.get("resistance") is not None:
                levels = f" الدعم حوالي {c['support']} والمقاومة {c['resistance']}"
            if c.get("target") is not None: levels += f" والهدف {c['target']}"
            if c.get("stop") is not None: levels += f" والوقف {c['stop']}"
            add("candlestick_chart",
                f"سهم {c.get('name_ar')} بيسجل {c.get('price')} بنسبة {_fmt_pct(c.get('change_pct'))}.{levels}",
                {"chart": {k: c.get(k) for k in ("ticker", "name_ar", "candles", "support",
                                                 "resistance", "target", "stop", "rr_ratio",
                                                 "liquidity_score")}})
        add("cta", "الشارتات دي حقيقية من بياناتنا — والمسؤولية عليك دايماً. تابعنا لينكات تحت.")
    elif fmt == "winning_proof":
        trades = fp.get("trades") or []
        t0 = trades[0] if trades else {}
        ret0 = t0.get("return_pct")
        add("hook", f"شوف دي! صفقة موثقة حققت {_fmt_pct(ret0)} فعلية على سهم {t0.get('ticker')} — مش كلام، ده تاريخ حقيقي.")
        for t in trades[:3]:
            add("winning_chart",
                f"سهم {t.get('ticker')} دخلنا عند {t.get('entry_price')} وخرج عند {t.get('exit_price')} "
                f"بعائد {_fmt_pct(t.get('return_pct'))} في {t.get('days_held')} يوم تقريباً",
                {"chart": {"ticker": t.get("ticker"), "candles": t.get("candles"), "entry_date": t.get("entry_date"), "exit_date": t.get("exit_date")}})
        add("cta", "عايز تشوف التحليل قبل السوق؟ البوت في أول تعليق مستنيك.")
    else:  # academy_capsule
        lesson = fp.get("lesson") or {}
        ex = fp.get("example_stock")
        add("hook", f"كبسولة النهاردة من الأكاديمية: {lesson.get('title')} — دقيقتين وهتفهم!")
        for i, kp in enumerate((lesson.get("key_points") or [])[:4]):
            add("lesson_point", f"النقطة رقم {i + 1}: {kp}")
        if ex:
            add("stock_card", f"مثال حقيقي: سهم {ex.get('name_ar')} ساعتها بيتداول حوالي {ex.get('price')}",
                {"stock": ex})
        add("cta", "الدرس ده جزء من أكاديميتنا المجانية — اللينك تحت.")
    # إسناد المتحدث والمعرّفات
    for i, sc in enumerate(scenes):
        sc["id"] = f"s{i}"
        sc["speaker"] = _speakers(voice_mode, i)
        sc.setdefault("visual_data", None)
    return scenes


def _llm_prompt(fp: Dict[str, Any], voice_mode: str) -> Optional[str]:
    def _strip_candles(o: Any) -> Any:  # Wave 1.2: الشموع الخام ممنوعة للـ LLM — candles_count فقط
        if isinstance(o, dict):
            return {("candles_count" if k == "candles" and isinstance(v, list) else k):
                    (len(v) if k == "candles" and isinstance(v, list) else _strip_candles(v))
                    for k, v in o.items()}
        return [_strip_candles(x) for x in o] if isinstance(o, list) else o

    facts = json.dumps(_strip_candles(fp), ensure_ascii=False, default=str)
    persona = ("بودكاست حواري بين مذيع مصري (host_m) ومذيعة مصرية (host_f) — تبادل حديث طبيعي"
               if voice_mode == "podcast"
               else "مذيع مصري واحد يتكلم لوحده (male)" if voice_mode == "solo_male"
               else "مذيعة مصرية واحدة تتكلم لوحدها (female)")
    return (
        "أنت كاتب سكربتات فيديو بالعامية المصرية لقناة استثمارية. اكتب سكربت قصير (≤ 90 ثانية).\n"
        f"الصوت: {persona}.\n"
        "قواعد صارمة: (1) استخدم حصراً الأرقام والرموز الموجودة في Fact Pack — ممنوع اختراع أي رقم أو سهم.\n"
        "(2) عامية مصرية قاهرية 100% فقط (ممنوع تماماً كلمات خليجية/عراقية مثل «شنو» وممنوع حروف إنجليزية أو صينية داخل النص؛ اكتب اسم الشركة العربي name_ar). (3) أول 3 ثواني خطّاف قوي، 5 مشاهد قصيرة.\n"
        "(4) ردّ JSON فقط بالشكل: {\"hook\": \"...\", \"scenes\": [{\"kind\": \"hook|indices|investor_flow|"
        "candlestick_chart|stock_card|winning_chart|lesson_point|cta\", \"text\": \"...\"}]}\n\n"
        f"Fact Pack:\n{facts}"
    )


def _parse_llm_scenes(raw: Optional[str]) -> Optional[Tuple[str, List[Dict[str, str]]]]:
    if not raw:
        return None
    try:
        m = re.search(r"\{.*\}", raw, re.DOTALL)
        data = json.loads(m.group(0)) if m else json.loads(raw)
        hook = str(data.get("hook") or "").strip()
        scenes = [{"kind": str(s.get("kind") or "cta"), "text": str(s.get("text") or "").strip()}
                  for s in (data.get("scenes") or []) if s.get("text")]
        if hook and scenes:
            return hook, scenes
    except Exception as exc:
        logger.warning("[ScriptWriter] LLM parse failed: %s", exc)
    return None


def generate_script_package(fact_pack: Dict[str, Any], voice_mode: str = "solo_male",
                            use_llm: bool = True,
                            lmstudio: Optional[LMStudioClient] = None) -> Dict[str, Any]:
    """ولّد ScriptPackage كامل: hook + scenes + social_kit مع حارس أرقام صارم."""
    if voice_mode not in VOICE_MODES:
        raise ValueError(f"Unsupported voice_mode: '{voice_mode}'. Supported: {sorted(VOICE_MODES)}")
    if not fact_pack.get("available"):
        raise ValueError(f"Fact pack unavailable: {fact_pack.get('missing_reason')}")

    fmt, mkt = fact_pack.get("format"), fact_pack.get("market")
    scenes = _template_scenes(fact_pack, voice_mode)
    hook = scenes[0]["spoken_text"] if scenes else ""
    script_source, fallback_reason = "template_fallback", None

    if use_llm:
        client = lmstudio or LMStudioClient()
        raw = client.chat([
            {"role": "system", "content": "You are an Egyptian Arabic video script writer. Reply JSON only."},
            {"role": "user", "content": _llm_prompt(fact_pack, voice_mode)},
        ]) if client.is_available() else None
        parsed = _parse_llm_scenes(raw)
        if parsed:
            llm_hook, llm_scenes = parsed
            ok, violations = validate_script_against_facts(
                llm_hook + " " + " ".join(s["text"] for s in llm_scenes), fact_pack)
            if ok:
                hook = llm_hook
                # طوابير لكل kind: كل مشهد LLM يأخذ visual_data سهمه بالترتيب
                # (dict واحد كان يطمس الأسهم الأولى بشارت السهم الأخير — Wave 1.1)
                queues: Dict[str, List[Dict[str, Any]]] = {}
                for sc in scenes:
                    queues.setdefault(sc["kind"], []).append(sc)
                scenes = []
                seq = [{"kind": "hook", "text": llm_hook}] + llm_scenes
                for i, s in enumerate(seq):
                    kind = s["kind"] if s["kind"] in _SCENE_KINDS else "cta"
                    q = queues.get(kind) or []
                    if q:
                        base = q.pop(0)
                    elif kind != "hook" and queues.get("cta"):
                        base = queues["cta"].pop(0)
                    else:
                        base = {}
                    scenes.append({
                        "id": f"s{i}", "kind": kind, "speaker": _speakers(voice_mode, i),
                        "spoken_text": s["text"],
                        "visual_data": base.get("visual_data") if kind != "hook" else None,
                    })
                script_source = "lmstudio"
            else:
                fallback_reason = "number_guard_rejected"
                logger.warning("[ScriptWriter] Number Guard rejected LLM output: %s", violations[:5])
        elif raw is None:
            fallback_reason = "lmstudio_unavailable"
        else:
            fallback_reason = "llm_parse_error"

    tickers, ticker_map = [], {}
    def _tk(obj: Any) -> None:
        if isinstance(obj, dict):
            t = obj.get("ticker") or obj.get("symbol")
            nm = obj.get("name_ar") or obj.get("name")
            if t:
                tickers.append(str(t))
                if (nm := str(nm or "").strip()) and nm != str(t):
                    ticker_map[str(t)] = nm
            for v in obj.values(): _tk(v)
        elif isinstance(obj, list):
            for v in obj: _tk(v)
    _tk(fact_pack)

    for i, sc in enumerate(scenes):
        sc.setdefault("id", f"s{i}"); sc.setdefault("speaker", _speakers(voice_mode, i))
        sc.setdefault("visual_data", None); sc.setdefault("kind", "cta")
        sc["spoken_text_tts"] = normalize_for_egyptian_tts(sc["spoken_text"], ticker_names_ar=ticker_map)
        sc["estimated_sec"] = _est_sec(sc["spoken_text"])
        if sc["kind"] not in _SCENE_KINDS:
            sc["kind"] = "cta"

    highlights = [sc["spoken_text"] for sc in scenes[1:4]]
    social_kit = build_social_kit(fmt, mkt, hook, highlights, sorted(set(tickers))[:8])

    return {
        "format": fmt, "market": mkt, "voice_mode": voice_mode,
        "script_source": script_source, "fallback_reason": fallback_reason,
        "data_as_of": fact_pack.get("generated_at"),
        "hook": hook,
        "scenes": scenes,
        "total_estimated_sec": sum(s["estimated_sec"] for s in scenes),
        "social_kit": social_kit,
    }
