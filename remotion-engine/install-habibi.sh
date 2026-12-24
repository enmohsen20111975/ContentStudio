#!/usr/bin/env bash
# =============================================================================
# Habibi-TTS EGY installer — isolated NVIDIA CUDA (GPU) environment.
# =============================================================================
# ينشئ بيئة .venv-habibi-gpu فقط، ولا يلمس أبداً:
#   .venv-habibi (بيئة CPU القديمة — تبقى كما هي) / .venv-remotion / بيئة المشروع.
#
# المكدس المتحقق منه (2026-12-19) من الفهرس الرسمي download.pytorch.org/whl/cu126:
#   torch==2.8.0+cu126 | torchaudio==2.8.0+cu126 | torchcodec==0.7.0+cu126
#   f5-tts==1.2.0 | habibi-tts==0.1.3
# متطلبات التعريف: NVIDIA driver >= 525.60.13 (توافق CUDA 12.x الثانوي) —
# تم التحقق على driver 550.163.01 مع Quadro RTX 4000 (Turing SM 7.5).
# لا حاجة لتثبيت CUDA Toolkit أو nvcc — عجلات PyTorch تجلب وقت تشغيل CUDA كامل.
# تنزيل موديل Habibi لا يحدث هنا إطلاقاً — الكاش الموجود يُعاد استخدامه كما هو.
# =============================================================================
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
VENV_DIR="${HABIBI_VENV_DIR:-$PROJECT_ROOT/.venv-habibi-gpu}"
PY="${HABIBI_PYTHON:-$VENV_DIR/bin/python}"
CU126_INDEX="https://download.pytorch.org/whl/cu126"

# حماية صريحة: لا يُسمح مطلقاً باستبدال حزم بيئات CPU القديمة بصمت.
case "$(basename "$VENV_DIR")" in
  .venv-habibi|.venv-remotion)
    echo "✗ رفض: الهدف $VENV_DIR هو بيئة قديمة محمية. بيئة GPU هي .venv-habibi-gpu (افتراضي)."
    exit 2 ;;
esac
if [[ "$PY" == *".venv-habibi/bin/python"* || "$PY" == *".venv-remotion/bin/python"* ]]; then
  echo "✗ رفض: HABIBI_PYTHON يشير إلى بيئة قديمة محمية ($PY). بيئة GPU هي .venv-habibi-gpu."
  exit 2
fi

# اختيار Python: يُفضّل 3.12 (كل العجلات موثقة cp312)، والاحتياط 3.13 (cp313 موثق أيضاً).
BASE_PY="${PYTHON_BIN:-}"
if [[ -z "$BASE_PY" ]]; then
  for cand in python3.12 python3.13 python3; do
    if command -v "$cand" >/dev/null 2>&1; then
      if "$cand" -c 'import sys; sys.exit(0 if sys.version_info >= (3,10) else 1)' 2>/dev/null; then
        BASE_PY="$cand"; break
      fi
    fi
  done
fi
[[ -n "$BASE_PY" ]] || { echo "✗ لم أجد Python 3.10+ (يُفضّل python3.12)"; exit 1; }

# إنشاء بيئة GPU مستقلة (أو استخدامها إن كانت موجودة — المُثبّت قابل للتكرار بأمان).
if [[ ! -x "$PY" ]]; then
  if [[ "$PY" != "$VENV_DIR/bin/python" ]]; then
    echo "✗ HABIBI_PYTHON غير موجود أو غير قابل للتنفيذ: $PY"
    exit 1
  fi
  echo "==> إنشاء بيئة Habibi GPU مستقلة: $VENV_DIR (باستخدام $BASE_PY)"
  "$BASE_PY" -m venv "$VENV_DIR"
  PY="$VENV_DIR/bin/python"
fi
echo "==> Python: $("$PY" --version 2>&1) @ $PY"
"${PY}" -c 'import sys; sys.exit(0 if sys.version_info >= (3,10) else 1)' || { echo "✗ يتطلب Python 3.10+"; exit 1; }

# فحص حالة الحزمة المثبتة. للحزمة torch يُشترط ألا تكون CPU-only.
# الحالات: OK (متوافق — يُحتفظ به) | MISSING (يُثبَّت) | INCOMPATIBLE (يُستبدل داخل بيئة GPU فقط).
check_stack() {
  "${PY}" - "$1" "$2" <<'PY'
import importlib.metadata as md
import sys
pkg, expected = sys.argv[1:]
try:
    installed = md.version(pkg)
except md.PackageNotFoundError:
    print("MISSING")
    raise SystemExit(0)
if installed != expected:
    print(f"INCOMPATIBLE: {pkg}=={installed}; expected {expected}")
    raise SystemExit(0)
if pkg == "torch":
    import torch
    if torch.version.cuda is None:
        print(f"INCOMPATIBLE: {pkg}=={installed} is CPU-only; CUDA build required")
        raise SystemExit(0)
print("OK")
PY
}

install_exact() {
  local pkg="$1" expected="$2" spec="$3" state
  state="$(check_stack "$pkg" "$expected")"
  case "$state" in
    OK)
      echo "==> الاحتفاظ بـ $pkg المتوافق الموجود ($expected)"
      ;;
    MISSING)
      echo "==> تثبيت $spec من فهرس cu126"
      "${PY}" -m pip install "$spec" --index-url "$CU126_INDEX"
      ;;
    *)
      # الاستبدال مسموح فقط داخل بيئة GPU المخصصة لهذا المُثبّت.
      if [[ "$PY" != "$VENV_DIR/bin/python" ]]; then
        echo "✗ $pkg غير متوافق داخل بيئة خارج .venv-habibi-gpu؛ لن أستبدله تلقائياً: $state"
        exit 2
      fi
      echo "==> استبدال $pkg غير المتوافق داخل بيئة GPU المستقلة: $state"
      "${PY}" -m pip install --force-reinstall --no-deps "$spec" --index-url "$CU126_INDEX"
      ;;
  esac
}

install_exact torch 2.8.0+cu126 'torch==2.8.0+cu126'
install_exact torchaudio 2.8.0+cu126 'torchaudio==2.8.0+cu126'
install_exact torchcodec 0.7.0+cu126 'torchcodec==0.7.0+cu126'

# قيود صارمة تمنع أي حل بديل CPU عند تثبيت f5-tts/habibi-tts (تبعياتهما torch غير مقيّدة).
CONSTRAINTS="$(mktemp)"
trap 'rm -f "$CONSTRAINTS"' EXIT
cat > "$CONSTRAINTS" <<'EOF'
torch==2.8.0+cu126
torchaudio==2.8.0+cu126
torchcodec==0.7.0+cu126
click>=8.4.2
EOF
echo "==> تثبيت f5-tts و habibi-tts مع قيود CUDA الصارمة (بدون محركات اختيارية)"
"${PY}" -m pip install --upgrade-strategy only-if-needed --constraint "$CONSTRAINTS" \
  --extra-index-url "$CU126_INDEX" f5-tts==1.2.0 habibi-tts==0.1.3 'click>=8.4.2'

# =============================================================================
# التحقق الإلزامي بعد التثبيت — التثبيت بلا تحقق CUDA يُعد فشلاً.
# =============================================================================
echo "==> التحقق من CUDA الفعلي (is_available + اسم GPU + حساب توتر حقيقي + الاستيرادات)"
"${PY}" - <<'PY'
import importlib.metadata as md
import sys

import torch

if torch.cuda.is_available() is not True:
    sys.exit(
        "✗ torch.cuda.is_available() ليس True — لن يعمل Habibi على GPU. "
        "تحقق من nvidia-smi وتعريف NVIDIA (المطلوب >= 525.60.13)."
    )
name = torch.cuda.get_device_name(0)
vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024 ** 3)
# تحقق من صحة الحساب على CUDA مقارنة بـ CPU (اختبار توتر فعلي لا مجرد توفر).
a = torch.randn(256, 256, device="cuda")
b = torch.randn(256, 256, device="cuda")
cuda_sum = float((a @ b).sum())
cpu_sum = float((a.cpu() @ b.cpu()).sum())
if abs(cuda_sum - cpu_sum) > 1e-2 * max(1.0, abs(cpu_sum)):
    sys.exit("✗ نتيجة الحساب على CUDA لا تطابق CPU — تثبيت CUDA غير سليم.")
print(f"✓ CUDA جاهز: {name} — {vram_gb:.1f} GB VRAM — حساب توتر صحيح")

import torchaudio  # noqa: F401
import torchcodec  # noqa: F401
import f5_tts  # noqa: F401
import habibi_tts  # noqa: F401
print("✓ الاستيرادات: torch / torchaudio / torchcodec / f5-tts / habibi-tts")
for pkg in ("torch", "torchaudio", "torchcodec", "f5-tts", "habibi-tts"):
    print(f"  {pkg}=={md.version(pkg)}")
PY

# =============================================================================
# فحص الجاهزية الفعلي — إلزامي وفاشل: إن كانت ready=false يفشل التثبيت كلياً.
# (P1 2026-12-19: لم يعد فحص الجاهزية إنذاراً فقط — التثبيت لا يُعتبر ناجحاً
#  إلا حين يكون المحرك فعلاً جاهزاً: مكدس CUDA + GPU قابل للتنفيذ + CLI +
#  الصوت المرجعي + كاش الموديل الموجود — دون أي تنزيل تلقائي للموديل.)
# =============================================================================
echo "==> فحص جاهزية Habibi (لا ينزّل الموديل — الكاش الموجود يُستخدم كما هو)"
READY_LOG="$(mktemp)"
if ! "${PY}" "$SCRIPT_DIR/generate_voiceover.py" --check-voice habibi-eg --strict-check | tee "$READY_LOG"; then
  echo "✗ فحص الجاهزية فشل (ready=false) — التثبيت مرفوض. أصلح العناصر أعلاه ثم أعد التشغيل:"
  echo "    bash remotion-studio/install-habibi.sh"
  rm -f "$READY_LOG"
  exit 1
fi
# تحقق مزدوج: JSON نفسه يجب أن يحمل ready=true (حماية من أي خروج 0 خاطئ).
"${PY}" - "$READY_LOG" <<'PY' || { rm -f "$READY_LOG"; exit 1; }
import json, sys
try:
    report = json.loads(open(sys.argv[1], encoding="utf-8").read())
except Exception as e:
    sys.exit(f"✗ تعذّر قراءة تقرير الجاهزية ({e}) — التثبيت مرفوض.")
if not report.get("ready"):
    failed = [c for c in report.get("checks", []) if not c.get("ok")]
    sys.exit("✗ readiness=false — التثبيت مرفوض. البنود الفاشلة: "
             + "; ".join(f"{c['name']}: {c['detail']}" for c in failed))
print("✓ فحص الجاهزية: ready=true — جميع البنود سليمة")
PY
rm -f "$READY_LOG"

echo "✓ اكتمل تثبيت بيئة GPU وتحقق CUDA بنجاح."
echo "==> المفسّر الذي تستخدمه واجهة Remotion تلقائياً: $PY"
echo "==> لتحقق GPU شامل (توليد حقيقي + مراقبة عملية الحساب على nvidia-smi): bash remotion-studio/verify-habibi-gpu.sh"
