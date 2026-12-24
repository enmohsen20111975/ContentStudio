#!/usr/bin/env python3
"""podcast_voice_stitcher.py — Wave 3: محرك البودكاست الحواري متعدد الأصوات (Habibi-TTS).
=========================================================================================
مسؤولية واحدة (SRP): تحويل قائمة scenes[] (عقد Wave 1: id/speaker/spoken_text/spoken_text_tts)
إلى ملف MP3 حواري مدمج مع مزامنة دقيقة 100% لمشاهد Remotion:

1. سجل أصوات مرجعية Config-First (voices/profiles.json):
   - habibi-eg-male (مذيع مصري) وhabibi-eg-female (مذيعة مصرية).
   - `habibi-eg` مرادف خلفي 100% لـ `habibi-eg-male`.
2. توليد كل سطر بصوت متحدثه (host_m → male، host_f → female) ثم دمج المقاطع عبر ffmpeg
   بفواصل حوارية طبيعية (0.25s عند تبديل المتحدث، 0.15s لنفس المتحدث) مع loudnorm -16 LUFS
   حتى يتساوى مستوى صوت المذيع والمذيعة.
3. قياس المدة الفعلية لكل مقطع عبر ffprobe وإخراج scene_timings (start/end/duration_sec/
   duration_frames عند fps=30) وsubtitles (≤7 كلمات لكل سطر مع حقل speaker).
4. release_lmstudio_vram(): تحرير VRAM من LMStudio قبل توليد Habibi على CUDA (8GB مشتركة)
   عند LMS_AUTO_UNLOAD=1 — لا يكسر التشغيل أبداً لو `lms` غير موجود.
5. check_habibi_version_compatible(): قبول أي مكدس CUDA 12.x (+cu126/+cu128) مع رفض
   CPU-only صراحةً — لا fallback صامت أبداً (Rule 27).

قواعد صارمة: صفر side effects عند الاستيراد (لا شبكة/DB/torch في المستوى الأعلى)،
اختبارات معزولة في /tmp (Rule 61)، وغياب ملف مرجعي = خطأ صريح لا صوت بديل.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Callable, Dict, List, Optional

STUDIO = Path(__file__).resolve().parent
VOICES_DIR = STUDIO / 'voices'
DEFAULT_PROFILES_PATH = VOICES_DIR / 'profiles.json'

TARGET_SAMPLE_RATE = 24000                          # معدل عينات موحّد لكل المقاطع (XTTS 24kHz)
LOUDNORM_FILTER = 'loudnorm=I=-16:TP=-1.5:LRA=11'   # توحيد مستوى الصوت على -16 LUFS

# توافق خلفي 100%: `habibi-eg` القديم = المذيع الرجالي الجديد.
VOICE_ALIASES = {'habibi-eg': 'habibi-eg-male'}
SPEAKER_TO_VOICE = {'host_m': 'habibi-eg-male', 'host_f': 'habibi-eg-female'}
VOICE_MODES = ('solo_male', 'solo_female', 'podcast')
VOICE_MODE_PROFILES = {
    'solo_male': ('habibi-eg-male',),
    'solo_female': ('habibi-eg-female',),
    'podcast': ('habibi-eg-male', 'habibi-eg-female'),
}

# مكدس Habibi: تُقبل عجلات CUDA 12.x فقط (+cu126/+cu128) — CPU مرفوض صراحةً.
SUPPORTED_VERSION_PREFIXES = {
    'torch': '2.8.',
    'torchaudio': '2.8.',
    'torchcodec': '0.7.',
}


# ── 1) سجل الأصوات المرجعية (Config-First) ────────────────────────────────
def load_voice_profiles(profiles_path: Optional[str] = None) -> dict:
    """قراءة سجل الأصوات من JSON — بلا قيم افتراضية مخفية (Config-First)."""
    path = Path(profiles_path) if profiles_path else DEFAULT_PROFILES_PATH
    if not path.exists():
        raise FileNotFoundError(f'voice profiles registry not found: {path}')
    data = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(data.get('voices'), dict) or not data['voices']:
        raise ValueError(f'invalid voice profiles registry (missing "voices"): {path}')
    return data


def resolve_speaker_profile(profile_id: str, profiles_path: Optional[str] = None) -> dict:
    """ترجمة معرّف الصوت إلى ملف مرجعي فعلي موجود على القرص.
    - `habibi-eg` يُحلّ إلى `habibi-eg-male` (توافق خلفي 100%).
    - غياب ملف ref_audio = FileNotFoundError صريح — لا fallback صامت (Rule 27)."""
    data = load_voice_profiles(profiles_path)
    voice_id = data.get('aliases', {}).get(profile_id, VOICE_ALIASES.get(profile_id, profile_id))
    voices = data['voices']
    if voice_id not in voices:
        raise KeyError(
            f'unknown voice profile "{profile_id}" (resolved "{voice_id}"); known: {sorted(voices)}')
    profile = dict(voices[voice_id])
    profile['profile_id'] = voice_id
    ref_rel = str(profile.get('ref_audio') or '')
    if not ref_rel:
        raise ValueError(f'voice profile "{voice_id}" has no ref_audio configured')
    base_dir = Path(profiles_path).resolve().parent if profiles_path else VOICES_DIR
    ref_path = Path(ref_rel) if os.path.isabs(ref_rel) else base_dir / ref_rel
    if not ref_path.exists():
        raise FileNotFoundError(
            f'Habibi reference audio missing for voice "{voice_id}": {ref_path} — '
            'الملف المرجعي غير موجود؛ ممنوع أي fallback صامت أو صوت بديل (Rule 27). '
            'أضف الملف المرجعي أو اختر صوتاً آخر صراحةً.')
    profile['ref_audio_path'] = str(ref_path)
    return profile


# ── 2) توافق مكدس CUDA 12.x (بديل الشرط الحرفي torch==2.8.0+cu126) ───────
def check_habibi_version_compatible(package_name: str, installed_version: str,
                                    cuda_version: Optional[str] = None) -> bool:
    """توافق مكدس Habibi: torch/torchaudio 2.8.x + torchcodec 0.7.x على CUDA 12.x.
    - يقبل +cu126 و+cu128 (أي CUDA 12.x)، أو إصداراً عارياً من وسم مع
      torch.version.cuda يبدأ بـ '12.' (مثل '12.8' في بيئة .venv-remotion).
    - يرفض +cpu صراحةً وأي CUDA أقدم من 12.x وإصدار مكوّن خارج السلسلة المدعومة."""
    prefix = SUPPORTED_VERSION_PREFIXES.get(package_name)
    if not prefix or not installed_version:
        return False
    version = str(installed_version).strip().lower()
    if '+cpu' in version or version.endswith('-cpu'):
        return False  # CPU-only build مرفوض صراحةً — لا fallback صامت إلى CPU
    base, _, local_tag = version.partition('+')
    if not base.startswith(prefix):
        return False  # إصدار مكوّن خارج السلسلة المدعومة (مثل torchaudio 2.11.0)
    if local_tag:
        if local_tag.startswith('cu12'):
            return True   # cu126/cu128 → CUDA 12.x مقبول
        return False      # cu118/cu113 أو أي وسم غير معروف → رفض صريح
    # إصدار عارٍ من وسم +cuXX: نعتمد على torch.version.cuda الفعلي فقط.
    return bool(cuda_version) and str(cuda_version).strip().startswith('12.')


# ── 3) تحرير VRAM من LMStudio قبل التوليد على CUDA ────────────────────────
def release_lmstudio_vram(enabled: Optional[bool] = None) -> dict:
    """تحرير VRAM من LMStudio (lms unload --all) قبل بدء توليد Habibi على CUDA.
    يُفعّل بـ LMS_AUTO_UNLOAD=1 ووجود أداة `lms`؛ مهلة 10 ثوانٍ. لا يكسر التشغيل
    أبداً: أي فشل يُرجع تقريراً صريحاً {released: False, reason: ...} بلا استثناءات."""
    if enabled is None:
        enabled = os.environ.get('LMS_AUTO_UNLOAD', '') == '1'
    if not enabled:
        return {'released': False, 'reason': 'disabled (LMS_AUTO_UNLOAD!=1)'}
    lms = shutil.which('lms')
    if not lms:
        cand = Path.home() / '.lmstudio' / 'bin' / 'lms'
        if cand.is_file():
            lms = str(cand)
    if not lms:
        return {'released': False, 'reason': 'lms CLI not found in PATH or ~/.lmstudio/bin'}
    try:
        proc = subprocess.run([lms, 'unload', '--all'], capture_output=True,
                              text=True, timeout=10)
    except subprocess.TimeoutExpired:
        return {'released': False, 'reason': 'lms unload timed out after 10s'}
    except OSError as exc:
        return {'released': False, 'reason': f'lms execution failed: {exc}'}
    if proc.returncode != 0:
        return {'released': False, 'reason': f'lms unload exited {proc.returncode}',
                'stderr': (proc.stderr or '')[-200:]}
    return {'released': True, 'reason': 'LMStudio models unloaded (lms unload --all)'}


# ── 4) قياس فعلي ودمج ffmpeg ──────────────────────────────────────────────
def probe_duration_sec(path) -> float:
    """المدة الفعلية بالثواني عبر ffprobe — قياس حقيقي بلا تقديرات (Rule 27)."""
    ffprobe = shutil.which('ffprobe')
    if not ffprobe:
        raise RuntimeError('ffprobe غير متاح في PATH — قياس المدة مستحيل؛ لا fallback صامت')
    out = subprocess.run(
        [ffprobe, '-v', 'error', '-show_entries', 'format=duration',
         '-of', 'default=noprint_wrappers=1:nokey=1', str(path)],
        capture_output=True, text=True, timeout=30, check=True,
    ).stdout.strip()
    return float(out)


def _require_ffmpeg() -> str:
    ffmpeg = shutil.which('ffmpeg')
    if not ffmpeg:
        raise RuntimeError('ffmpeg غير متاح في PATH — الدمج مستحيل؛ لا fallback صامت')
    return ffmpeg


def _normalize_wav(ffmpeg: str, src: Path, dst: Path) -> None:
    """توحيد صيغة المقطع (24kHz mono s16) حتى يعمل concat demuxer بأمان مع أي مصدر."""
    proc = subprocess.run(
        [ffmpeg, '-y', '-v', 'error', '-i', str(src), '-ar', str(TARGET_SAMPLE_RATE),
         '-ac', '1', '-acodec', 'pcm_s16le', str(dst)],
        capture_output=True, text=True, timeout=120)
    if proc.returncode != 0 or not dst.exists():
        raise RuntimeError(f'ffmpeg normalize failed for {src.name}: {(proc.stderr or "")[-300:]}')


def _write_silence_wav(dst: Path, seconds: float) -> None:
    """فاصل صمت بمدة دقيقة عبر مكتبة wave القياسية (24kHz mono s16) — بلا تقديرات."""
    import wave
    frames = int(round(seconds * TARGET_SAMPLE_RATE))
    with wave.open(str(dst), 'wb') as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(TARGET_SAMPLE_RATE)
        wf.writeframes(b'\x00\x00' * max(frames, 0))


def stitch_dialogue_segments(segments: List[Dict], out_mp3,
                             pause_switch_sec: float = 0.25,
                             pause_same_sec: float = 0.15, fps: int = 30) -> dict:
    """دمج مقاطع الحوار في MP3 واحد عبر ffmpeg (concat + فاصل طبيعي + loudnorm -16 LUFS).
    segments: [{id, speaker, wav_path}] — المدة الفعلية لكل مقطع تُقاس عبر ffprobe.
    نافذة المشهد = مدة صوته + الفاصل بعده (0.25s تبديل / 0.15s نفس المتحدث / 0 لل الأخير)،
    فتكون النوافذ متجاورة 100% وتغطي الملف كاملاً — لا صوت مقصوص ولا صمت يتيم.
    يُرجع {mp3_path, duration_sec, fps, scene_timings:[{id, speaker, start_sec,
    end_sec, duration_sec, duration_frames}]} لمزامنة مشاهد Remotion بدقة الإطار."""
    if not segments:
        raise ValueError('stitch_dialogue_segments: لا توجد مقاطع للدمج')
    ffmpeg = _require_ffmpeg()
    out_mp3 = Path(out_mp3)
    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    tmp_dir = Path(tempfile.mkdtemp(prefix='habibi_stitch_'))
    try:
        # 1) توحيد الصيغة + قياس المدة الفعلية لكل مقطع (ffprobe).
        normalized = []
        for idx, seg in enumerate(segments):
            wav = Path(seg['wav_path'])
            if not wav.exists():
                raise FileNotFoundError(f'segment wav missing: {wav}')
            norm = tmp_dir / f'seg_{idx:03d}.wav'
            _normalize_wav(ffmpeg, wav, norm)
            normalized.append({'id': seg.get('id', f'seg_{idx}'),
                               'speaker': seg.get('speaker', ''),
                               'wav': norm,
                               'audio_sec': probe_duration_sec(norm)})
        # 2) بناء خط الزمن: فاصل حواري طبيعي حسب تبديل المتحدث + قياس النوافذ.
        concat_lines, scene_timings = [], []
        cursor = 0.0
        for idx, item in enumerate(normalized):
            is_last = idx == len(normalized) - 1
            gap = 0.0 if is_last else (
                pause_switch_sec if item['speaker'] != normalized[idx + 1]['speaker']
                else pause_same_sec)
            silence = None
            if gap > 0:
                silence = tmp_dir / f'gap_{idx:03d}.wav'
                _write_silence_wav(silence, gap)
            concat_lines.append(f"file '{item['wav']}'")
            if silence is not None:
                concat_lines.append(f"file '{silence}'")
            window_sec = item['audio_sec'] + gap
            scene_timings.append({
                'id': item['id'],
                'speaker': item['speaker'],
                'start_sec': round(cursor, 3),
                'end_sec': round(cursor + window_sec, 3),
                'duration_sec': round(window_sec, 3),
                'duration_frames': int(round(window_sec * fps)),
            })
            cursor += window_sec
        # 3) الدمج النهائي مع loudnorm لتساوي مستوى المذيع والمذيعة (-16 LUFS).
        list_path = tmp_dir / 'concat.txt'
        list_path.write_text('\n'.join(concat_lines) + '\n', encoding='utf-8')
        proc = subprocess.run(
            [ffmpeg, '-y', '-v', 'error', '-f', 'concat', '-safe', '0',
             '-i', str(list_path), '-af', LOUDNORM_FILTER,
             '-ar', str(TARGET_SAMPLE_RATE), '-ac', '1',
             '-codec:a', 'libmp3lame', '-b:a', '128k', str(out_mp3)],
            capture_output=True, text=True, timeout=600)
        if proc.returncode != 0 or not out_mp3.exists():
            raise RuntimeError(
                f'ffmpeg concat/loudnorm failed: {(proc.stderr or "")[-300:]}')
        return {'mp3_path': str(out_mp3),
                'duration_sec': round(probe_duration_sec(out_mp3), 3),
                'fps': fps,
                'pause_switch_sec': pause_switch_sec,
                'pause_same_sec': pause_same_sec,
                'scene_timings': scene_timings}
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


# ── 5) الكابشنات وقراءة عقد scenes[] ──────────────────────────────────────
def split_caption_chunks(text: str, max_words: int = 7) -> List[str]:
    """تقسيم النص المرئي إلى عبارات كابشن قصيرة (≤7 كلمات لكل سطر كابشن)."""
    words = (text or '').split()
    if not words:
        return []
    return [' '.join(words[i:i + max_words]) for i in range(0, len(words), max_words)]


def _scene_window_subtitles(scene: Dict, window: Dict) -> List[Dict]:
    """توزيع نص المشهد المرئي (spoken_text) على مدته الحقيقية مع حقل speaker."""
    chunks = split_caption_chunks(scene.get('spoken_text') or scene.get('text') or '')
    if not chunks:
        return []
    start, end = window['start_sec'], window['end_sec']
    step = (end - start) / len(chunks)
    return [{'start': round(start + i * step, 3),
             'end': round(start + (i + 1) * step, 3),
             'text': chunk,
             'speaker': scene.get('speaker', '')}
            for i, chunk in enumerate(chunks)]


def load_scenes_file(path) -> List[Dict]:
    """قراءة scenes[] من JSON ({\"scenes\": [...]} أو قائمة مباشرة) — عقد Wave 1."""
    p = Path(path)
    if not p.exists():
        raise FileNotFoundError(f'dialogue scenes file not found: {p}')
    data = json.loads(p.read_text(encoding='utf-8'))
    scenes = data.get('scenes') if isinstance(data, dict) else data
    if not isinstance(scenes, list) or not scenes:
        raise ValueError(f'no scenes[] found in {p}')
    for i, sc in enumerate(scenes):
        if not isinstance(sc, dict) or not str(sc.get('spoken_text') or '').strip():
            raise ValueError(f'scene[{i}] missing "spoken_text" (Wave 1 scenes contract)')
    return scenes


# ── 6) الواجهة الموحدة: بودكاست حواري متعدد الأصوات ───────────────────────
def generate_dialogue_voiceover(scenes: List[Dict], voice_mode: str, out_path,
                                synth_fn: Optional[Callable] = None, fps: int = 30,
                                profiles_path: Optional[str] = None) -> dict:
    """توليد بودكاست/مشاهد متعددة الأصوات من scenes[] (عقد Wave 1).
    voice_mode: solo_male | solo_female | podcast (podcast يتناوب حسب speaker).
    synth_fn: حقن دالة التوليد للاختبار المعزول (text, wav_path, profile_id)؛
    الافتراضي Habibi-TTS على CUDA عبر generate_voiceover.generate_habibi.
    يُرجع {mp3_path, subtitles_path, timings_path, duration_sec, scene_timings,
    subtitles, engine, voice_mode}."""
    if voice_mode not in VOICE_MODES:
        raise ValueError(
            f'unsupported voice_mode "{voice_mode}"; supported: {list(VOICE_MODES)}')
    if not scenes:
        raise ValueError('generate_dialogue_voiceover: scenes[] فارغة')
    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    # 1) حل كل الملفات المرجعية أولاً — غياب أي مرجع يفشل صراحةً قبل أي توليد (Rule 27).
    resolved = {pid: resolve_speaker_profile(pid, profiles_path)
                for pid in VOICE_MODE_PROFILES[voice_mode]}

    def _profile_for(scene: Dict) -> str:
        if voice_mode == 'podcast':
            speaker = scene.get('speaker', '')
            if speaker not in SPEAKER_TO_VOICE:
                raise ValueError(
                    f'scene "{scene.get("id")}" has unsupported speaker "{speaker}" '
                    f'(podcast requires host_m|host_f)')
            return SPEAKER_TO_VOICE[speaker]
        return VOICE_MODE_PROFILES[voice_mode][0]

    if synth_fn is None:
        def synth_fn(text, wav_path, profile_id):
            from generate_voiceover import generate_habibi  # استيراد متأخر لتفادي الدوران
            generate_habibi(text, Path(wav_path), profile_id=profile_id)

    # 2) توليد كل سطر بصوت متحدثه (WAV) في مجلد مؤقت معزول.
    tmp_dir = Path(tempfile.mkdtemp(prefix='habibi_dialogue_'))
    try:
        segments = []
        for idx, scene in enumerate(scenes):
            pid = _profile_for(scene)
            text = str(scene.get('spoken_text_tts') or scene.get('spoken_text') or '').strip()
            if not text:
                raise ValueError(f'scene "{scene.get("id", idx)}" has empty text to synthesize')
            wav_path = tmp_dir / f'scene_{idx:03d}.wav'
            synth_fn(text, str(wav_path), pid)
            if not wav_path.exists() or wav_path.stat().st_size == 0:
                raise RuntimeError(
                    f'synth_fn produced no audio for scene "{scene.get("id", idx)}"')
            segments.append({'id': scene.get('id', f's{idx}'),
                             'speaker': scene.get('speaker', ''),
                             'wav_path': str(wav_path)})
        # 3) دمج الحوار + القياس الفعلي للمدد.
        stitched = stitch_dialogue_segments(segments, out_path, fps=fps)
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)

    # 4) كابشنات مقسّمة (≤7 كلمات) على النوافذ الحقيقية مع حقل المتحدث.
    subtitles = []
    for idx, scene in enumerate(scenes):
        subtitles.extend(_scene_window_subtitles(scene, stitched['scene_timings'][idx]))
    subtitles_path = out_path.with_suffix('.subtitles.json')
    timings_path = out_path.with_suffix('.timings.json')
    subtitles_path.write_text(
        json.dumps(subtitles, ensure_ascii=False, indent=2), encoding='utf-8')
    timings_path.write_text(
        json.dumps({'fps': fps, 'duration_sec': stitched['duration_sec'],
                    'voice_mode': voice_mode, 'scene_timings': stitched['scene_timings']},
                   ensure_ascii=False, indent=2), encoding='utf-8')
    return {'mp3_path': str(out_path),
            'subtitles_path': str(subtitles_path),
            'timings_path': str(timings_path),
            'duration_sec': stitched['duration_sec'],
            'scene_timings': stitched['scene_timings'],
            'subtitles': subtitles,
            'engine': 'habibi-tts',
            'voice_mode': voice_mode}
