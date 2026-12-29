import { FOCUS_HOST_NAME, FocusAsk, FocusReply } from './constants.js';

const REPLY_MS = 700;
const RESTORE_MS = 3500;
const SETTLE_MS = 1200;
const POLL_MS = 50;
const RESTORE_TIMES = 2;

/** 도우미의 다음 답. 도우미가 없거나 늦으면 null. */
function nextReply(port, limit) {
  return new Promise((done) => {
    const finish = (reply) => {
      clearTimeout(timer);
      port.onMessage.removeListener(onMessage);
      port.onDisconnect.removeListener(onDisconnect);
      done(reply);
    };
    const onMessage = (message) => finish(message.type);
    const onDisconnect = () => {
      console.info('포커스 도우미 끊김:', chrome.runtime.lastError?.message ?? '');
      finish(null);
    };
    const timer = setTimeout(finish, limit, null);
    port.onMessage.addListener(onMessage);
    port.onDisconnect.addListener(onDisconnect);
  });
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * 크롬의 다른 창으로 포커스를 돌려준다. 스페이스가 다 넘어가면 영상 창이 포커스를 한 번 더 가져가므로(2026-12-30 측정) 그때 다시 돌려준다.
 * 영상 창이 가져갔을 때만, 두 번까지만 한다. 사용자가 다른 앱으로 가거나 영상을 누른 것을 되돌리지 않기 위해서다.
 */
async function restoreWindow(windowId, videoWindowId) {
  const until = Date.now() + SETTLE_MS;
  for (let left = RESTORE_TIMES; left > 0 && Date.now() < until; await sleep(POLL_MS)) {
    if (!(await chrome.windows.get(videoWindowId)).focused) continue;
    await chrome.windows.update(windowId, { focused: true });
    left -= 1;
  }
}

const center = ({ left, top, width, height }) => ({ x: left + width / 2, y: top + height / 2 });

/**
 * show()로 영상 창을 앞으로 가져온 뒤, 영상과 다른 모니터에서 일하던 중이었으면 포커스를 돌려준다.
 * 어느 앱이었는지와 모니터 비교는 도우미(host/focus.swift)가 한다. 도우미가 없으면 영상으로 넘어가기만 한다.
 */
export async function keepWorkFocus(videoWindowId, show) {
  const last = await chrome.windows.getLastFocused();
  const previous = last.focused && last.id !== videoWindowId ? last : null; // 크롬에서 일하던 중
  const port = chrome.runtime.connectNative(FOCUS_HOST_NAME);
  try {
    const remembered = nextReply(port, REPLY_MS);
    port.postMessage({ type: FocusAsk.REMEMBER });
    const ready = (await remembered) === FocusReply.REMEMBERED;
    const video = await show();
    if (!ready) return;
    const restored = nextReply(port, RESTORE_MS);
    port.postMessage({ type: FocusAsk.SHOWN, video: center(video), previous: previous ? center(previous) : null });
    if ((await restored) === FocusReply.RESTORE_WINDOW) {
      await restoreWindow(previous.id, videoWindowId);
    }
  } finally {
    port.disconnect();
  }
}
