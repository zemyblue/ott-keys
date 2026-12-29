#!/bin/sh
# 포커스 도우미를 빌드해서 크롬에 등록한다. 권한이 필요 없고 리모컨 도우미는 건드리지 않는다. 지우기: install-focus.sh --remove
set -e
cd "$(dirname "$0")"
NAME=com.zemyblue.ott_focus
EXTENSION_ID=palehfinelkliabiggchikliaeloolna
BIN="$HOME/Library/Application Support/OTT Keys/ott-focus"
HOSTS="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"

if [ "$1" = "--remove" ]; then
  rm -f "$HOSTS/$NAME.json" "$BIN"
  echo "지웠습니다."
  exit 0
fi

mkdir -p "$(dirname "$BIN")" "$HOSTS"
swiftc -O focus.swift -o "$BIN.new"
mv "$BIN.new" "$BIN"
cat > "$HOSTS/$NAME.json" <<JSON
{
  "name": "$NAME",
  "description": "OTT Keys 포커스 도우미",
  "path": "$BIN",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$EXTENSION_ID/"]
}
JSON
echo "포커스 도우미를 설치했습니다."
