/** 단축키 이름(manifest.json의 commands와 같아야 한다. 시험이 비교한다). */
export const Action = Object.freeze({
  SEEK_BACK: 'seek-back',
  SEEK_FORWARD: 'seek-forward',
  NEXT_EPISODE: 'next-episode',
  SKIP_INTRO: 'skip-intro',
  PLAY_PAUSE: 'play-pause',
  VOLUME_DOWN: 'volume-down',
  VOLUME_UP: 'volume-up',
  MUTE: 'mute',
  SHOW_VIDEO: 'show-video',
});

/** 단축키가 아니라 확장이 스스로 하는 일. */
export const Signal = Object.freeze({ REMOTE_READY: 'remote-ready' });

export const Site = Object.freeze({
  NETFLIX: 'netflix',
  YOUTUBE: 'youtube',
  TVING: 'tving',
  DISNEY: 'disney',
  WAVVE: 'wavve',
  COUPANG: 'coupang',
});

export const Result = Object.freeze({
  OK: 'ok',
  NO_TAB: 'no-tab',
  NO_PLAYER: 'no-player',
  NO_BUTTON: 'no-button',
  UNSUPPORTED: 'unsupported',
  ASLEEP: 'asleep',
  NEEDS_CLICK: 'needs-click',
  IGNORED: 'ignored',
  FAILED: 'failed',
});

/** chrome.scripting의 실행 위치. MAIN은 사이트의 플레이어 API, ISOLATED는 닫힌 shadow root를 볼 수 있다. */
export const World = Object.freeze({ MAIN: 'MAIN', ISOLATED: 'ISOLATED' });

export const SEEK_SECONDS = 10;
export const VOLUME_STEP = 0.1;
/** 조작 막대가 숨어 있으면 버튼이 아직 없다. 나타날 때까지 기다리는 시간. */
export const BUTTON_WAIT_MS = 2000;
/** 리모컨이 다시 연결됐을 때 영상 테두리에 도는 빛. */
export const GLOW = Object.freeze({
  MS: 3000,
  COLOR: '0 170 255', // 밝은 장면에서도 보이게 하늘색보다 진하게
  SIZE: 0.05, // 번지는 폭. 영상 높이에 대한 비율이라 큰 화면에서도 같은 느낌이다
});
/** 다음 편을 연달아 눌러 두 편이 넘어가지 않게, 성공한 뒤 이만큼은 다시 받지 않는다. */
export const NEXT_LOCK_MS = 3000;
/** 이보다 긴 글이 든 버튼은 추천 카드일 수 있어 이름으로 찾지 않는다. */
export const LABEL_MAX = 30;
/** 잠든 탭은 답이 없을 수 있다. */
export const RUN_TIMEOUT_MS = 5000;

const ACTION_LABEL = Object.freeze({
  [Action.SEEK_BACK]: '10초 뒤로',
  [Action.SEEK_FORWARD]: '10초 앞으로',
  [Action.NEXT_EPISODE]: '다음 편',
  [Action.SKIP_INTRO]: '오프닝 건너뛰기',
  [Action.PLAY_PAUSE]: '재생 / 멈춤',
  [Action.VOLUME_DOWN]: '소리 줄이기',
  [Action.VOLUME_UP]: '소리 키우기',
  [Action.MUTE]: '음소거',
  [Action.SHOW_VIDEO]: '영상 화면으로 가기',
});

const RESULT_LABEL = Object.freeze({
  [Result.OK]: '됨',
  [Result.NO_TAB]: '재생 중인 영상 탭이 없음',
  [Result.NO_PLAYER]: '플레이어를 찾지 못함',
  [Result.NO_BUTTON]: '지금 화면에 그 버튼이 없음',
  [Result.UNSUPPORTED]: '이 사이트에는 없는 기능',
  [Result.ASLEEP]: '영상 탭이 잠들어 있음. 탭을 한 번 열어 주세요',
  [Result.NEEDS_CLICK]: '크롬이 재생을 막음. 영상 탭을 한 번 클릭해 주세요',
  [Result.IGNORED]: '방금 눌러서 무시함',
  [Result.FAILED]: '실행 중 오류',
});

export const actionLabel = (action) => ACTION_LABEL[action] ?? action;
export const resultLabel = (result) => RESULT_LABEL[result] ?? result;

/** 리모컨 도우미(host/)와 주고받는 이름. Swift의 Button, State와 같아야 한다(시험이 비교한다). */
export const HOST_NAME = 'com.zemyblue.ott_keys';
export const MessageType = Object.freeze({ BUTTON: 'button', STATE: 'state' });
export const RemoteButton = Object.freeze({
  UP: 'up',
  DOWN: 'down',
  LEFT: 'left',
  RIGHT: 'right',
  OK: 'ok',
  HEART: 'heart',
});

/** 리모컨 버튼 배치. 바꾸려면 여기만 고친다. */
export const REMOTE_ACTIONS = Object.freeze({
  [RemoteButton.UP]: Action.NEXT_EPISODE,
  [RemoteButton.DOWN]: Action.SKIP_INTRO,
  [RemoteButton.LEFT]: Action.SEEK_BACK,
  [RemoteButton.RIGHT]: Action.SEEK_FORWARD,
  [RemoteButton.OK]: Action.PLAY_PAUSE,
  [RemoteButton.HEART]: Action.SHOW_VIDEO,
});

export const RemoteState = Object.freeze({
  CONNECTED: 'connected',
  DISCONNECTED: 'disconnected',
  WAITING: 'waiting',
  NO_PERMISSION: 'no-permission',
  OPEN_FAILED: 'open-failed',
});
/** 도우미가 보내는 것이 아니라 확장이 아는 상태. */
export const HOST_OFF_LABEL = '리모컨 도우미가 꺼져 있음. 1분 안에 다시 연결합니다. 설치 전이면 host/install.sh를 실행하세요';

const REMOTE_STATE_LABEL = Object.freeze({
  [RemoteState.CONNECTED]: '리모컨 연결됨',
  [RemoteState.DISCONNECTED]: '리모컨 꺼짐',
  [RemoteState.WAITING]: '리모컨을 기다리는 중',
  [RemoteState.NO_PERMISSION]: '시스템 설정 > 개인정보 보호 및 보안 > 입력 모니터링에서 OTT Remote를 허용해 주세요',
  [RemoteState.OPEN_FAILED]: '다른 프로그램이 리모컨을 쓰고 있음',
});
export const remoteStateLabel = (state) => REMOTE_STATE_LABEL[state] ?? state;

/** 포커스 도우미(host/focus.swift)와 주고받는 이름. Swift의 Ask, Reply와 같아야 한다(시험이 비교한다). */
export const FOCUS_HOST_NAME = 'com.zemyblue.ott_focus';
export const FocusAsk = Object.freeze({ REMEMBER: 'remember', SHOWN: 'shown' });
export const FocusReply = Object.freeze({
  REMEMBERED: 'remembered',
  RESTORED: 'restored',
  STAY: 'stay',
  RESTORE_WINDOW: 'restore-window',
});
