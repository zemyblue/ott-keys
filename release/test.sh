#!/bin/sh
# 묶음을 만들어 임시 HOME에 설치해 본다. tccutil은 가짜라서 쓰는 맥 앱과 권한은 건드리지 않는다.
set -e
cd "$(dirname "$0")/.."
T=$(mktemp -d)
trap 'chmod -R u+w "$T"; rm -rf "$T"' EXIT
mkdir "$T/repo" "$T/bin"
cat > "$T/bin/tccutil" <<'FAKE'
#!/bin/sh
[ -z "$TCC_FAIL" ] || exit 1
echo reset >> "$HOME/tcc.log"
FAKE
chmod +x "$T/bin/tccutil"
git ls-files -z --cached --others --exclude-standard | xargs -0 tar cf - | tar xf - -C "$T/repo"
git -C "$T/repo" init -q
git -C "$T/repo" add -A
echo private > "$T/repo/extension/.DS_Store" # git에서 뺀 파일은 묶음에 들어가면 안 된다

build() { # 확장 버전
  sed -i '' "s/^  \"version\": .*/  \"version\": \"$1\",/" "$T/repo/extension/manifest.json"
  "$T/repo/release/build.sh" >/dev/null 2>"$T/build.log" || { cat "$T/build.log"; exit 1; }
  ditto -x -k "$T/repo/dist/OTT-Keys-$1.zip" "$T"
  xattr -wr com.apple.quarantine '0083;00000000;Test;' "$T/OTT-Keys-$1"
}
build 9.0.1
build 9.0.2 # 확장 버전만 다르다
sed -i '' 's/^let retrySeconds = .*/let retrySeconds = 0.6/' "$T/repo/host/main.swift"
build 9.0.3 # 맥 앱도 다르다
BINARY="OTT Remote.app/Contents/MacOS/ott-remote"

use() { HOME="$T/$1"; export HOME; mkdir -p "$HOME/Library"; BASE="$HOME/Library/Application Support/OTT Keys"; }
install() { PATH="$T/bin:$PATH" sh "$T/OTT-Keys-$1/install.sh" $2 >"$T/out" 2>&1; }
resets() { [ -f "$HOME/tcc.log" ] && wc -l < "$HOME/tcc.log" | tr -d ' ' || echo 0; }
is() { [ "$2" = "$3" ] || { echo "실패: $1 (나온 값 $2, 맞는 값 $3)"; cat "$T/out"; exit 1; }; }
version() { sed -n 's/^  "version": "\(.*\)",$/\1/p' "$BASE/extension/manifest.json"; }
clean() { is "$1: 남은 임시 폴더" "$(find "$BASE" -maxdepth 1 -name '.new.*' | wc -l | tr -d ' ')" 0; }

is "묶음에 없어야 할 파일" "$(find "$T/OTT-Keys-9.0.1" -name .DS_Store | wc -l | tr -d ' ')" 0
use update
install 9.0.1
is "처음 설치: 권한 초기화" "$(resets)" 0
is "처음 설치: 받은 파일 표시" "$(xattr -r "$BASE" | grep -c quarantine || true)" 0
"$BASE/$BINARY" --list >/dev/null
install 9.0.2
is "확장만 바뀜: 버전" "$(version)" 9.0.2
is "확장만 바뀜: 권한 초기화" "$(resets)" 0
install 9.0.3
is "맥 앱이 바뀜: 권한 초기화" "$(resets)" 1
clean "맥 앱이 바뀜"

use broken
install 9.0.1
cp -R "$T/OTT-Keys-9.0.3" "$T/OTT-Keys-bad"
rm "$T/OTT-Keys-bad/$BINARY"
if install bad; then is "덜 풀린 묶음" 성공 실패; fi
cp "$T/OTT-Keys-9.0.1/ott-focus" "$T/OTT-Keys-bad/$BINARY"
if install bad; then is "바뀐 프로그램" 성공 실패; fi
is "망가진 묶음: 쓰던 버전" "$(version)" 9.0.1
"$BASE/$BINARY" --list >/dev/null
is "망가진 묶음: 권한 초기화" "$(resets)" 0

use halfway
install 9.0.1
HOSTS="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
chmod 500 "$HOSTS" # 다 바꾼 뒤 마지막 등록에서 실패하게 한다
if install 9.0.3; then is "중간에 실패" 성공 실패; fi
is "중간에 실패: 쓰던 버전" "$(version)" 9.0.1
cmp "$BASE/$BINARY" "$T/OTT-Keys-9.0.1/$BINARY"
clean "중간에 실패"
chmod 700 "$HOSTS"
install 9.0.3
is "다시 설치: 권한 초기화" "$(resets)" 1

use killed
install 9.0.1
mkdir -p "$BASE/.new.dead/old" # 강제로 꺼져 앱이 옮겨진 채 남은 상태
mv "$BASE/OTT Remote.app" "$BASE/.new.dead/old/"
: > "$BASE/.reset-permission"
install 9.0.3
is "강제로 꺼진 뒤: 권한 초기화" "$(resets)" 1
clean "강제로 꺼진 뒤"

use denied
install 9.0.1
export TCC_FAIL=1
install 9.0.3
unset TCC_FAIL
is "초기화 실패를 알림" "$(grep -c '지우지 못했습니다' "$T/out")" 1
install 9.0.3
is "초기화를 다시 함" "$(resets)" 1

use source
install 9.0.1
rm -rf "$BASE/extension"
install 9.0.3
is "소스에서 옮겨 온 사람 안내" "$(grep -c '소스에서 설치해' "$T/out")" 1

install 9.0.3 --remove
is "지우기" "$(find "$HOME/Library" -type f | wc -l | tr -d ' ')" 0
echo "ok 릴리스 설치"
