#!/usr/bin/env bash
# =============================================================================
# install_desktop_app.sh — تثبيت أيقونة تطبيق ContentStudio في قائمة التطبيقات وسطح المكتب
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
chmod +x "$ROOT/ContentStudio" "$ROOT/scripts/start_studio.sh" "$ROOT/scripts/stop_studio.sh"

ICON_PATH="$ROOT/remotion-engine/public/logo-square.png"
APP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
mkdir -p "$APP_DIR"

DESKTOP_CONTENT="[Desktop Entry]
Version=1.0
Type=Application
Name=ContentStudio
GenericName=Local AI Video Studio
Comment=استوديو إنتاج الفيديوهات والمحتوى متعدد البراندات محلياً (http://localhost:4000)
Exec=$ROOT/ContentStudio
Icon=$ICON_PATH
Path=$ROOT
Terminal=false
Categories=AudioVideo;Video;AudioVideoEditing;Development;
StartupNotify=true
"

printf "%s" "$DESKTOP_CONTENT" > "$APP_DIR/ContentStudio.desktop"
chmod +x "$APP_DIR/ContentStudio.desktop"
echo "✅ تم تثبيت أيقونة القائمة: $APP_DIR/ContentStudio.desktop"

if [ -d "$HOME/Desktop" ]; then
  printf "%s" "$DESKTOP_CONTENT" > "$HOME/Desktop/ContentStudio.desktop"
  chmod +x "$HOME/Desktop/ContentStudio.desktop"
  # السماح بالتشغيل المباشر على سطح مكتب GNOME/Zorin إن توفر gio
  if command -v gio >/dev/null 2>&1; then
    gio set "$HOME/Desktop/ContentStudio.desktop" metadata::trusted true 2>/dev/null || true
  fi
  echo "✅ تم تثبيت أيقونة سطح المكتب: $HOME/Desktop/ContentStudio.desktop"
fi
