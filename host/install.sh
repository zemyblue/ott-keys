#!/bin/sh
# 도우미를 빌드해서 크롬에 등록한다. 지우기: install.sh --remove
set -e
cd "$(dirname "$0")"
NAME=com.zemyblue.ott_keys
EXTENSION_ID=palehfinelkliabiggchikliaeloolna # extension/manifest.json의 key에서 나온다
APP="$HOME/Library/Application Support/OTT Keys/OTT Remote.app"
HOSTS="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"

if [ "$1" = "--remove" ]; then
  rm -f "$HOSTS/$NAME.json"
  rm -rf "$APP"
  echo "지웠습니다."
  exit 0
fi

[ -d "$APP" ] && AGAIN=1
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$HOSTS"
cp AppIcon.icns "$APP/Contents/Resources/"
swiftc -O Decoder.swift Models.swift main.swift -o "$APP/Contents/MacOS/ott-remote"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>$NAME</string>
<key>CFBundleName</key><string>OTT Remote</string>
<key>CFBundleExecutable</key><string>ott-remote</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSUIElement</key><true/>
</dict></plist>
PLIST
codesign --force --options runtime --sign - --identifier "$NAME" "$APP"
cat > "$HOSTS/$NAME.json" <<JSON
{
  "name": "$NAME",
  "description": "OTT Keys 리모컨 도우미",
  "path": "$APP/Contents/MacOS/ott-remote",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$EXTENSION_ID/"]
}
JSON
if [ -n "$AGAIN" ]; then
  # 인증서 없이 서명해서, 다시 빌드하면 macOS가 다른 프로그램으로 본다. 옛 허용을 지워야 다시 물어본다.
  tccutil reset ListenEvent "$NAME" >/dev/null 2>&1 || true
  echo "다시 설치했으니 입력 모니터링 권한을 한 번 더 허용해야 할 수 있습니다."
fi
echo "설치했습니다. 크롬의 확장 프로그램 화면에서 OTT Keys를 새로고침하면 1분 안에 연결됩니다."
