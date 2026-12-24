#!/usr/bin/env bash
# =============================================================================
# start_studio.sh — تشغيل استوديو ContentStudio بالكامل على لابتوب المالك.
# =============================================================
# يبدأ معاً:
#   1) الخلفية المحلية FastAPI على 127.0.0.1:4001 (عقل + صوت + ريندر + عصا VRAM)
#   2) واجهة الاستوديو Next.js على http://localhost:4000 (بروكسي /api/backend/*)
# الحيوية: سجلات التشغيل في outputs/backend.log و outputs/ui.log
# الإيقاف: bash scripts/stop_studio.sh  (أو kill $(cat outputs/.studio.pids))
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

LOG_DIR="$ROOT/outputs"
mkdir -p "$LOG_DIR"
PIDS_FILE="$LOG_DIR/.studio.pids"

# ── 0) بيئة Python للخلفية (تفضيل .venv-gpu المحلي الجاهز لتجنب أي تحميل أو خطأ PEP 668) ──
PY_BIN="python3"
if [ -x "$ROOT/.venv-gpu/bin/python" ]; then
  PY_BIN="$ROOT/.venv-gpu/bin/python"
fi

if ! "$PY_BIN" -c "import fastapi, uvicorn, multipart" >/dev/null 2>&1; then
  echo "⏳ تثبيت متطلبات الخلفية (backend/requirements.txt)…"
  "$PY_BIN" -m pip install --quiet -r backend/requirements.txt
fi

# ── 1) الخلفية على :4001 ──
if curl -s --max-time 2 http://127.0.0.1:4001/api/health >/dev/null 2>&1; then
  echo "✅ الخلفية تعمل بالفعل على :4001"
else
  echo "🚀 تشغيل الخلفية (FastAPI :4001 عبر $PY_BIN)…"
  STUDIO_BACKEND_PORT=4001 nohup "$PY_BIN" backend/server.py \
    > "$LOG_DIR/backend.log" 2>&1 &
  echo $! > "$PIDS_FILE.backend"
  for _ in $(seq 1 30); do
    if curl -s --max-time 2 http://127.0.0.1:4001/api/health >/dev/null 2>&1; then break; fi
    sleep 1
  done
  curl -s --max-time 2 http://127.0.0.1:4001/api/health >/dev/null 2>&1 \
    && echo "✅ الخلفية جاهزة على http://127.0.0.1:4001/api/health" \
    || { echo "❌ الخلفية لم ترتفع — راجع outputs/backend.log"; exit 1; }
fi

# ── 2) تبعيات الـ Monorepo الموحّدة في الجذر + الواجهة على :4000 ──
if [ ! -d "$ROOT/node_modules" ]; then
  if command -v bun >/dev/null 2>&1; then
    echo "⏳ تثبيت حزم المشروع الموحّدة في الجذر (مرة واحدة — bun install)…"
    bun install
  else
    echo "⏳ تثبيت حزم المشروع الموحّدة في الجذر (مرة واحدة — npm install)…"
    npm install --no-audit --no-fund
  fi
fi

cd "$ROOT/studio-ui"

if curl -s --max-time 2 http://127.0.0.1:4000 >/dev/null 2>&1; then
  echo "✅ الواجهة تعمل بالفعل على :4000"
else
  echo "🚀 تشغيل واجهة الاستوديو (Next.js :4000)…"
  nohup ./node_modules/.bin/next dev -p 4000 > "$LOG_DIR/ui.log" 2>&1 &
  echo $! > "$PIDS_FILE.ui"
  for _ in $(seq 1 45); do
    if curl -s --max-time 2 http://127.0.0.1:4000 >/dev/null 2>&1; then break; fi
    sleep 1
  done
  curl -s --max-time 2 http://127.0.0.1:4000 >/dev/null 2>&1 \
    && echo "✅ الواجهة جاهزة" \
    || { echo "❌ الواجهة لم ترتفع — راجع outputs/ui.log"; exit 1; }
fi

cd "$ROOT"
echo ""
echo "═══════════════════════════════════════════════════════"
echo "  🎬 ContentStudio جاهز:  http://localhost:4000"
echo "     الخلفية:             http://127.0.0.1:4001/api/health"
echo "     السجلات:             outputs/backend.log · outputs/ui.log"
echo "═══════════════════════════════════════════════════════"
