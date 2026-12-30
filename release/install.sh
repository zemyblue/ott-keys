#!/bin/sh
# 내려받은 묶음을 설치한다. 터미널에서: sh install.sh   지우기: sh install.sh --remove
# 새 파일을 옆에 복사해 검사한 뒤 마지막에 바꾼다. 중간에 실패하면 쓰던 것으로 되돌린다.
set -e
cd "$(dirname "$0")"
REMOTE_NAME=com.zemyblue.ott_keys
FOCUS_NAME=com.zemyblue.ott_focus
EXTENSION_ID=palehfinelkliabiggchikliaeloolna # extension/manifest.json의 key에서 나온다
APP="OTT Remote.app"
FOCUS=ott-focus
EXTENSION=extension
BINARY="$APP/Contents/MacOS/ott-remote"
BASE="$HOME/Library/Application Support/OTT Keys"
HOSTS="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
# 옛 입력 모니터링 권한을 지워야 한다는 표시. 지우는 데 성공할 때까지 남겨 두어 다음 설치에서 다시 한다.
RESET="$BASE/.reset-permission"

die() { echo "$1" >&2; exit 1; }

reset_permission() {
  if tccutil reset ListenEvent "$REMOTE_NAME" >/dev/null 2>&1; then rm -f "$RESET"; return 0; fi
  return 1
}

if [ "$1" = "--remove" ]; then
  rm -f "$HOSTS/$REMOTE_NAME.json" "$HOSTS/$FOCUS_NAME.json" "$BASE/$FOCUS" "$RESET"
  rm -rf "$BASE/$APP" "$BASE/$EXTENSION" "$BASE"/.new.*
  reset_permission || true
  echo "지웠습니다. 크롬의 chrome://extensions에서 OTT Keys도 삭제하세요."
  exit 0
fi

check() { # 폴더 하나에 든 세 가지가 온전한지 본다
  for file in "$BINARY" "$FOCUS"; do [ -f "$1/$file" ] && [ -x "$1/$file" ] || return 1; done
  for file in manifest.json src/background.js; do [ -f "$1/$EXTENSION/$file" ] || return 1; done
  [ -z "$(find "$1/$APP" "$1/$FOCUS" "$1/$EXTENSION" -type l)" ] || return 1
  codesign --verify --strict "$1/$APP" 2>/dev/null && codesign --verify --strict "$1/$FOCUS" 2>/dev/null
}
BROKEN="파일이 빠졌거나 바뀌었습니다. 릴리스에서 다시 받아 압축을 풀고 실행하세요. 쓰던 것은 그대로입니다."
check . || die "$BROKEN"

mkdir -p "$BASE" "$HOSTS"
NEW=$(mktemp -d "$BASE/.new.XXXXXX")
DONE=
MARKED=
finish() {
  if [ -z "$DONE" ]; then
    for item in "$APP" "$FOCUS" "$EXTENSION"; do
      if [ -e "$NEW/old/$item" ]; then rm -rf "$BASE/$item"; mv "$NEW/old/$item" "$BASE/$item"; fi
    done
    [ -z "$MARKED" ] || rm -f "$RESET"
    echo "설치하지 못했습니다. 쓰던 것이 있으면 그대로 두었습니다." >&2
  fi
  rm -rf "$NEW"
}
trap finish EXIT
trap 'exit 1' INT TERM HUP

mkdir "$NEW/old"
for item in "$APP" "$FOCUS" "$EXTENSION"; do ditto "$item" "$NEW/$item"; done
check "$NEW" || die "$BROKEN"
# 인터넷에서 받은 파일이라는 표시가 있으면 크롬이 켤 때 macOS가 막는다. 설치할 이 세 가지에서만 지운다.
xattr -dr com.apple.quarantine "$NEW/$APP" "$NEW/$FOCUS" "$NEW/$EXTENSION" 2>/dev/null || true
if xattr -r "$NEW" | grep -q com.apple.quarantine; then die "'인터넷에서 받은 파일' 표시를 지우지 못했습니다."; fi

register() { # 이름, 설명, 프로그램 위치
  cat > "$NEW/$1.json" <<JSON
{
  "name": "$1",
  "description": "$2",
  "path": "$3",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$EXTENSION_ID/"]
}
JSON
}
register "$REMOTE_NAME" "OTT Keys 리모컨 도우미" "$BASE/$BINARY"
register "$FOCUS_NAME" "OTT Keys 포커스 도우미" "$BASE/$FOCUS"

FROM_SOURCE= # 맥 앱은 있는데 확장 폴더가 없으면 소스에서 설치해 쓰던 것이다
if [ -d "$BASE/$APP" ] && [ ! -d "$BASE/$EXTENSION" ]; then FROM_SOURCE=1; fi
# 맥 앱이 바뀌면 macOS가 다른 프로그램으로 본다. 그때만 옛 권한을 지워 다시 묻게 한다.
if [ -d "$BASE/$APP" ] && [ ! -e "$RESET" ] && ! cmp -s "$NEW/$BINARY" "$BASE/$BINARY"; then
  MARKED=1
  : > "$RESET"
fi

for item in "$APP" "$FOCUS" "$EXTENSION"; do
  if [ -e "$BASE/$item" ]; then mv "$BASE/$item" "$NEW/old/$item"; fi
  mv "$NEW/$item" "$BASE/$item"
done
mv -f "$NEW/$REMOTE_NAME.json" "$NEW/$FOCUS_NAME.json" "$HOSTS/"
DONE=1
rm -rf "$BASE"/.new.* # 전에 강제로 꺼져 남은 것도 함께 치운다

echo "설치했습니다."
if [ -e "$RESET" ]; then
  if reset_permission; then
    echo "맥 앱이 바뀌어 입력 모니터링 권한을 한 번 더 허용해야 합니다."
  else
    echo "옛 입력 모니터링 권한을 지우지 못했습니다. 시스템 설정 > 개인정보 보호 및 보안 > 입력 모니터링에서"
    echo "OTT Remote를 - 버튼으로 지우거나, install.sh를 다시 실행하세요."
  fi
fi
echo
if [ -n "$FROM_SOURCE" ]; then
  echo "소스에서 설치해 쓰던 것을 바꿨습니다. 크롬은 아직 옛 폴더의 확장을 쓰므로, chrome://extensions에서"
  echo "OTT Keys를 삭제한 뒤 Finder에 보이는 extension 폴더를 끌어다 놓으세요. 직접 정한 단축키는 다시 정해야 합니다."
else
  echo "처음 설치했으면 크롬에 확장을 넣어 주세요."
  echo "  1. 크롬 주소창에 chrome://extensions 를 열고 오른쪽 위 '개발자 모드'를 켭니다."
  echo "  2. Finder에 보이는 extension 폴더를 그 화면으로 끌어다 놓습니다."
  echo "  3. 리모컨을 쓰면 입력 모니터링 권한을 물을 때 OTT Remote를 허용합니다."
  echo "릴리스로 설치해 쓰던 중이면 1분쯤 안에 저절로 새 버전이 됩니다."
fi
if [ -t 1 ]; then open -R "$BASE/$EXTENSION"; fi
