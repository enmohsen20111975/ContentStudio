#!/usr/bin/env bash
# =============================================================================
# verify-habibi-gpu.sh — تحقق GPU حقيقي شامل لبيئة Habibi-TTS EGY (الأقسام 7+8)
# =============================================================================
# يُشغَّل على جهاز NVIDIA الفعلي بعد تثبيت البيئة:
#   bash remotion-studio/verify-habibi-gpu.sh
# اختياري — مقارنة زمن CPU القديم (إن وجدت .venv-habibi):
#   bash remotion-studio/verify-habibi-gpu.sh --cpu-baseline
#
# يقيس فعلياً ولا يخترع أرقاماً: كل قيمة مأخوذة من قياس مباشر أثناء التشغيل.
# P1 (2026-12-19): دليل الاستدلال الفعلي الآن على مستوى عملية الحساب نفسها
# (nvidia-smi --query-compute-apps) وليس استخدام GPU العام فقط — يجب أن تظهر
# عملية بايثون الخاصة بـ .venv-habibi-gpu كعملية compute حقيقية على GPU.
# =============================================================================
set -uo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
GPU_VENV="${HABIBI_VENV_DIR:-$PROJECT_ROOT/.venv-habibi-gpu}"
GPU_PY="$GPU_VENV/bin/python"
CPU_VENV="${HABIBI_CPU_VENV_DIR:-$PROJECT_ROOT/.venv-habibi}"
CPU_PY="$CPU_VENV/bin/python"
OUT_DIR="$PROJECT_ROOT/data/verify-habibi-gpu"
mkdir -p "$OUT_DIR"

# نص عربي مصري حقيقي — نفس أسلوب نماذج المنصة (قابل للتجاوز عبر HABIBI_VERIFY_TEXT).
SAMPLE_TEXT="${HABIBI_VERIFY_TEXT:-دلوقتي هنعرفك تستثمر صح في البورصة المصرية. اضغط على اللينك وابدأ رحلتك مع دليل الاستثمار.}"

FAIL=0
step() { echo ""; echo "── $1 ─────────────────────────────────────────"; }

step "0) المفسّر الفعلي الذي تستخدمه واجهة Remotion (القسم 8)"
if [[ -x "$GPU_PY" ]]; then
  echo "✓ بيئة GPU موجودة: $GPU_PY"
  echo "  Remotion API يحسم هذا المسار تلقائياً"
  echo "  (render-pipeline.ts → HABIBI_PYTHON / ecosystem.config.js → .venv-habibi-gpu/bin/python)"
else
  echo "✗ بيئة GPU غير موجودة: $GPU_PY — شغّل أولاً: bash remotion-studio/install-habibi.sh"
  exit 1
fi

step "1-3) torch.cuda.is_available + اسم GPU + حساب توتر CUDA مقابل CPU"
"$GPU_PY" - <<'PY' || FAIL=1
import json, sys
import torch
if torch.cuda.is_available() is not True:
    sys.exit("✗ torch.cuda.is_available() != True — التحقيق فشل (لا تحويل إلى CPU).")
name = torch.cuda.get_device_name(0)
props = torch.cuda.get_device_properties(0)
vram = props.total_memory / (1024 ** 3)
a = torch.randn(512, 512, device="cuda"); b = torch.randn(512, 512, device="cuda")
cuda_sum = float((a @ b).sum()); cpu_sum = float((a.cpu() @ b.cpu()).sum())
ok = abs(cuda_sum - cpu_sum) <= 1e-2 * max(1.0, abs(cpu_sum))
print(json.dumps({
    "cuda_available": True, "gpu": name, "vram_gb": round(vram, 2),
    "cuda_compute_capability": f"{props.major}.{props.minor}",
    "cuda_tensor_sum": cuda_sum, "cpu_tensor_sum": cpu_sum,
    "cuda_compute_correct": ok,
}, ensure_ascii=False))
sys.exit(0 if ok else "✗ حساب CUDA لا يطابق CPU — فشل")
PY
[[ $FAIL -eq 0 ]] || { echo "✗ فشل تحقق CUDA الأساسي — إيقاف."; exit 1; }

step "4) nvidia-smi — التعريف والـ GPU كما يراها النظام"
if command -v nvidia-smi >/dev/null 2>&1; then
  nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv,noheader || true
else
  echo "⚠ nvidia-smi غير موجود في PATH — مراقبة الاستخدام أثناء التوليد لن تكون متاحة."
fi

step "5-8) توليد صوت مصري حقيقي + مراقبة عملية الحساب الفعلية على GPU"
NVIDIA_LOG="$OUT_DIR/nvidia-smi-during-inference.csv"
COMPUTE_LOG="$OUT_DIR/compute-apps-during-inference.csv"
PROCESS_EVIDENCE="$OUT_DIR/inference-process-evidence.txt"
: > "$NVIDIA_LOG"
: > "$COMPUTE_LOG"
: > "$PROCESS_EVIDENCE"
POLL_PID=""
if command -v nvidia-smi >/dev/null 2>&1; then
  (
    while true; do
      # استخدام GPU العام (ثانوي)
      nvidia-smi --query-gpu=memory.used,utilization.gpu --format=csv,noheader,nounits >> "$NVIDIA_LOG" 2>/dev/null
      # عمليات الحساب الفعلية (P1: الدليل الأساسي — PID + اسم العملية + ذاكرة كل عملية)
      nvidia-smi --query-compute-apps=pid,process_name,used_memory --format=csv,noheader,nounits >> "$COMPUTE_LOG" 2>/dev/null
      sleep 1
    done
  ) &
  POLL_PID=$!
  trap '[[ -n "$POLL_PID" ]] && kill "$POLL_PID" 2>/dev/null' EXIT
fi

VO_OUT="$OUT_DIR/verify_gpu.mp3"
rm -f "$VO_OUT" "$OUT_DIR/verify_gpu.subtitles.json"
T0=$(date +%s.%N)
# التوليد في الخلفية حتى نراقب عملية الحساب أثناء تشغيلها الفعلي
"$GPU_PY" "$SCRIPT_DIR/generate_voiceover.py" \
  --voice habibi-eg --text "$SAMPLE_TEXT" --out "$VO_OUT" &
GEN_PID=$!
# أثناء التشغيل: كل عملية compute تظهر في nvidia-smi نتحقق أن سطر أوامرها
# يعود فعلاً لبيئة .venv-habibi-gpu (وليس أي عملية GPU أخرى كانت تعمل سابقاً).
while kill -0 "$GEN_PID" 2>/dev/null; do
  if [[ -s "$COMPUTE_LOG" ]]; then
    while IFS=, read -r pid pname pmem; do
      pid="$(echo "$pid" | tr -d ' ')"
      [[ -z "$pid" || ! "$pid" =~ ^[0-9]+$ ]] && continue
      if grep -q "^${pid}  " "$PROCESS_EVIDENCE" 2>/dev/null; then continue; fi
      CMDLINE="$(tr '\0' ' ' < "/proc/${pid}/cmdline" 2>/dev/null || echo '')"
      if [[ "$CMDLINE" == *".venv-habibi-gpu"* || "$CMDLINE" == *"habibi-tts_infer-cli"* ]]; then
        echo "PID ${pid}  ${pname}  ${pmem} MiB  CMD: ${CMDLINE:0:160}" >> "$PROCESS_EVIDENCE"
        echo "✓ دليل عملية حساب فعلية: PID ${pid} (${pname}) على GPU — ${pmem} MiB — من بيئة GPU"
      fi
    done < <(tail -20 "$COMPUTE_LOG")
  fi
  sleep 1
done
wait "$GEN_PID" || FAIL=1
T1=$(date +%s.%N)
[[ -n "$POLL_PID" ]] && { kill "$POLL_PID" 2>/dev/null; wait "$POLL_PID" 2>/dev/null; POLL_PID=""; }
[[ $FAIL -eq 0 ]] || { echo "✗ فشل التوليد على GPU — راجع الرسائل أعلاه."; exit 1; }

step "9-10) صحة MP3 + التعليقات النصية المولدة"
AUDIO_DUR=$(ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "$VO_OUT" 2>/dev/null || echo 0)
echo "MP3: $VO_OUT — المدة ${AUDIO_DUR}s — الحجم $(stat -c%s "$VO_OUT" 2>/dev/null) bytes"
"$GPU_PY" - "$OUT_DIR/verify_gpu.subtitles.json" <<'PY' || FAIL=1
import json, sys
cues = json.load(open(sys.argv[1], encoding="utf-8"))
assert isinstance(cues, list) and len(cues) >= 1, "لا توجد تعليقات نصية"
assert all(c.get("text") and float(c["end"]) > float(c["start"]) for c in cues), "تعليق تالف"
print(f"✓ التعليقات النصية سليمة: {len(cues)} مقطع (JSON صالح)")
PY
[[ $FAIL -eq 0 ]] || exit 1

step "المقاييس المقاسة فعلياً (بلا تخمين)"
GEN_SECS=$(python3 -c "print(f'{$T1-$T0:.1f}')")
RTF=$(python3 -c "print(f'{($T1-$T0)/max($AUDIO_DUR,0.001):.2f}')")
echo "  طول النص            : ${#SAMPLE_TEXT} حرف"
echo "  مدة الصوت الناتج    : ${AUDIO_DUR}s"
echo "  زمن التوليد الكلي   : ${GEN_SECS}s (يشمل تحميل الموديل + التحويل WAV→MP3)"
echo "  RTF (زمن التوليد ÷ مدة الصوت): ${RTF}x — أقل من 1 يعني أسرع من الزمن الحقيقي"

step "دليل الاستدلال الفعلي — عملية الحساب نفسها (P1: ليس الاستخدام العام فقط)"
if [[ -s "$PROCESS_EVIDENCE" ]]; then
  echo "✓ مثبت: عملية بايثون من بيئة .venv-habibi-gpu نفّذت الحساب على GPU فعلياً:"
  cat "$PROCESS_EVIDENCE" | sed 's/^/    /'
  PEAK_MEM=$(sort -t, -k1 -n "$NVIDIA_LOG" 2>/dev/null | tail -1 | cut -d, -f1 | tr -d ' ')
  MAX_UTIL=$(cut -d, -f2 "$NVIDIA_LOG" 2>/dev/null | tr -d ' ' | sort -n | tail -1)
  [[ -n "$PEAK_MEM" ]] && echo "  ذروة ذاكرة GPU العامة: ${PEAK_MEM} MiB | أعلى استخدام: ${MAX_UTIL}%"
else
  if command -v nvidia-smi >/dev/null 2>&1; then
    echo "✗ لم تُرصد أي عملية حساب من .venv-habibi-gpu على GPU أثناء التوليد الناجح."
    echo "  هذا يعني إما فجوة أخذ عينات (nvidia-smi كل ثانية) أو تنفيذاً على CPU —"
    echo "  أعد التشغيل وافحص: nvidia-smi --query-compute-apps=pid,process_name,used_memory --format=csv"
    FAIL=1
  else
    echo "⚠ nvidia-smi غير متاح — لا يمكن إثبات عملية الحساب على GPU في هذه البيئة."
    echo "  النتيجة صوت صالح لكن بدون دليل GPU — أعد التحقق على جهاز NVIDIA فعلي."
    FAIL=1
  fi
fi

step "11) مقارنة زمن CPU (اختيارية — تُنفّذ فقط مع --cpu-baseline)"
if [[ "${1:-}" == "--cpu-baseline" ]]; then
  if [[ -x "$CPU_PY" ]]; then
    echo "⏳ توليد مرجعي على CPU عبر $CPU_PY — قد يستغرق دقائق..."
    echo "   (يستخدم التنفيذ الأصلي المتوافق مع CPU: generate_voiceover_cpu.py — --device cpu)"
    VO_CPU="$OUT_DIR/verify_cpu.mp3"
    C0=$(date +%s.%N)
    "$CPU_PY" "$SCRIPT_DIR/generate_voiceover_cpu.py" --voice habibi-eg --text "$SAMPLE_TEXT" --out "$VO_CPU" \
      || echo "⚠ فشل التوليد المرجعي على CPU — تُتخطى المقارنة (لا أرقام متخيلة)"
    C1=$(date +%s.%N)
    if [[ -f "$VO_CPU" ]]; then
      CPU_SECS=$(python3 -c "print(f'{$C1-$C0:.1f}')")
      python3 - "$CPU_SECS" "$GEN_SECS" <<'PY'
import sys
cpu, gpu = float(sys.argv[1]), float(sys.argv[2])
if cpu > 0 and gpu > 0:
    print(f"  CPU: {cpu:.1f}s | GPU: {gpu:.1f}s | التسريع: {cpu/gpu:.1f}x (مقاسة من نفس النص وبنفس التنفيذ الأصلي)")
PY
    fi
  else
    echo "⚠ .venv-habibi (CPU) غير موجودة — تُتخطى المقارنة (لا أرقام متخيلة)"
  fi
else
  echo "(تُتخطى — شغّل مع --cpu-baseline للمقارنة مع بيئة CPU القديمة)"
fi

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "✅ اكتمل التحقق — دليل عملية الحساب على GPU مثبت. النواتج محفوظة محلياً في: $OUT_DIR"
  echo "   (مجلد data/ — غير مرفوع إلى git)"
else
  echo "✗ اكتمل التحقق بإخفاق — لا تُعتبر بيئة Habibi GPU مؤكدة دون دليل عملية الحساب."
fi
[[ $FAIL -eq 0 ]] || exit 1
