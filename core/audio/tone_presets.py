"""core/audio/tone_presets.py — نبرات صوت المشاهد (Wave 9B — المخرج 3).
================================================================================
8 نبرات قياسية بمُعاملات حرفية من تكليف Wave 9B — كل مشهد في مصنع الدروس
يحمل نبرة واحدة تتحول إلى معاملات CLI حقيقية لـ habibi-tts_infer-cli
(--speed / --cfg_strength / --nfe_step / -d / --remove_silence) أو معدل rate
لـ edge-tts عند lang="en" (بلا تحويل صامت لأي محرك بديل — الفشل صريح).

الصوت المرجعي لكل نبرة اختياري: `media/voices/tone_<preset>.mp3` + `.txt` —
غيابه لا يفشل (رجوع صادق للمرجع الافتراضي للمذيع) ويُذكر في resolve_ref.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

ROOT = Path(__file__).resolve().parent.parent.parent
VOICES_DIR = ROOT / "media" / "voices"


class TonePresetError(ValueError):
    """نبرة غير معروفة — رسالة عربية صريحة."""


@dataclass(frozen=True)
class TonePreset:
    """عقد النبرة الواحد — معاملات حرفية لا قيم متخمّنة."""
    name: str
    speed: float
    cfg_strength: float
    nfe_step: int
    dialect: str                 # EGY | MSA | UNK
    pause_before_ms: int
    pause_after_ms: int
    remove_silence: bool = False
    note_ar: str = ""

    @property
    def ref_audio_candidate(self) -> Path:
        return VOICES_DIR / f"tone_{self.name}.mp3"

    @property
    def ref_text_candidate(self) -> Path:
        return VOICES_DIR / f"tone_{self.name}.txt"


# النبرات القياسية — القيم الحرفية من التكليف (مقدّسة، لا تعديل بلا موافقة المالك)
TONE_PRESETS: Dict[str, TonePreset] = {
    "confident_intro": TonePreset(
        "confident_intro", speed=1.02, cfg_strength=2.1, nfe_step=32, dialect="EGY",
        pause_before_ms=150, pause_after_ms=350,
        note_ar="افتتاحية واثقة: كارت اللوجو والعنوان والرابط"),
    "calm_explain": TonePreset(
        "calm_explain", speed=0.98, cfg_strength=1.9, nfe_step=32, dialect="EGY",
        pause_before_ms=100, pause_after_ms=300,
        note_ar="شرح هادئ: فقرات الشرح والتشبيهات"),
    "slow_formula": TonePreset(
        "slow_formula", speed=0.88, cfg_strength=2.0, nfe_step=40, dialect="EGY",
        pause_before_ms=300, pause_after_ms=600,
        note_ar="معادلة بخط كبير — نطق بطيق مع وقفات طويلة"),
    "step_by_step": TonePreset(
        "step_by_step", speed=0.94, cfg_strength=2.0, nfe_step=32, dialect="EGY",
        pause_before_ms=200, pause_after_ms=450,
        note_ar="مثال محلول بخطوات مرقّمة"),
    "urgent_tip": TonePreset(
        "urgent_tip", speed=1.06, cfg_strength=2.3, nfe_step=32, dialect="EGY",
        pause_before_ms=350, pause_after_ms=400,
        note_ar="فخ الامتحان! — كارت كهرماني بنبرة عاجلة"),
    "quiz_hook": TonePreset(
        "quiz_hook", speed=1.03, cfg_strength=2.2, nfe_step=32, dialect="EGY",
        pause_before_ms=250, pause_after_ms=900,
        note_ar="سؤال + اختيارات + وقفة تفكير 2.5 ثانية"),
    "crisp_recap": TonePreset(
        "crisp_recap", speed=1.05, cfg_strength=2.15, nfe_step=32, dialect="EGY",
        pause_before_ms=120, pause_after_ms=280,
        note_ar="قوائم متحركة وخلاصات سريعة (النبرة السابعة — معاملات مكملة)"),
    "warm_cta": TonePreset(
        "warm_cta", speed=0.97, cfg_strength=1.85, nfe_step=32, dialect="EGY",
        pause_before_ms=200, pause_after_ms=500,
        note_ar="ختام دافئ: CTA + الرابط الرسمي + إخلاء المسؤولية (الثامنة — معاملات مكملة)"),
}


def get_preset(name: str) -> TonePreset:
    """النبرة بالاسم — فشل صريح بأسماء النبرات المتاحة عند المجهول."""
    p = TONE_PRESETS.get(str(name or "").strip())
    if not p:
        raise TonePresetError(
            f"النبرة «{name or '—'}» غير معروفة — المتاح: {sorted(TONE_PRESETS)}")
    return p


def list_presets() -> List[Dict[str, object]]:
    """قائمة النبرات للواجهة — نفس العقد بلا حقول زائدة."""
    return [
        {"name": p.name, "speed": p.speed, "cfg_strength": p.cfg_strength,
         "nfe_step": p.nfe_step, "dialect": p.dialect,
         "pause_before_ms": p.pause_before_ms, "pause_after_ms": p.pause_after_ms,
         "remove_silence": p.remove_silence, "note_ar": p.note_ar,
         "has_custom_ref": p.ref_audio_candidate.is_file()}
        for p in TONE_PRESETS.values()]


def resolve_ref(preset: TonePreset) -> Tuple[str, str]:
    """المرجع الصوتي الخاص بالنبرة إن وُجد فعلاً — والغياب رجوع صادق بلا خطأ.
    يعيد (مسار الصوت أو "", النص المرجعي أو "") — الأصل الافتراضي يقرره المستدعي."""
    if preset.ref_audio_candidate.is_file():
        txt = ""
        if preset.ref_text_candidate.is_file():
            txt = preset.ref_text_candidate.read_text(encoding="utf-8").strip()
        return str(preset.ref_audio_candidate), txt
    return "", ""


def habibi_cli_args(preset: TonePreset, *, include_dialect: bool = True) -> List[str]:
    """معاملات CLI الحقيقية لـ habibi-tts_infer-cli — أسماء الخيارات كما في المحرك."""
    args = [f"--speed={preset.speed}", f"--cfg_strength={preset.cfg_strength}",
            f"--nfe_step={preset.nfe_step}"]
    if include_dialect:
        args += ["-d", preset.dialect]
    if preset.remove_silence:
        args.append("--remove_silence")
    return args


def edge_rate(preset: TonePreset) -> str:
    """معدل rate لـ edge-tts فقط عند lang="en" — اختيار المحرك يبقى صريحاً."""
    pct = int(round((preset.speed - 1.0) * 100))
    return f"{pct:+d}%"


def apply_tone_to_generate_kwargs(preset: TonePreset) -> Dict[str, Optional[object]]:
    """kwargs جاهزة لـ generate_voiceover.generate(...) — بلا أي سحر خفي."""
    ref_audio, ref_text = resolve_ref(preset)
    return {"speed": preset.speed, "cfg_strength": preset.cfg_strength,
            "nfe_step": preset.nfe_step, "dialect": preset.dialect,
            "remove_silence": preset.remove_silence,
            "ref_audio": ref_audio, "ref_text": ref_text}


if __name__ == "__main__":
    import json
    import sys
    name = sys.argv[1] if len(sys.argv) > 1 else ""
    if name:
        p = get_preset(name)
        print(json.dumps({"preset": list_presets()[list(p.name for p in TONE_PRESETS).index(p.name)],
                          "cli_args": habibi_cli_args(p),
                          "edge_rate": edge_rate(p),
                          "custom_ref": resolve_ref(p)[0]}, ensure_ascii=False, indent=2))
    else:
        print(json.dumps(list_presets(), ensure_ascii=False, indent=2))
