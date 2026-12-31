# ott-keys

크롬 확장(MV3, 빌드 없음)과 리모컨 도우미(Swift, `host/`). 전역 단축키나 리모컨 버튼 → `background.js`가 탭을 고름 → `page.js`의 함수를 그 탭 안에서 실행.

- 사이트마다 다른 것(주소, 버튼 선택자, 실행 위치)은 `extension/src/sites.js`에만 둔다. 이름은 `constants.js`의 상수를 쓴다.
- `page.js`의 `runInPage`는 글자로 바뀌어 페이지로 간다. 바깥 변수나 import를 쓰면 안 된다. 필요한 값은 인자로 넘긴다.
- 넷플릭스 이동은 플레이어 API로만 한다. `video.currentTime`을 바꾸면 오류 화면이 난다는 보고가 있다.
- 디즈니+, 티빙, 웨이브, 쿠팡플레이는 `ISOLATED`에서 실행한다(닫힌 shadow root를 보는 `chrome.dom`이 거기에만 있다). 넷플릭스와 유튜브는 `MAIN`.
- 크롬이 자동으로 넣어 주는 전역 단축키는 4개까지, 맥에서는 `⇧⌘숫자`뿐이다(2026-12-29 Chromium 161에서 시험: Control+Shift, Option+Shift는 비어 있게 됨).
- 하트는 `chrome.windows.update({focused: true})`로 영상 화면(스페이스)으로 간다. 다른 모니터에서 일하던 중이면 `host/focus.swift`가 직전 앱으로 포커스를 돌려준다(앱 이름을 정해 두지 않는다). 스페이스가 다 넘어갈 때(약 0.5초 뒤) 크롬이 한 번 더 앞으로 나오므로 1.2초 동안 지켜본다. 뒤에 있는 프로그램의 `activate()`는 무시되어 앱 열기를 쓴다. 리모컨 도우미와 나눈 이유는 다시 빌드해도 입력 모니터링 권한이 풀리지 않게 하려는 것이다. 전체 화면 켜기는 넣지 않는다: 창의 `fullscreen`은 포커스를 빼앗고, 페이지의 `requestFullscreen`은 뒤에 있을 때 거절된다(2026-12-29 측정).
- `tests/e2e.test.js`의 유튜브 말고는 흉내 페이지다. 통과해도 실제 사이트에서 된다고 말하지 않는다. 실제 확인은 README의 표에 적는다.
- 설계 문서는 `docs/design.html`과 `docs/design.md`(GitHub에서 보는 판)가 같은 내용이다. 하나를 고치면 다른 것도 고친다.
- 변경 뒤 `pnpm verify`. 커밋과 푸시는 사용자가 직접 말했을 때만.
- 키패드는 소프트웨어가 네 사이트에서 확인된 뒤에 시작한다.

## Beauty-R1 리모컨 (2026-12-29 측정)

블루투스 리모컨. 키보드 키가 아니라 마우스 움직임과 클릭을 흉내 낸 신호를 보낸다. 원본: `docs/beauty-r1-signals.txt`(▲ ▼ ◀ ▶ OK 하트 순서로 한 번씩), 도구: `tools/hid-listen.swift`.
먼저 큰 이동으로 커서를 구석에 보내고, 자리를 잡고, 왼쪽 버튼을 누른 채 끈 뒤 뗀다. 버튼마다 누른 뒤의 이동이 다르다.

| 버튼 | 누른 채 이동 | 그 밖에 |
|---|---|---|
| ▲ | Y +61 두 번 | |
| ▼ | Y -60 두 번 | |
| ◀ | X +32 두 번 | |
| ▶ | X -48 두 번 | |
| OK | 없음 | 자리 잡기 X +60, Y -120 |
| 하트 | 없음 | 자리 잡기 X +61, Y -50, 뗀 뒤 음량 키우기(0x0C/0xE9) |

- 독점(seize)해서 열 수 있다. 번호는 0x05AC/0x022C이지만 애플 기기 번호를 흉내 낸 것이라 이름도 함께 확인한다.
- 크롬이 꺼져 있으면 도우미도 꺼져서 리모컨이 다시 마우스처럼 동작한다.
- 마지막으로 쓴 뒤 10분쯤 지나면 리모컨이 연결을 끊는다(2027-01-01 맥 블루투스 기록: 10분 2초, 10분 3초). 깨우는 데 쓴 첫 버튼은 오지 않는 것으로 보인다. 잠들지 않게 하는 것은 넣지 않는다(사용자 결정). 대신 연결되면 `page.js`의 `glow`가 영상 테두리를 밝힌다.
- 버튼마다 한 번씩만 쟀다. 길게 누르기와 연타는 재지 않았다.

## 리모컨 도우미

확장의 `remote.js`가 `connectNative`로 `host/`의 프로그램을 켠다. 크롬이 켜진 동안만 돈다. 도우미는 버튼 이름만 보내고, 버튼을 어떤 동작으로 쓸지는 `constants.js`의 `REMOTE_ACTIONS`가 정한다.

### 리모컨 더하기

1. 맥에 연결하고 `tools/hid-listen.swift`로 이름과 번호를 본 뒤, 버튼을 정해진 순서로 하나씩 눌러 신호를 잰다. 기록은 `docs/<이름>-signals.txt`에 둔다.
2. 버튼마다 키 하나를 보내는 기종이면 `host/Models.swift`의 `RemoteModel.all`에 `KeyDecoder`로 한 줄 더한다. 마우스를 흉내 내는 기종이면 `BeautyR1Decoder`처럼 해석기를 따로 쓴다.
3. 여섯 개 이름(up, down, left, right, ok, heart) 말고 버튼이 더 있으면 `Decoder.swift`의 `Button`과 `constants.js`의 `RemoteButton`에 함께 더한다.
4. `host/test.swift`에 잰 기록을 넣어 시험하고, `host/install.sh`로 다시 설치한다.

같은 기종 여러 개는 함께 연결해도 된다(실물 두 개로는 확인하지 않음). 메시지의 `remote`가 기기마다 다른 이름이다.

## 확장 배포

쓰는 크롬이 이 저장소의 `extension/`을 바로 불러와 쓴다. `manifest.json`의 `version`이 바뀌면 1분 안에 저절로 적용된다(`update.js`). 그래서 `pnpm verify`가 통과한 뒤 **마지막에** 버전을 올린다. `package.json`의 버전도 같이 올린다.

## 릴리스

1. `pnpm verify`가 통과하고 남은 변경이 없는 `main`에서 `release/build.sh`를 실행하면 `dist/OTT-Keys-<버전>.zip`이 나온다(애플 실리콘과 인텔 겸용).
2. `gh release create v<버전> dist/OTT-Keys-<버전>.zip`으로 올리고, 설명에 SHA-256을 적는다. 사용자가 말했을 때만.

- 서명 인증서가 없어 임시 서명이다. 받은 파일의 격리 표시는 `release/install.sh`가 설치한 파일에서만 지운다.
- `host/`의 Swift 코드를 바꿨을 때만 `release/build.sh`의 `APP_VERSION`을 올린다. 맥 앱 파일이 조금이라도 달라지면 쓰는 사람의 입력 모니터링 권한이 풀린다. Swift 컴파일러가 바뀌어도 달라질 수 있다.
- `release/install.sh`는 `release/test.sh`(`pnpm test:release`)로 시험한다. 임시 `HOME`과 가짜 `tccutil`을 쓴다. 그대로 실행하면 쓰는 맥 앱이 바뀌고 입력 모니터링 권한이 풀린다.
