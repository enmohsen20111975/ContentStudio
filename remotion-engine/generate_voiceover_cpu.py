#!/usr/bin/env python3
"""
generate_voiceover_cpu.py — CPU benchmark harness (benchmark-only, NOT used by the app).
=======================================================================================
هذا ملف المعيار (benchmark) لبيئة CPU القديمة .venv-habibi — نسخة حرفية من
التطبيق الأصلي السابق للهجرة إلى GPU (remotion-studio/generate_voiceover.py
@ commit 399162e7)، ويُستخدم حصراً من:
    bash remotion-studio/verify-habibi-gpu.sh --cpu-baseline
لقياس تسريع GPU مقابل نفس التنفيذ الفعلي على CPU (نفس الموديل، نفس الصوت
المرجعي، نفس نص الإدخال — --device cpu ومتطلبات torch==2.8.0+cpu).

لا تستخدمه داخل التطبيق إطلاقاً: واجهة Remotion تستخدم
generate_voiceover.py (GPU فقط، بلا أي تحويل إلى CPU). وجود هذا الملف لا
يُنشئ أي مسار CPU في الإنتاج — هو أداة قياس مستقلة تُشغَّل يدوياً عبر
بيئة .venv-habibi القديمة المحفوظة كما هي.

محركات الصوت المتاحة (نفس الأصل):
  - habibi-eg : Habibi-TTS EGY (صوت مصري محلي — Apache 2.0).
  - edge-tts / gtts / piper — كما في الأصل.

ممنوع التحول تلقائياً إلى gTTS أو أي خدمة خارجية عند فشل المحرك المحلي.

Output: MP3 + JSON subtitles (timed cues for Remotion).
"""
import argparse, json, os, re, subprocess, sys
from pathlib import Path

STUDIO = Path(__file__).resolve().parent
ASSETS_VOICES = STUDIO / 'assets' / 'voiceovers'
ASSETS_VOICES.mkdir(parents=True, exist_ok=True)

HABIBI_REF_AUDIO = STUDIO / 'voices' / 'habibi_egy' / 'ref_EGY.mp3'
HABIBI_REF_TEXT = 'ايه الكلام. بقولك ايه. استخدم صوتي في المحادثات. استخدمه هيعجبك اوي.'

# متطلبات Habibi (للرسائل + فحص الجاهزية). Torch 2.8 هو الحد الأعلى الذي يسمح به Habibi 0.1.3:
# torch==2.8.0+cpu | torchaudio==2.8.0+cpu | torchcodec==0.7.0 | f5-tts==1.2.0 | habibi-tts==0.1.3
HABIBI_DEPS = [
    ('torch', 'torch==2.8.0+cpu'),
    ('torchaudio', 'torchaudio==2.8.0+cpu'),
    ('torchcodec', 'torchcodec==0.7.0'),
    ('f5_tts', 'f5-tts==1.2.0'),
    ('habibi_tts', 'habibi-tts==0.1.3'),
]
HABIBI_INSTALL_CMD = 'bash remotion-studio/install-habibi.sh'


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


def _habibi_preflight():
    """تحقق صارم من الإصدارات والكاش قبل التشغيل؛ لا تنزيل تلقائي."""
    import importlib.metadata as metadata
    import torch
    mismatches = []
    for mod, requirement in HABIBI_DEPS:
        package, expected = requirement.split('==', 1)
        try:
            installed = metadata.version(package)
        except metadata.PackageNotFoundError:
            mismatches.append(f'{package}: missing (required {expected})')
            continue
        if installed != expected:
            mismatches.append(f'{package}: installed {installed}, required {expected}')
    if torch.version.cuda is not None:
        mismatches.append('torch: CUDA build detected; CPU build required')
    try:
        import torchaudio  # noqa: F401
        import torchcodec  # noqa: F401
    except Exception as e:
        mismatches.append(f'audio runtime import failed: {type(e).__name__}: {e}')
    if mismatches:
        raise RuntimeError(
            f'Habibi environment is incompatible in {sys.executable}: '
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

    if engine == 'habibi-eg':
        for mod, pkg in HABIBI_DEPS:
            try:
                package, expected = pkg.split('==', 1)
                installed = __import__('importlib.metadata', fromlist=['version']).version(package)
                add(mod, installed == expected, f'{installed} (required {expected})')
            except Exception:
                add(mod, False, pkg)
        try:
            import torch
            add('torch_cpu', torch.version.cuda is None, 'CPU-only build required')
        except Exception as e:
            add('torch_cpu', False, str(e))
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
        add('ref_audio', HABIBI_REF_AUDIO.exists(), str(HABIBI_REF_AUDIO))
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
        'install_hint': HABIBI_INSTALL_CMD if engine == 'habibi-eg' else '',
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


# ── Habibi-TTS EGY (صوت مصري محلي) ──────────────────────────────────────
def generate_habibi(text: str, out_path: Path):
    """Generate via Habibi-TTS Specialized EGY. No fallback. Returns (dur, subs).
    يستدعي CLI بمسار صريح من sys.executable — لا اعتماد على PATH."""
    # 1) Pre-flight: تحقق من الاعتماديات + الصوت المرجعي قبل بدء الإنتاج.
    _habibi_preflight()
    # 2) CLI بمسار صريح.
    cli = _resolve_habibi_cli()
    # Habibi CLI ينتج WAV؛ نحوّله إلى MP3 لاحقاً.
    tmp_dir = out_path.parent / f'{out_path.stem}_habibi_tmp'
    tmp_dir.mkdir(parents=True, exist_ok=True)
    wav_path = tmp_dir / 'out.wav'
    cmd = cli + [
        '-m', 'Specialized', '-d', 'EGY',
        '-r', str(HABIBI_REF_AUDIO), '-s', HABIBI_REF_TEXT,
        '-t', text, '-o', str(tmp_dir), '-w', 'out.wav', '--device', 'cpu',
    ]
    print(f'🎤 Habibi-TTS EGY: generating (CPU, may take minutes per segment)...', flush=True)
    try:
        # Force offline mode for this child process: inference must never fetch model files.
        offline_env = os.environ.copy()
        offline_env['HF_HUB_OFFLINE'] = '1'
        offline_env['HF_HUB_DISABLE_TELEMETRY'] = '1'
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=1800, env=offline_env)
    except subprocess.TimeoutExpired:
        raise RuntimeError('Habibi: انتهت المهلة (30 دقيقة) — النص طويل جداً للـ CPU أو الجهاز مشغول')
    except FileNotFoundError as e:
        raise RuntimeError(f'Habibi: تعذّر تنفيذ CLI ({cli[0]}): {e}. أعد التثبيت: {HABIBI_INSTALL_CMD}')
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
             volume: str = '+0%', out_path: Path = None) -> dict:
    """Unified entry point. كل محرك صريح — لا تحوّل تلقائي عند الفشل.
    voice: 'habibi-eg' (مصري محلي، افتراضي) | 'ar-EG-ShakirNeural' (edge) |
           'ar'/'en' (gtts) | 'piper'/'kareem' (piper)."""
    if out_path is None:
        out_path = ASSETS_VOICES / f'vo_{abs(hash(text)) & 0xFFFFFFFFFF:x}.mp3'
    out_path.parent.mkdir(parents=True, exist_ok=True)

    engine = 'unknown'
    subtitles: list = []
    duration = 0.0

    if voice == 'habibi-eg':
        # المرشح الأول للصوت المصري المحلي — لا fallback.
        duration, subtitles = generate_habibi(text, out_path)
        engine = 'habibi-tts (EGY)'
    elif '-' in voice and voice not in ('ar', 'en'):
        # Edge TTS — فشل يوقف العملية (لا تحوّل إلى gTTS).
        duration, subtitles = generate_edge_tts(text, voice, rate, volume, out_path)
        engine = f'edge-tts ({voice})'
    elif voice in ('ar', 'en'):
        duration, subtitles = generate_gtts(text, voice, out_path)
        engine = f'gtts ({voice})'
    elif 'kareem' in voice or 'piper' in voice:
        model = str(STUDIO.parent / 'voices' / 'ar_JO' / 'kareem' / 'medium' / 'ar_JO-kareem-medium.onnx')
        duration, subtitles = generate_piper(text, model, rate, out_path)
        engine = 'piper (ar_JO-kareem)'
    else:
        raise ValueError(f'Unknown voice: {voice}')

    sub_path = out_path.with_suffix('.subtitles.json')
    sub_path.write_text(json.dumps(subtitles, ensure_ascii=False, indent=2), encoding='utf-8')
    return {'mp3_path': str(out_path), 'subtitles_path': str(sub_path),
            'duration_sec': round(duration, 2), 'subtitles': subtitles, 'engine': engine}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='CPU benchmark harness (original CPU implementation) — generate voiceover MP3 + subtitles (no auto-fallback)')
    parser.add_argument('--text', help='Text to synthesize')
    parser.add_argument('--voice', default='habibi-eg', help='habibi-eg | ar-EG-ShakirNeural | ar | en | piper')
    parser.add_argument('--rate', default='+0%')
    parser.add_argument('--volume', default='+0%')
    parser.add_argument('--out', default=None)
    parser.add_argument('--check-voice', metavar='ENGINE', help='فحص جاهزية محرك الصوت (طباعة JSON) بدون توليد')
    args = parser.parse_args()

    if args.check_voice:
        # وضع فحص الجاهزية: يُستخدم من الـAPI قبل بدء الإنتاج.
        print(json.dumps(check_voice_readiness(args.check_voice), ensure_ascii=False, indent=2))
        sys.exit(0)

    if not args.text:
        parser.error('--text مطلوب (أو استخدم --check-voice ENGINE)')
    out = Path(args.out) if args.out else None
    result = generate(args.text, args.voice, args.rate, args.volume, out)
    print(json.dumps(result, ensure_ascii=False, indent=2))
