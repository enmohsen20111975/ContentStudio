#!/usr/bin/env bash
# =============================================================================
# stop_studio.sh — إيقاف نظيف لخلفية ContentStudio (:4001) والواجهة (:4000)
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR="$ROOT/outputs"

stop_pid_file() {
  local f="$1"
  local label="$2"
  if [ -f "$f" ]; then
    local pid
    pid="$(cat "$f" 2>/dev/null || true)"
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
      echo "🛑 تم إيقاف $label (PID $pid)"
    fi
    rm -f "$f"
  fi
}

stop_pid_file "$LOG_DIR/.studio.pids.ui" "الواجهة (:4000)"
stop_pid_file "$LOG_DIR/.studio.pids.backend" "الخلفية (:4001)"
echo "✅ ContentStudio متوقف بالكامل."
