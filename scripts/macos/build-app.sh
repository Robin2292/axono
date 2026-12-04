#!/bin/zsh
# 生成可以双击启动的 Axono.app（只在 macOS 上用；不签名，只给本机用）。
# 用法：pnpm macos:app [安装到的文件夹，默认 /Applications]
set -euo pipefail

HERE="${0:A:h}"
ROOT="${HERE:h:h}"
DEST="${1:-/Applications}"
WORK="$(mktemp -d)"
APP="$WORK/Axono.app"

echo "→ 渲染图标"
(cd "$ROOT" && pnpm exec tsx scripts/macos/render-icon.ts "$WORK/Axono.iconset")
iconutil -c icns "$WORK/Axono.iconset" -o "$WORK/Axono.icns"

echo "→ 编译应用"
osacompile -s -o "$APP" "$HERE/Axono.applescript"
cp "$HERE/launch.sh" "$APP/Contents/Resources/launch.sh"
chmod +x "$APP/Contents/Resources/launch.sh"
# 有 on open 处理器时 osacompile 生成的是"小滴"（droplet），图标取 droplet.icns 和 Assets.car；
# 换成我们自己的图标文件，并删掉 Assets.car 和 CFBundleIconName，否则系统仍显示默认图标
rm -f "$APP/Contents/Resources/"{applet,droplet}.icns "$APP/Contents/Resources/Assets.car"
cp "$WORK/Axono.icns" "$APP/Contents/Resources/Axono.icns"

PLIST="$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleIconFile Axono" "$PLIST"
/usr/libexec/PlistBuddy -c "Delete :CFBundleIconName" "$PLIST" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Set :CFBundleName Axono" "$PLIST"
/usr/libexec/PlistBuddy -c "Add :CFBundleDisplayName string Axono" "$PLIST" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Add :CFBundleIdentifier string io.github.robin2292.axono" "$PLIST" 2>/dev/null \
  || /usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier io.github.robin2292.axono" "$PLIST"
VERSION=$(node -p "require('$ROOT/package.json').version")
/usr/libexec/PlistBuddy -c "Add :CFBundleShortVersionString string $VERSION" "$PLIST" 2>/dev/null \
  || /usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString $VERSION" "$PLIST"
# 允许把文件夹拖到图标上打开
/usr/libexec/PlistBuddy -c "Delete :CFBundleDocumentTypes" "$PLIST" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Add :CFBundleDocumentTypes array" \
  -c "Add :CFBundleDocumentTypes:0 dict" \
  -c "Add :CFBundleDocumentTypes:0:CFBundleTypeRole string Viewer" \
  -c "Add :CFBundleDocumentTypes:0:LSItemContentTypes array" \
  -c "Add :CFBundleDocumentTypes:0:LSItemContentTypes:0 string public.folder" "$PLIST"

# 本机临时签名（ad-hoc），避免改过资源后系统认为应用损坏
codesign --force --deep --sign - "$APP" >/dev/null 2>&1 || true

echo "→ 安装到 $DEST"
if [ -d "$DEST/Axono.app" ]; then
  osascript -e 'tell application id "io.github.robin2292.axono" to quit' >/dev/null 2>&1 || true
  rm -rf "$DEST/Axono.app"
fi
ditto "$APP" "$DEST/Axono.app"
touch "$DEST/Axono.app"
rm -rf "$WORK"
echo "完成：$DEST/Axono.app"
