#!/usr/bin/env python3
"""
generate_voiceover.py — Unified voiceover generation engine (no auto-fallback).
=============================================================================
محركات الصوت المتاحة (يختار المستخدم المحرك من واجهة الأدمن):
  - habibi-eg : Habibi-TTS EGY (صوت مصري محلي على NVIDIA CUDA GPU — Apache 2.0). المرشح الأول.
  - edge-tts  : Edge TTS (ar-EG-SalmaNeural, ar-EG-ShakirNeural, ...). عبر الإنترنت.
  - gtts      : gTTS (بسيط، عبر الإنترنت). يُختار صراحةً فقط.
  - piper     : Piper offline (ar_JO-kareem). أردني.

ممنوع التحول تلقائياً إلى gTTS أو أي خدمة خارجية عند فشل المحرك المحلي.
كل محرك يفشل برسالة واضحة — لا صوت بديل بصمت دون موافقة المستخدم.

Habibi يعمل الآن على NVIDIA CUDA GPU فقط (بيئة .venv-habibi-gpu):
لا يوجد fallback إلى CPU إطلاقاً — إن فشل CUDA تتوقف العملية بخطأ واضح.

Output: MP3 + JSON subtitles (timed cues for Remotion).
"""
import argparse, json, os, re, subprocess, sys, time
from pathlib import Path
from podcast_voice_stitcher import (check_habibi_version_compatible, generate_dialogue_voiceover,
                                    load_scenes_file, release_lmstudio_vram, resolve_speaker_profile,
                                    VOICE_MODES as DIALOGUE_VOICE_MODES)

STUDIO = Path(__file__).resolve().parent
ROOT_DIR = STUDIO.parent
if str(ROOT_DIR) not in sys.path:  # Wave 9B — النبرات من core/audio (بلا تبعيات ثقيلة)
    sys.path.insert(0, str(ROOT_DIR))
from core.audio.tone_presets import (  # noqa: E402 — استيراد بعد ضبط المسار
    TonePresetError, apply_tone_to_generate_kwargs, edge_rate, get_preset)
ASSETS_VOICES = STUDIO / 'assets' / 'voiceovers'
ASSETS_VOICES.mkdir(parents=True, exist_ok=True)

HABIBI_REF_AUDIO = STUDIO / 'voices' / 'habibi_egy' / 'ref_EGY.mp3'
HABIBI_REF_TEXT = 'ايه الكلام. بقولك ايه. استخدم صوتي في المحادثات. استخدمه هيعجبك اوي.'

# متطلبات Habibi (للرسائل + فحص الجاهزية). Torch 2.8 هو الحد الأعلى الذي يسمح به Habibi 0.1.3:
# مكدس CUDA: driver >= 525.60.13 (توافق CUDA 12.x الثانوي) — تم التحقق على driver 550.163.01
# (Quadro RTX 4000 / Turing SM 7.5). Habibi 0.1.3 يتطلب torch<2.9؛ TorchCodec 0.7.0 مقترن بـ Torch 2.8.
# العجلات موثقة على الفهرس الرسمي https://download.pytorch.org/whl/cu126/ (cp312 + cp313).
# Wave 3: الفحص يقبل أي CUDA 12.x (+cu126/+cu128 — مثل .venv-remotion على +cu128) ويرفض +cpu صراحةً.
HABIBI_DEPS = [
    ('torch', 'torch==2.8.0+cu126'),
    ('torchaudio', 'torchaudio==2.8.0+cu126'),
    ('torchcodec', 'torchcodec==0.7.0+cu126'),
    ('f5_tts', 'f5-tts==1.2.0'),
    ('habibi_tts', 'habibi-tts==0.1.3'),
]
HABIBI_INSTALL_CMD = 'bash remotion-studio/install-habibi.sh'
# تنسيق الجهاز مؤكد من كود Habibi 0.1.3 الفعلي: --device يمرر كما هو إلى torch.device
# في تحميل الموديل (infer_cli.py:304) والـ vocoder (:317) والاستدلال (:375).
HABIBI_DEVICE = 'cuda'
_VOICE_MODE_SAMPLES = {  # العينة الصوتية المطلوبة لكل وضع --check-voice (البودكاست يطلب المرجعين معاً)
    'habibi-eg': ('habibi-eg-male',), 'habibi-eg-male': ('habibi-eg-male',),
    'habibi-eg-female': ('habibi-eg-female',), 'habibi-eg-podcast': ('habibi-eg-male', 'habibi-eg-female'),
}


def _hf_model_cache_dir() -> Path:
    """احترام مسارات HuggingFace المخصصة دون تنزيل أي ملفات."""
    if os.environ.get('HF_HUB_CACHE'):
        return Path(os.environ['HF_HUB_CACHE']) / 'models--SWivid--Habibi-TTS'
    if os.environ.get('HF_HOME'):
        return Path(os.environ['HF_HOME']) / 'hub' / 'models--SWivid--Habibi-TTS'
    return Path.home() / '.cache' / 'huggingface' / 'hub' / 'models--SWivid--Habibi-TTS'


def _habibi_model_cached() -> bool:
    cache = _hf_model_cache_dir()
    snapshots = cache / 'snapshots'
    return snapshots.is_dir() and any(p.is_dir() for p in snapshots.iterdir())


def _tail(s: str, n: int = 400) -> str:
    """آخر n حرف من النص (لرسائل الأخطاء) دون أسرار."""
    s = (s or '').strip()
    # إخفاء أنماط حساسة شائعة (tokens/keys) — لا تُعرض للمستخدم
    s = re.sub(r'(token|key|password|secret)[=:\s]+\S+', r'\1=***', s, flags=re.I)
    s = re.sub(r'Bearer\s+\S+', 'Bearer ***', s)
    return s[-n:] if s else ''


def _resolve_habibi_cli() -> list:
    """مسار CLI صريح — لا اعتماد على PATH:
    1) <dirname(sys.executable)>/habibi-tts_infer-cli (venv bin)
    2) sys.executable -m habibi_tts.infer.infer_cli (fallback مدعوم بـ __main__)"""
    cli = Path(sys.executable).parent / 'habibi-tts_infer-cli'
    if cli.exists():
        return [str(cli)]
    return [sys.executable, '-m', 'habibi_tts.infer.infer_cli']


def _habibi_gpu_report() -> dict:
    """فحص CUDA الفعلي: متاح؟ اسم GPU؟ VRAM؟ الجهاز يقبل تنفيذ توتر حقيقي؟
    يُرجع تقريراً؛ عند الفشل تُوضع الرسالة السببية في 'error' — بلا أي تحويل إلى CPU."""
    import torch
    report: dict = {'cuda_available': torch.cuda.is_available()}
    if not report['cuda_available']:
        report['error'] = (
            f'torch.cuda.is_available() == False (torch.version.cuda={torch.version.cuda}, '
            f'torch={torch.__version__}). تحقق من nvidia-smi وتعريف NVIDIA — لن ينتقل إلى CPU.'
        )
        return report
    try:
        props = torch.cuda.get_device_properties(0)
        report['gpu_name'] = torch.cuda.get_device_name(0)
        report['vram_gb'] = round(props.total_memory / (1024 ** 3), 2)
        # اختبار وصول فعلي: تخصيص توتر وحساب حقيقي على CUDA (رخيص، <100ms).
        a = torch.zeros((4, 4), device='cuda')
        report['device_reachable'] = bool((a + 1).sum().item() == 16.0)
        if not report['device_reachable']:
            report['error'] = 'CUDA tensor computation returned a wrong result'
    except Exception as e:
        report['error'] = f'CUDA device check failed: {type(e).__name__}: {e}'
    return report


def _habibi_preflight():
    """تحقق صارم من الإصدارات وGPU والكاش قبل التشغيل؛ لا تنزيل تلقائي؛ لا CPU fallback."""
    import importlib.metadata as metadata
    import torch
    mismatches = []
    cuda_ver = getattr(torch.version, 'cuda', None)
    for mod, requirement in HABIBI_DEPS:
        package, expected = requirement.split('==', 1)
        try:
            installed = metadata.version(package)
        except metadata.PackageNotFoundError:
            mismatches.append(f'{package}: missing (required {expected})')
            continue
        if package in ('torch', 'torchaudio', 'torchcodec'):
            if not check_habibi_version_compatible(package, installed, cuda_version=cuda_ver):
                mismatches.append(
                    f'{package}: installed {installed} incompatible with CUDA 12.x stack (required {expected}, cuda={cuda_ver})')
        elif installed != expected:
            mismatches.append(f'{package}: installed {installed}, required {expected}')
    if torch.version.cuda is None:
        mismatches.append(
            'torch: CPU-only build detected; CUDA 12.x build required (2.8.0+cu126/+cu128). '
            f'Fix with: {HABIBI_INSTALL_CMD}')
    try:
        import torchaudio  # noqa: F401
        import torchcodec  # noqa: F401
    except Exception as e:
        mismatches.append(f'audio runtime import failed: {type(e).__name__}: {e}')
    if not mismatches:
        # فحص GPU الفعلي فقط بعد سلامة الإصدارات — رسائل خطأ أوضح بلا تشويش.
        gpu = _habibi_gpu_report()
        if gpu.get('error'):
            mismatches.append(gpu['error'])
        else:
            print(
                f"Habibi-TTS EGY: NVIDIA GPU ready — {gpu['gpu_name']} "
                f"({gpu['vram_gb']} GB VRAM, device={HABIBI_DEVICE})", file=sys.stderr, flush=True)
    if mismatches:
        raise RuntimeError(
            f'Habibi GPU environment is incompatible in {sys.executable}: '
            + '; '.join(mismatches) + f'. Fix with: {HABIBI_INSTALL_CMD}'
        )
    if not HABIBI_REF_AUDIO.exists():
        raise RuntimeError(f'Habibi: ملف الصوت المرجعي غير موجود — {HABIBI_REF_AUDIO}')
    if not _habibi_model_cached():
        raise RuntimeError(
            'Habibi model is not present in the local HuggingFace cache. '
            'Automatic model downloads are disabled; cache the model explicitly first.'
        )


def check_voice_readiness(engine: str) -> dict:
    """فحص جاهزية محرك الصوت. يُرجع {engine, python, checks:[{name,ok,detail}], ready}."""
    import shutil
    import importlib.util
    checks = []

    def add(name, ok, detail=''):
        checks.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:200]})

    add('python', True, sys.executable)
    add('ffmpeg', bool(shutil.which('ffmpeg')), 'ffmpeg في PATH')
    add('ffprobe', bool(shutil.which('ffprobe')), 'ffprobe في PATH')

    if engine.startswith('habibi-eg'):
        for mod, pkg in HABIBI_DEPS:
            try:
                package, expected = pkg.split('==', 1)
                installed = __import__('importlib.metadata', fromlist=['version']).version(package)
                cuda_ver = getattr(__import__('torch').version, 'cuda', None)
                ok = (check_habibi_version_compatible(package, installed, cuda_version=cuda_ver)
                      if package in ('torch', 'torchaudio', 'torchcodec') else installed == expected)
                add(mod, ok, f'{installed} (required {expected})')
            except Exception:
                add(mod, False, pkg)
        try:
            import torch
            cuda_build = torch.version.cuda is not None
            add('torch_cuda_build', cuda_build,
                f'torch {torch.__version__} — CUDA build required'
                if cuda_build else f'torch {torch.__version__} — CPU-only build غير مقبول')
            if cuda_build:
                gpu = _habibi_gpu_report()
                cuda_ok = bool(gpu.get('cuda_available')) and not gpu.get('error')
                if cuda_ok:
                    add('cuda_available', True,
                        f"{gpu['gpu_name']} — {gpu['vram_gb']} GB VRAM")
                    add('device_check', bool(gpu.get('device_reachable')),
                        'CUDA tensor op executed on device'
                        if gpu.get('device_reachable') else 'CUDA device not executable')
                    if not gpu.get('device_reachable'):
                        cuda_ok = False
                else:
                    add('cuda_available', False, gpu.get('error', 'CUDA غير متاح'))
            else:
                cuda_ok = False
                add('cuda_available', False, 'يتطلب CUDA 12.x build (2.8.0+cu126/+cu128)')
        except Exception as e:
            cuda_ok = False
            add('torch_cuda_build', False, str(e))
            add('cuda_available', False, 'torch غير مستورد')
        # الجاهزية = CUDA متاح وفعّال — إن لم يكن، جاهزية المحرك false (لا CPU fallback).
        add('will_run_on', cuda_ok,
            'NVIDIA CUDA GPU' if cuda_ok else 'CUDA غير متاح — لن يعمل Habibi (لا CPU fallback)')
        try:
            import torchaudio  # noqa: F401
            import torchcodec  # noqa: F401
            add('audio_runtime', True, 'torchaudio and torchcodec import successfully')
        except Exception as e:
            add('audio_runtime', False, f'{type(e).__name__}: {e}')
        try:
            cli = _resolve_habibi_cli()
            add('cli', True, ' '.join(cli))
        except Exception as e:
            add('cli', False, str(e))
        for pid in _VOICE_MODE_SAMPLES.get(engine, ('habibi-eg-male',)):
            try:
                prof = resolve_speaker_profile(pid)
                add(f'sample:{pid}', True, prof['ref_audio_path'])
            except Exception as e:
                add(f'sample:{pid}', False, str(e)[:200])
        add('hf_model_cache', _habibi_model_cached(), str(_hf_model_cache_dir()))
    elif engine.startswith('ar-') and '-' in engine:
        add('edge_tts', importlib.util.find_spec('edge_tts') is not None, 'edge-tts')
    elif engine in ('ar', 'en'):
        add('gtts', importlib.util.find_spec('gtts') is not None, 'gTTS')
    elif 'piper' in engine or 'kareem' in engine:
        add('piper', bool(shutil.which('piper')), 'piper binary')

    return {
        'engine': engine,
        'python': sys.executable,
        'ready': all(c['ok'] for c in checks),
        'checks': checks,
        'install_hint': HABIBI_INSTALL_CMD if engine.startswith('habibi-eg') else '',
    }


def _probe_duration(audio_path: Path) -> float:
    """ffprobe مدة الملف الصوتي بالثواني (0 إذا غير صالح)."""
    try:
        out = subprocess.check_output(
            ['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
             '-of', 'default=noprint_wrappers=1:nokey=1', str(audio_path)],
            text=True, timeout=10,
        ).strip()
        return max(float(out), 0.0)
    except Exception:
        return 0.0


def _sentence_subtitles(text: str, duration: float):
    """قسّم النص إلى جمل ووزّعها على المدى (للمحركات بدون boundary data)."""
    sentences = [s.strip() for s in re.split(r'[.!?؟\n]+', text) if s.strip()]
    if not sentences:
        return [{'start': 0.0, 'end': round(duration, 2), 'text': text}]
    if duration <= 0:
        duration = max(len(sentences) * 2.0, 6.0)
    # وزن بالطول النسبي للجملة (نص أطول = وقت أطول)
    total_len = sum(len(s) for s in sentences)
    subs = []
    t = 0.0
    for s in sentences:
        share = (len(s) / total_len) if total_len else (1 / len(sentences))
        seg = max(share * duration, 1.2)
        subs.append({'start': round(t, 2), 'end': round(min(t + seg, duration), 2), 'text': s})
        t += seg
    return subs


# ── Habibi-TTS EGY (صوت مصري محلي — أصوات متعددة عبر voices/profiles.json) ──
def generate_habibi(text: str, out_path: Path, profile_id: str = 'habibi-eg-male',
                    ref_audio: str = '', ref_text: str = '',
                    speed=None, cfg_strength=None, nfe_step=None,
                    dialect=None, remove_silence=False):
    """Generate via Habibi-TTS Specialized EGY. No fallback. Returns (dur, subs).
    يستدعي CLI بمسار صريح من sys.executable — لا اعتماد على PATH (profile_id من voices/profiles.json).
    Wave 4: --ref-audio / --ref-text يسمحان باستنساخ صوت مخصص (media/voices/<clip>)
    — override صريح على المرجع الافتراضي، وغياب الملف خطأ واضح بلا أي صمت (Rule 27).
    Wave 9B: نبرات المشاهد — speed/cfg_strength/nfe_step/dialect/remove_silence
    تُمرَّر فعلياً إلى CLI (بلا قيم مختلقة: كل معامل يظهر في الأمر المنفَّذ)."""
    # 1) Pre-flight للبيئة ثم العينة المرجعية من السجل (غياب الملف = خطأ صريح — Rule 27).
    _habibi_preflight()
    profile = resolve_speaker_profile(profile_id)
    ref_path = Path(ref_audio).resolve() if ref_audio else Path(profile['ref_audio_path'])
    if not ref_path.exists():
        raise RuntimeError(f'Habibi: ملف الصوت المرجعي غير موجود — {ref_path}')
    ref_txt = ref_text if ref_audio else str(profile.get('ref_text') or '')
    # 2) تحرير VRAM من LMStudio قبل التوليد على CUDA (LMS_AUTO_UNLOAD=1) — لا يكسر التشغيل.
    release_lmstudio_vram()
    # 3) CLI بمسار صريح.
    cli = _resolve_habibi_cli()
    # Habibi CLI ينتج WAV؛ نحوّله إلى MP3 لاحقاً.
    tmp_dir = out_path.parent / f'{out_path.stem}_habibi_tmp'
    tmp_dir.mkdir(parents=True, exist_ok=True)
    wav_path = tmp_dir / 'out.wav'
    cmd = cli + ['-m', 'Specialized', '-d', (dialect or 'EGY'), '-r', str(ref_path)]
    if ref_txt:
        cmd += ['-s', ref_txt]
    if speed is not None:
        cmd += ['--speed', str(speed)]
    if cfg_strength is not None:
        cmd += ['--cfg_strength', str(cfg_strength)]
    if nfe_step is not None:
        cmd += ['--nfe_step', str(nfe_step)]
    if remove_silence:
        cmd += ['--remove_silence']
    cmd += ['-t', text, '-o', str(tmp_dir), '-w', 'out.wav', '--device', HABIBI_DEVICE]
    print('Habibi-TTS EGY: generating on NVIDIA CUDA GPU', file=sys.stderr, flush=True)
    started = time.monotonic()
    try:
        # Force offline mode for this child process: inference must never fetch model files.
        offline_env = os.environ.copy()
        offline_env['HF_HUB_OFFLINE'] = '1'
        offline_env['HF_HUB_DISABLE_TELEMETRY'] = '1'
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=1800, env=offline_env)
    except subprocess.TimeoutExpired:
        raise RuntimeError('Habibi: انتهت المهلة (30 دقيقة) — النص طويل جداً أو الجهاز مشغول')
    except FileNotFoundError as e:
        raise RuntimeError(f'Habibi: تعذّر تنفيذ CLI ({cli[0]}): {e}. أعد التثبيت: {HABIBI_INSTALL_CMD}')
    generation_secs = time.monotonic() - started
    if proc.returncode != 0 or not wav_path.exists():
        raise RuntimeError(
            f'Habibi فشل (exit {proc.returncode}): '
            f'stderr: {_tail(proc.stderr, 400)} | stdout: {_tail(proc.stdout, 300)}'
        )
    if wav_path.stat().st_size < 1000:
        raise RuntimeError(f'Habibi: ملف WAV فارغ/تالف ({wav_path.stat().st_size} bytes)')
    # 3) WAV → MP3 مع تحقق صريح من نجاح التحويل (لا يُعتبر الفشل نجاحاً).
    conv = subprocess.run(
        ['ffmpeg', '-y', '-i', str(wav_path), '-codec:a', 'libmp3lame', '-qscale:a', '2', str(out_path)],
        capture_output=True, text=True, timeout=60,
    )
    if conv.returncode != 0 or not out_path.exists() or out_path.stat().st_size < 2000:
        raise RuntimeError(
            f'فشل تحويل WAV→MP3 (ffmpeg exit {conv.returncode}): stderr: {_tail(conv.stderr, 300)}'
        )
    wav_path.unlink(missing_ok=True)
    # 4) تحقق نهائي من صلاحية MP3 (المدة).
    duration = _probe_duration(out_path)
    if duration < 1:
        raise RuntimeError(
            f'Habibi: الملف الناتج غير صالح — MP3 موجود ({out_path.stat().st_size} bytes) '
            f'لكن المدة {duration}s (تحقق ffmpeg/ffprobe)'
        )
    subtitles = _sentence_subtitles(text, duration)
    # قياسات حقيقية مقاسة — بلا أرقام متخيلة: طول النص، زمن التوليد، مدة الصوت، RTF.
    rtf = (generation_secs / duration) if duration > 0 else 0.0
    print(
        f'Habibi-TTS EGY: done on CUDA — text {len(text)} chars | generation {generation_secs:.1f}s '
        f'| audio {duration:.1f}s | RTF {rtf:.2f}x (generation time / audio duration)', file=sys.stderr, flush=True,
    )
    return duration, subtitles


# ── Edge TTS ───────────────────────────────────────────────────────────
def generate_edge_tts(text: str, voice: str, rate: str, volume: str, out_path: Path):
    """Generate via Edge TTS. NO fallback on failure — raises RuntimeError."""
    import edge_tts
    cues = []
    communicate = edge_tts.Communicate(text, voice=voice, rate=rate, volume=volume)
    with open(out_path, 'wb') as f:
        async def _stream():
            async for chunk in communicate.stream():
                if chunk['type'] == 'audio':
                    f.write(chunk['data'])
                elif chunk['type'] in ('SentenceBoundary', 'WordBoundary'):
                    start_s = chunk['offset'] / 10_000_000.0
                    dur_s = chunk['duration'] / 10_000_000.0
                    cues.append({'type': chunk['type'], 'start': round(start_s, 3),
                                 'end': round(start_s + dur_s, 3), 'text': chunk['text']})
        import asyncio
        asyncio.run(_stream())
    word_cues = [c for c in cues if c['type'] == 'WordBoundary']
    sent_cues = [c for c in cues if c['type'] == 'SentenceBoundary']
    subtitles = []
    if word_cues:
        for i in range(0, len(word_cues), 5):
            grp = word_cues[i:i + 5]
            subtitles.append({'start': grp[0]['start'], 'end': grp[-1]['end'],
                              'text': ' '.join(g['text'] for g in grp)})
    elif sent_cues:
        subtitles = [{'start': c['start'], 'end': c['end'], 'text': c['text']} for c in sent_cues]
    duration = _probe_duration(out_path)
    if not subtitles:
        subtitles = _sentence_subtitles(text, duration)
    return duration, subtitles


# ── gTTS (explicit choice only — never auto-fallback) ──────────────────
def generate_gtts(text: str, lang: str, out_path: Path):
    from gtts import gTTS
    gTTS(text=text, lang=lang, slow=False).save(str(out_path))
    duration = _probe_duration(out_path)
    return duration, _sentence_subtitles(text, duration)


# ── Piper offline ──────────────────────────────────────────────────────
def generate_piper(text: str, model_path: str, rate_str: str, out_path: Path):
    wav_path = out_path.with_suffix('.wav')
    cmd = ['piper', '--model', model_path, '--output_file', str(wav_path)]
    if rate_str:
        rate_val = 1.0
        try:
            if rate_str.startswith('+'):
                rate_val = 1.0 + float(rate_str.strip('+').strip('%')) / 100.0
            elif rate_str.startswith('-'):
                rate_val = 1.0 - float(rate_str.strip('-').strip('%')) / 100.0
        except ValueError:
            pass
        cmd.extend(['--length-scale', str(1.0 / rate_val)])
    proc = subprocess.run(cmd, input=text.encode('utf-8'), capture_output=True, timeout=60)
    if proc.returncode != 0 or not wav_path.exists():
        raise RuntimeError(f'Piper failed: {proc.stderr.decode()[:200]}')
    subprocess.run(['ffmpeg', '-y', '-i', str(wav_path), '-codec:a', 'libmp3lame', '-qscale:a', '2', str(out_path)],
                   capture_output=True, timeout=30)
    wav_path.unlink(missing_ok=True)
    duration = _probe_duration(out_path)
    return duration, _sentence_subtitles(text, duration)


def generate(text: str, voice: str = 'habibi-eg', rate: str = '+0%',
             volume: str = '+0%', out_path: Path = None,
             ref_audio: str = '', ref_text: str = '', tone: str = '',
             speed=None, cfg_strength=None, nfe_step=None,
             dialect=None, remove_silence=False) -> dict:
    """Unified entry point. كل محرك صريح — لا تحوّل تلقائي عند الفشل.
    voice: 'habibi-eg' (مصري محلي، افتراضي) | 'ar-EG-ShakirNeural' (edge) |
           'ar'/'en' (gtts) | 'piper'/'kareem' (piper).
    Wave 4: ref_audio/ref_text — استنساخ صوت مخصص (habibi فقط، override صريح).
    Wave 9B: tone = نبرة مشهد قياسية (تُطبّق معاملاتها الحرفية) — المحرك
    لا يتغير أبداً بسبب النبرة؛ speed/cfg… صريحة تتجاوز النبرة عند تمريرها."""
    if out_path is None:
        out_path = ASSETS_VOICES / f'vo_{abs(hash(text)) & 0xFFFFFFFFFF:x}.mp3'
    out_path.parent.mkdir(parents=True, exist_ok=True)

    preset = get_preset(tone) if str(tone or '').strip() else None
    if preset:
        if speed is None:
            speed = preset.speed
        if cfg_strength is None:
            cfg_strength = preset.cfg_strength
        if nfe_step is None:
            nfe_step = preset.nfe_step
        if dialect is None:
            dialect = preset.dialect
        if remove_silence is False:
            remove_silence = preset.remove_silence
        if not ref_audio:
            ra, rt = preset.ref_audio_candidate, preset.ref_text_candidate
            if ra.is_file():  # رجوع صادق للمرجع الافتراضي عند الغياب — بلا خطأ
                ref_audio, ref_text = str(ra), (rt.read_text(encoding='utf-8').strip()
                                                if rt.is_file() else '')

    engine = 'unknown'
    subtitles: list = []
    duration = 0.0

    if voice in ('habibi-eg', 'habibi-eg-male', 'habibi-eg-female'):
        # الأصوات المصرية المحلية (habibi-eg مرادف خلفي للمذيع الرجالي) — لا fallback.
        duration, subtitles = generate_habibi(text, out_path, profile_id=voice,
                                              ref_audio=ref_audio, ref_text=ref_text,
                                              speed=speed, cfg_strength=cfg_strength,
                                              nfe_step=nfe_step, dialect=dialect,
                                              remove_silence=remove_silence)
        engine = 'habibi-tts (EGY)' if not ref_audio else 'habibi-tts (EGY custom clone)'
    elif '-' in voice and voice not in ('ar', 'en'):
        # Edge TTS — فشل يوقف العملية (لا تحوّل إلى gTTS). سرعة النبرة → rate صريح.
        if preset:
            rate = edge_rate(preset)
        duration, subtitles = generate_edge_tts(text, voice, rate, volume, out_path)
        engine = f'edge-tts ({voice})'
    elif voice in ('ar', 'en'):
        if speed is not None and speed != 1.0:
            raise ValueError(f'gTTS لا يدعم السرعة — استخدم habibi-eg أو edge-tts عند طلب tone/speed (بلا تحويل صامت)')
        duration, subtitles = generate_gtts(text, voice, out_path)
        engine = f'gtts ({voice})'
    elif 'kareem' in voice or 'piper' in voice:
        model = str(STUDIO.parent / 'voices' / 'ar_JO' / 'kareem' / 'medium' / 'ar_JO-kareem-medium.onnx')
        if preset:
            pct = int(round((preset.speed - 1.0) * 100))
            rate = f'{pct:+d}%'
        duration, subtitles = generate_piper(text, model, rate, out_path)
        engine = 'piper (ar_JO-kareem)'
    else:
        raise ValueError(f'Unknown voice: {voice}')

    sub_path = out_path.with_suffix('.subtitles.json')
    sub_path.write_text(json.dumps(subtitles, ensure_ascii=False, indent=2), encoding='utf-8')
    return {'mp3_path': str(out_path), 'subtitles_path': str(sub_path),
            'duration_sec': round(duration, 2), 'subtitles': subtitles, 'engine': engine,
            'tone': preset.name if preset else ''}


def generate_scenes_with_tones(spec: dict, base_out: Path = None) -> dict:
    """Wave 9B — توليد صوت لكل مشهد بنبرته المحفوظة من مصنع الدروس.
    spec: {voice, out_dir, scenes: [{id, text, tone}]} — بلا أي محرك بديل صامت:
    فشل أي مشهد يوقف العملية بخطأ واضح يحمل معرّف المشهد."""
    scenes = spec.get('scenes') or []
    if not scenes:
        raise ValueError('لا مشاهد في --scenes-tones — ملف JSON صالح مطلوب (Rule 27)')
    out_dir = Path(spec.get('out_dir') or (
        (base_out.parent / 'scenes_tones') if base_out else (ASSETS_VOICES / 'scenes_tones')))
    out_dir.mkdir(parents=True, exist_ok=True)
    voice = str(spec.get('voice') or 'habibi-eg')
    results = []
    for i, sc in enumerate(scenes):
        tone = str(sc.get('tone') or '').strip()
        kw = apply_tone_to_generate_kwargs(get_preset(tone)) if tone else {}
        path = out_dir / f"{str(sc.get('id') or f'scene_{i + 1}').replace('/', '_')}.mp3"
        try:
            res = generate(str(sc.get('text') or ''), voice=voice, out_path=path,
                           tone=tone, **kw)
        except Exception as exc:
            raise RuntimeError(f"فشل صوت المشهد «{sc.get('id')}» بنبرة «{tone or 'افتراضية'}»: {exc}") from exc
        results.append({'id': sc.get('id'), 'tone': tone or 'default',
                        'duration_sec': res['duration_sec'], 'engine': res['engine'],
                        'mp3_path': res['mp3_path']})
    return {'out_dir': str(out_dir), 'count': len(results),
            'voice': voice, 'scenes': results}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Generate voiceover MP3 + subtitles (no auto-fallback)')
    parser.add_argument('--text', help='Text to synthesize')
    parser.add_argument('--voice', default='habibi-eg', help='habibi-eg | ar-EG-ShakirNeural | ar | en | piper')
    parser.add_argument('--rate', default='+0%')
    parser.add_argument('--volume', default='+0%')
    parser.add_argument('--out', default=None)
    parser.add_argument('--ref-audio', default='', help='Wave 4: ملف صوت مرجعي مخصص لاستنساخ الصوت (habibi فقط)')
    parser.add_argument('--ref-text', default='', help='Wave 4: نص العينة المرجعية المخصصة (اختياري)')
    parser.add_argument('--check-voice', metavar='ENGINE', help='فحص جاهزية المحرك (JSON بدون توليد): habibi-eg-male | habibi-eg-female | habibi-eg-podcast | ...')
    parser.add_argument('--dialogue-json', metavar='PATH', help='ملف scenes[] (عقد Wave 1) لتوليد بودكاست حواري متعدد الأصوات')
    parser.add_argument('--voice-mode', default='podcast', choices=list(DIALOGUE_VOICE_MODES), help='solo_male | solo_female | podcast (مع --dialogue-json)')
    # Wave 9B — نبرات مصنع الدروس (توافق خلفي كامل: كلها اختيارية والافتراضي كما كان)
    parser.add_argument('--tone', default='', help='نبرة مشهد قياسية: confident_intro | calm_explain | slow_formula | step_by_step | urgent_tip | quiz_hook | crisp_recap | warm_cta')
    parser.add_argument('--speed', type=float, default=None, help='تجاوز صريح لسرعة النبرة (habibi/edge/piper)')
    parser.add_argument('--cfg-strength', type=float, default=None, help='تجاوز صريح لـ cfg_strength (habibi فقط)')
    parser.add_argument('--nfe-step', type=int, default=None, help='تجاوز صريح لـ nfe_step (habibi فقط)')
    parser.add_argument('--dialect', choices=['EGY', 'MSA', 'UNK'], default=None, help='لهجة habibi (الافتراضي EGY كما كان)')
    parser.add_argument('--remove-silence', action='store_true', help='إزالة الصمت عبر habibi CLI')
    parser.add_argument('--scenes-tones', metavar='PATH', help='JSON: {voice, out_dir, scenes:[{id, text, tone}]} — صوت لكل مشهد بنبرته')
    parser.add_argument('--strict-check', action='store_true',
                        help='مع --check-voice: الخروج برمز خطأ (1) عندما ready=false — يُستخدم من المُثبّت')
    args = parser.parse_args()

    if args.check_voice:
        # وضع فحص الجاهزية: يُستخدم من الـAPI قبل بدء الإنتاج.
        report = check_voice_readiness(args.check_voice)
        print(json.dumps(report, ensure_ascii=False, indent=2))
        if args.strict_check and not report.get('ready'):
            # المُثبّت (install-habibi.sh) يجب أن يفشل صراحةً عند الجاهزية الزائفة.
            failed = [c for c in report.get('checks', []) if not c.get('ok')]
            print(
                'STRICT CHECK FAILED — readiness=false: '
                + '; '.join(f"{c['name']}: {c['detail']}" for c in failed),
                file=sys.stderr,
            )
            sys.exit(1)
        sys.exit(0)

    if args.dialogue_json:
        scenes = load_scenes_file(args.dialogue_json)
        out = Path(args.out) if args.out else ASSETS_VOICES / 'dialogue_podcast.mp3'
        result = generate_dialogue_voiceover(scenes, args.voice_mode, out)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        sys.exit(0)

    if args.scenes_tones:
        try:
            spec = json.loads(Path(args.scenes_tones).read_text(encoding='utf-8'))
        except (OSError, json.JSONDecodeError) as exc:
            print(f'تعذر قراءة ملف النبرات: {exc}', file=sys.stderr)
            sys.exit(2)
        try:
            result = generate_scenes_with_tones(spec, Path(args.out) if args.out else None)
        except (ValueError, TonePresetError, RuntimeError) as exc:
            print(f'فشل توليد النبرات: {exc}', file=sys.stderr)
            sys.exit(3)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        sys.exit(0)

    if not args.text:
        parser.error('--text مطلوب (أو استخدم --check-voice ENGINE أو --dialogue-json PATH أو --scenes-tones PATH)')
    out = Path(args.out) if args.out else None
    result = generate(args.text, args.voice, args.rate, args.volume, out,
                      ref_audio=args.ref_audio, ref_text=args.ref_text,
                      tone=args.tone, speed=args.speed, cfg_strength=args.cfg_strength,
                      nfe_step=args.nfe_step, dialect=args.dialect,
                      remove_silence=args.remove_silence)
    print(json.dumps(result, ensure_ascii=False, indent=2))
