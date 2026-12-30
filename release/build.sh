#!/bin/sh
# 내려받아 바로 설치하는 묶음을 만든다: dist/OTT-Keys-<버전>.zip. 버전은 extension/manifest.json을 따른다.
set -e
cd "$(dirname "$0")/.."
MACOS=13.0
# 맥 앱의 버전. host/의 Swift 코드를 바꿨을 때만 올린다. 확장 버전을 넣으면 앱이 바뀐 것이 되어 권한이 풀린다.
APP_VERSION=1.0
VERSION=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' extension/manifest.json)
[ -n "$VERSION" ] || { echo "버전을 읽지 못했습니다." >&2; exit 1; }
NAME="OTT-Keys-$VERSION"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
OUT="$work/$NAME"
APP="$OUT/OTT Remote.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

# 애플 실리콘과 인텔을 함께 빌드해 하나로 합친다.
swiftc -O -target "arm64-apple-macos$MACOS" host/Decoder.swift host/Models.swift host/main.swift -o "$work/remote-arm64" & a=$!
swiftc -O -target "x86_64-apple-macos$MACOS" host/Decoder.swift host/Models.swift host/main.swift -o "$work/remote-x86_64" & b=$!
swiftc -O -target "arm64-apple-macos$MACOS" host/focus.swift -o "$work/focus-arm64" & c=$!
swiftc -O -target "x86_64-apple-macos$MACOS" host/focus.swift -o "$work/focus-x86_64" & d=$!
wait $a; wait $b; wait $c; wait $d
lipo -create "$work/remote-arm64" "$work/remote-x86_64" -output "$APP/Contents/MacOS/ott-remote"
lipo -create "$work/focus-arm64" "$work/focus-x86_64" -output "$OUT/ott-focus"

cp host/AppIcon.icns "$APP/Contents/Resources/"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.zemyblue.ott_keys</string>
<key>CFBundleName</key><string>OTT Remote</string>
<key>CFBundleExecutable</key><string>ott-remote</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$APP_VERSION</string>
<key>LSMinimumSystemVersion</key><string>$MACOS</string>
<key>LSUIElement</key><true/>
</dict></plist>
PLIST
# 애플 개발자 인증서가 없어 임시 서명만 한다. runtime은 다른 프로그램이 끼어들어 입력 모니터링 권한을 빌려 쓰지 못하게 한다.
codesign --force --options runtime --sign - --identifier com.zemyblue.ott_focus "$OUT/ott-focus"
codesign --force --options runtime --sign - --identifier com.zemyblue.ott_keys "$APP"

# git이 관리하는 파일만 담는다.
git ls-files -z extension | xargs -0 tar cf - | tar xf - -C "$OUT"
[ -z "$(git status --porcelain)" ] || echo "주의: 커밋하지 않은 변경이 들어 있습니다. 릴리스로 올리지 마세요." >&2
cp release/install.sh release/README.txt LICENSE "$OUT/"
mkdir -p dist
rm -f "dist/$NAME.zip"
(cd "$work" && ditto -c -k --norsrc --noextattr --keepParent "$NAME" "$NAME.zip")
mv "$work/$NAME.zip" dist/
(cd dist && shasum -a 256 "$NAME.zip")
