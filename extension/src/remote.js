import { ensureAlarm } from './alarm.js';
import { HOST_NAME, HOST_OFF_LABEL, MessageType, REMOTE_ACTIONS, RemoteState, remoteStateLabel } from './constants.js';

const RETRY_ALARM = 'remote-retry';
const RETRY_MINUTES = 1;
let port = null;

/**
 * 리모컨 도우미를 켜고 버튼을 동작으로 바꿔 넘긴다. 연결되어 있는 동안 크롬이 도우미와 이 확장을 함께 살려 둔다.
 * 도우미가 없거나 꺼지면 1분마다 다시 해 본다. 단축키는 도우미 없이도 된다.
 * 쉬던 리모컨은 첫 버튼을 연결하는 데 써 버린다. 다시 눌러도 되는 때를 알 수 있게 연결되면 onReady를 부른다.
 */
export function startRemote(onAction, onReady) {
  const connect = () => {
    if (port) return;
    let lastState = null;
    port = chrome.runtime.connectNative(HOST_NAME);
    port.onMessage.addListener((message) => {
      if (message.type === MessageType.STATE) {
        lastState = message.state;
        console.info(remoteStateLabel(message.state), message.remote);
        chrome.action.setTitle({ title: `OTT Keys: ${remoteStateLabel(message.state)}` });
        if (message.state === RemoteState.CONNECTED) onReady();
      }
      const action = message.type === MessageType.BUTTON ? REMOTE_ACTIONS[message.button] : null;
      if (action) onAction(action);
    });
    port.onDisconnect.addListener(() => {
      console.info('리모컨 도우미 끊김:', chrome.runtime.lastError?.message ?? '');
      port = null;
      // 권한이 없어 꺼진 것이면 무엇을 해야 하는지가 계속 보이게 둔다.
      if (lastState !== RemoteState.NO_PERMISSION) chrome.action.setTitle({ title: `OTT Keys: ${HOST_OFF_LABEL}` });
    });
  };
  chrome.alarms.onAlarm.addListener(({ name }) => {
    if (name === RETRY_ALARM) connect();
  });
  ensureAlarm(RETRY_ALARM, RETRY_MINUTES);
  chrome.runtime.onStartup.addListener(connect); // 크롬을 켤 때 이 확장도 깨어나게
  connect();
}
