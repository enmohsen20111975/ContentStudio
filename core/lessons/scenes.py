"""scenes.py — بناة المشاهد لكل قسم (Wave 9B — المخرج 2.2، محدّث Wave 9C).
================================================================================
من كتلة بلوك واحدة أو درس قسم واحد إلى قائمة LessonScene — النصوص من الملف
الحقيقي حصراً، والنبرة من الخريطة القانونية TONE_BY_BLOCK بلا استثناء.

Wave 9C: كل tts_text يمرّ إلزامياً عبر normalize_for_tts (يفكّ قوائم Python
وينظّف LaTeX والوحدات)، و screen_text يبقى برموزه الرياضية كما في الملف،
و worked-example يُفكّك إلى 4 خطوات متسلسلة (معطيات/قانون/تعويض/ناتج)."""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from core.lessons.scene_types import (ANSWER_TONE, EXAM_TRAP, LessonScene,
                                      QUIZ_TONE, TONE_BY_BLOCK, WE_STEP_TITLES,
                                      _LETTERS_AR, _QUIZ_THINKING_SEC, _dur_hint,
                                      _lang_text, _split_sentences)
from core.lessons.tts_normalizer import join_value, normalize_for_tts


def _step(key: str, text: str, lang: str) -> Optional[Dict[str, Any]]:
    """خطوة واحدة من المثال المحلول — نص شاشة أصلي + نص نطق مطبّع + مدة تقديرية."""
    text = join_value(text)
    if not text:
        return None
    t_ar, t_en = WE_STEP_TITLES[key]
    return {"key": key, "title_ar": t_ar, "title_en": t_en, "text": text,
            "tts_text": normalize_for_tts(f"{t_ar}: {text}", "ar" if lang != "en" else "en"),
            "duration_hint_sec": _dur_hint(f"{t_ar} {text}", "step_by_step", 2.2)}


def _worked_steps(block: Dict[str, Any], lang: str, warn: List[str]) -> List[Dict[str, Any]]:
    """تفكيك worked-example إلى 4 خطوات متسلسلة من حقول الملف الحقيقية حصراً:
    المعطيات (given) ← القانون (خطوة موسومة قانون/formula) ← التعويض (باقي
    الخطوات) ← الناتج (result). ما غاب يُسقط بصدق — بلا خطوات مختلقة (Rule 27)."""
    steps_src = [join_value(s if not isinstance(s, dict)
                            else f"{(s or {}).get('label') or ''}: {(s or {}).get('detail') or ''}")
                 for s in (block.get("steps") or [])]
    steps_src = [s.strip(" :") for s in steps_src if s.strip(" :")]
    formula_kw = ("قانون", "القانون", "law", "formula", "معادلة")
    subst_kw = ("تعويض", "substitut", "حساب")

    def _labeled(kws) -> List[int]:
        return [i for i, s in enumerate(steps_src)
                if any(k in s.lower() or k in s for k in kws)]
    f_idx = _labeled(formula_kw)
    s_idx = [i for i, _ in enumerate(steps_src) if i not in f_idx]
    # الناتج: result إن وُجد وإلا آخر خطوة تبقى (بلا ازدواج)
    result = join_value(block.get("result"))
    if not result and s_idx and not f_idx:
        last = steps_src[s_idx[-1]]
        if any(k in last.lower() for k in ("النتيجة", "الناتج", "الإجابة", "answer", "result")):
            result = last.split(":", 1)[-1].strip()
            s_idx = s_idx[:-1]
    out: List[Dict[str, Any]] = []
    given = block.get("given")
    if isinstance(given, list) and not given:
        given = None
    st = _step("given", given if given else "", lang)
    if st:
        out.append(st)
    if f_idx:
        st = _step("formula", ". ".join(steps_src[i].split(":", 1)[-1] for i in f_idx), lang)
        if st:
            out.append(st)
    if s_idx:
        st = _step("substitution", ". ".join(steps_src[i] for i in s_idx), lang)
        if st:
            out.append(st)
    st = _step("answer", result, lang)
    if st:
        out.append(st)
    if not out:
        warn.append("مثال محلول بلا خطوات حقيقية — أُسقط بصدق")
    return out


def _scene_of_block(idx: int, block: Dict[str, Any], lang: str,
                    sw: List[str]) -> Optional[LessonScene]:
    btype = str(block.get("type") or "")
    tone = TONE_BY_BLOCK.get(btype)
    if not tone:
        sw.append(f"نوع بلوك غير مدعوم «{btype}» — أُسقط بصدق (بلا اختراع مشهد)")
        return None
    warn: List[str] = []
    sid = f"blk{idx:02d}_{btype}"
    if btype == "heading":
        t, l = _lang_text(block.get("text"), block.get("textEn", ""), lang, btype, warn)
        return LessonScene(sid, btype, tone, tts_text=normalize_for_tts(t, l),
                           screen_text=t,
                           duration_hint_sec=_dur_hint(t, tone, 2.5), lang=l, warnings_ar=warn)
    if btype == "paragraph":
        # Wave 9C — بعض فقرات الفيزياء list وليست str: join_value يفكّها أولاً
        t, l = _lang_text(join_value(block.get("text")), join_value(block.get("textEn")),
                          lang, btype, warn)
        return LessonScene(sid, btype, tone, tts_text=normalize_for_tts(t, l),
                           screen_text=t, screen_lines=_split_sentences(t),
                           duration_hint_sec=_dur_hint(t, tone, 4.0), lang=l,
                           warnings_ar=warn)
    if btype == "formula":
        t = str(block.get("latex") or "").strip()
        if not t:
            sw.append("بلوك formula بلا latex — أُسقط بصدق")
            return None
        # Wave 9C — الشاشة تحفظ LaTeX الجميل، والنطق عربي مطبّع (أوم/في/بيساوي)
        sl = "en" if lang == "en" else "ar"
        return LessonScene(sid, btype, tone, tts_text=normalize_for_tts(t, sl),
                           screen_text=t, formula=t,
                           duration_hint_sec=_dur_hint(t, tone, 4.0), lang=sl,
                           warnings_ar=warn)
    if btype == "worked-example":
        title, l = _lang_text(block.get("title"), block.get("titleEn", ""), lang, btype, warn)
        steps = _worked_steps(block, lang, warn)
        if not steps:
            return None
        tts = " ".join(s["tts_text"] for s in steps)
        dur = round(sum(s["duration_hint_sec"] for s in steps)
                    + 0.4 * max(0, len(steps) - 1), 1)
        return LessonScene(sid, btype, tone, tts_text=tts, screen_text=title,
                           screen_lines=[f"{i + 1}. {s['title_ar']}: {s['text']}"
                                         for i, s in enumerate(steps)],
                           steps=steps, duration_hint_sec=max(dur, _dur_hint(tts, tone, 6.0)),
                           lang=l, warnings_ar=warn)
    if btype == "exam-tip":
        t, l = _lang_text(block.get("tip"), block.get("tipEn", ""), lang, btype, warn)
        trap = EXAM_TRAP["en"] if l == "en" else EXAM_TRAP["ar"]
        return LessonScene(sid, btype, tone, tts_text=normalize_for_tts(f"{trap} {t}", l),
                           screen_text=trap, screen_lines=[t],
                           duration_hint_sec=_dur_hint(t, tone, 4.0), lang=l,
                           warnings_ar=warn)
    # قوائم: list / key-points / callout / mind-map / diagram
    items: List[str] = []
    if btype == "list":
        items = [str(x) for x in block.get("items") or []]
    elif btype == "key-points":
        items = [str(x) for x in block.get("items") or []]
    elif btype == "callout":
        items = [f"{block.get('title') or ''}: {block.get('text') or ''}".strip(": ")]
    elif btype == "mind-map":
        items = [f"{b.get('label')}: {' — '.join(str(c) for c in (b.get('children') or [])[:2])}".strip(": ")
                 for b in block.get("branches") or []]
    elif btype == "diagram":
        items = [str(block.get("caption") or "")] if block.get("caption") else []
    items = [i for i in items if i.strip()]
    if not items:
        sw.append(f"بلوك «{btype}» بلا عناصر حقيقية — أُسقط بصدق")
        return None
    tts = " | ".join(items)
    t, l = (tts, "ar") if lang != "en" else _lang_text(tts, "", lang, btype, warn)
    return LessonScene(sid, btype, tone, tts_text=normalize_for_tts(t, l),
                       screen_text=str(block.get("title") or ""), screen_lines=items[:6],
                       duration_hint_sec=_dur_hint(t, tone, 4.0), lang=l, warnings_ar=warn)


def _quiz_scenes(qs: List[Dict[str, Any]], lang: str, max_q: int,
                 storyboard_warn: List[str], label_ar: str = "سؤال") -> List[LessonScene]:
    """سؤال + اختيارات + وقفة تفكير 2.5ث + مشهد إجابة وتعليل ومرجع — حتى max_q."""
    scenes: List[LessonScene] = []
    for q in qs[:max_q]:
        warn: List[str] = []
        qt, ql = _lang_text(q.get("textAr") or q.get("promptAr") or q.get("question"),
                            q.get("textEn"), lang, "quiz", warn)
        opts = [str(o) for o in (q.get("options") or q.get("optionsAr") or []) if str(o).strip()]
        opts_en = [str(o) for o in (q.get("optionsEn") or []) if str(o).strip()]
        if lang == "en" and opts_en:
            opts = opts_en
            ql = "en"
        elif lang == "en":
            warn.append("الاختيارات بلا نسخة إنجليزية حقيقية — عُرضت عربية بصدق")
        ci = int(q.get("correctIndex", -1))
        if ci < 0 or ci >= len(opts):
            storyboard_warn.append("سؤال بلا إجابة صحيحة صالحة — أُسقط بصدق (لا تخمين)")
            continue
        expl_src = (q.get("explanationAr") or q.get("explanation") or "")
        expl_steps = q.get("explanationSteps") or q.get("explanationStepsAr") or []
        expl, el = _lang_text(expl_src or " | ".join(str(s) for s in expl_steps),
                              q.get("explanationEn"), lang, "answer", warn)
        ref = str(q.get("reference") or "").strip()
        correct = opts[ci]
        q_tts = normalize_for_tts(
            f"{qt}. " + " ".join(f"{_LETTERS_AR[i]}) {o}" for i, o in enumerate(opts) if i < 4),
            "ar" if ql != "en" else "en")
        scenes.append(LessonScene(
            f"q{len(scenes) + 1}_quiz", "quiz", QUIZ_TONE, tts_text=q_tts,
            screen_text=qt, screen_lines=list(opts)[:4], options=list(opts)[:4],
            correct_index=ci, reference=ref, lang=ql, warnings_ar=warn,
            duration_hint_sec=_dur_hint(q_tts, QUIZ_TONE, 6.0) + _QUIZ_THINKING_SEC))
        a_warn: List[str] = []
        a_tts = normalize_for_tts(
            f"الإجابة الصحيحة: {correct}. {expl}" + (f" — المرجع: {ref}" if ref else ""),
            "ar" if el != "en" else "en")
        scenes.append(LessonScene(
            f"q{len(scenes)}_answer", "answer", ANSWER_TONE, tts_text=a_tts,
            screen_text=f"الإجابة: {correct}", screen_lines=[expl] if expl else [],
            correct_index=ci, explanation=expl, reference=ref, lang=el,
            warnings_ar=a_warn,
            duration_hint_sec=_dur_hint(a_tts, ANSWER_TONE, 5.0)))
    return scenes


def _school_scenes(les: Dict[str, Any], lang: str, warn: List[str]) -> List[LessonScene]:
    """الثانوية: أهداف + تشبيه + شرح معمق + معادلات + أمثلة + ملاحظات + بلوكس."""
    scenes: List[LessonScene] = []
    idx = 0

    def add(sc: Optional[LessonScene]) -> None:
        nonlocal idx
        if sc:
            scenes.append(sc)
            idx += 1

    objs_ar = [str(o) for o in (les.get("objectivesAr") or [])]
    if objs_ar:
        objs_en = [str(o) for o in (les.get("objectivesEn") or [])]
        t, l = (("\n".join(objs_en), "en") if lang == "en" and objs_en else
                ("\n".join(objs_ar), "ar"))
        if lang == "en" and not objs_en:
            t = "\n".join(objs_ar)
            l = "ar"
        warn_obj: List[str] = []
        if l == "ar" and lang == "en":
            warn_obj.append("الأهداف بلا نسخة إنجليزية حقيقية — عُرضت عربية (Rule 27)")
        add(LessonScene(f"blk{idx:02d}_objectives", "key-points", "crisp_recap",
                        tts_text=normalize_for_tts("أهداف الدرس: " + t.replace("\n", " | "), "ar" if l != "en" else "en"),
                        screen_text="أهداف الدرس", screen_lines=objs_ar[:5] if l == "ar" else objs_en[:5],
                        duration_hint_sec=_dur_hint(t, "crisp_recap", 4.0), lang=l,
                        warnings_ar=warn_obj))
    warn_analogy: List[str] = []
    analogy, al = _lang_text(les.get("analogyAr"), les.get("analogyEn"), lang,
                             "تشبيه", warn_analogy)
    if analogy:
        add(LessonScene(f"blk{idx:02d}_analogy", "paragraph", "calm_explain",
                        tts_text=normalize_for_tts(analogy, "ar" if al != "en" else "en"), screen_text="تشبيه يقرّب الفكرة",
                        screen_lines=_split_sentences(analogy),
                        duration_hint_sec=_dur_hint(analogy, "calm_explain"), lang=al,
                        warnings_ar=warn_analogy))
    deep = str(les.get("deepExplanationAr") or "").strip()
    deep_en = str(les.get("deepExplanationEn") or "").strip()
    if deep:
        if lang == "en" and deep_en:
            body, bl = deep_en, "en"
        else:
            body, bl = deep, "ar"
            if lang == "en":
                warn.append("الشرح المعمق عربي أصلاً في الملف — بقية المشاهد عربية بصدق")
        for p in [p.strip() for p in body.split("\n") if p.strip()][:4]:
            add(LessonScene(f"blk{idx:02d}_paragraph", "paragraph", "calm_explain",
                            tts_text=normalize_for_tts(p, "ar" if bl != "en" else "en"), screen_text=p, screen_lines=_split_sentences(p),
                            duration_hint_sec=_dur_hint(p, "calm_explain"), lang=bl))
    for fx in (les.get("formulasLatex") or [])[:4]:
        fx = str(fx)
        add(LessonScene(f"blk{idx:02d}_formula", "formula", "slow_formula",
                        tts_text=normalize_for_tts(fx, "ar" if lang != "en" else "en"),
                        screen_text=fx, formula=fx,
                        duration_hint_sec=_dur_hint(fx, "slow_formula", 4.0),
                        lang="ar" if lang != "en" else "en"))
    for w in (les.get("workedExamples") or [])[:2]:
        problem, pl = _lang_text(w.get("problemAr"), w.get("problemEn"), lang, "مثال محلول", [])
        steps_src = [str(s) for s in (w.get("stepsAr") or [])]
        final = str(w.get("finalAnswerAr") or "")
        # Wave 9C — نفس التفكيك الرباعي: المعطيات ← القانون/التعويض ← الناتج
        fake_block = {"given": problem, "steps": [{"label": "", "detail": s} for s in steps_src],
                      "result": final}
        steps = _worked_steps(fake_block, lang, [])
        if not steps:
            continue
        tts = " ".join(s["tts_text"] for s in steps)
        dur = round(sum(s["duration_hint_sec"] for s in steps)
                    + 0.4 * max(0, len(steps) - 1), 1)
        add(LessonScene(f"blk{idx:02d}_worked", "worked-example", "step_by_step",
                        tts_text=tts, screen_text=problem,
                        screen_lines=[f"{i + 1}. {s['title_ar']}: {s['text']}"
                                      for i, s in enumerate(steps)],
                        steps=steps, duration_hint_sec=max(dur, _dur_hint(tts, "step_by_step", 6.0)),
                        lang=pl))
    notes = [str(n) for n in (les.get("keyNotesAr") or [])]
    if notes:
        notes_en = [str(n) for n in (les.get("keyNotesEn") or [])]
        use = notes_en if lang == "en" and notes_en else notes
        add(LessonScene(f"blk{idx:02d}_key-points", "key-points", "crisp_recap",
                        tts_text=normalize_for_tts(" | ".join(use), "ar" if lang != "en" else "en"), screen_text="أهم الملاحظات",
                        screen_lines=use[:5],
                        duration_hint_sec=_dur_hint(" | ".join(use), "crisp_recap"), lang="ar"))
    for b in les.get("blocks") or []:
        add(_scene_of_block(idx, b, lang, warn))
    return scenes


def _glm_scenes(les: Dict[str, Any], lang: str, warn: List[str]) -> List[LessonScene]:
    """GLM: sections[{heading, body, keyPoints}] — نصوص الملف الحقيقية حصراً."""
    scenes: List[LessonScene] = []
    idx = 0
    for sec in les.get("sections") or []:
        warn_s: List[str] = []
        body, bl = _lang_text(sec.get("body"), "", lang, "قسم", warn_s)
        if not body:
            continue
        heading = str(sec.get("heading") or "")
        kps = [str(k) for k in (sec.get("keyPoints") or [])]
        tts = body + (" | " + " | ".join(kps) if kps else "")
        scenes.append(LessonScene(
            f"blk{idx:02d}_section", "paragraph", "calm_explain",
            tts_text=normalize_for_tts(tts, "ar" if bl != "en" else "en"),
            screen_text=heading or body[:60],
            screen_lines=_split_sentences(body) + kps[:2],
            duration_hint_sec=_dur_hint(tts, "calm_explain"), lang=bl,
            warnings_ar=warn_s))
        idx += 1
    return scenes


def _guide_scenes(g: Dict[str, Any], lang: str, warn: List[str]) -> List[LessonScene]:
    scenes: List[LessonScene] = []
    idx = 0
    for key, tone in (("overviewAr", "calm_explain"), ("objectivesAr", "crisp_recap"),
                      ("keyConceptsAr", "crisp_recap"), ("practicalNotesAr", "crisp_recap")):
        vals = g.get(key)
        if not vals:
            continue
        items = [str(v) for v in vals][:5] if isinstance(vals, list) else [str(vals)]
        tts = " | ".join(items)
        scenes.append(LessonScene(f"blk{idx:02d}_{key}", "list", tone,
                                  tts_text=normalize_for_tts(tts, "ar"),
                                  screen_text=key.replace("Ar", ""), screen_lines=items,
                                  duration_hint_sec=_dur_hint(tts, tone), lang="ar"))
        idx += 1
    for eq in (g.get("equations") or [])[:4]:
        eq = str(eq)
        scenes.append(LessonScene(f"blk{idx:02d}_equation", "formula", "slow_formula",
                                  tts_text=normalize_for_tts(eq, "ar"), screen_text=eq, formula=eq,
                                  duration_hint_sec=_dur_hint(eq, "slow_formula"),
                                  lang="ar"))
        idx += 1
    return scenes
