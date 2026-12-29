import { ensureAlarm } from './alarm.js';

const CHECK_ALARM = 'update-check';
const CHECK_MINUTES = 1;
const SETTLE_MS = 3000;

/**
 * 폴더에서 바로 불러온 확장이라 크롬이 스스로 갱신하지 않는다. 폴더의 버전이 바뀌면 다시 불러온다.
 * 다시 불러오면 storage.session이 비워지므로 keepKey의 값은 옮겨 둔다.
 */
export function startUpdateCheck(keepKey) {
  const restore = async () => {
    const kept = await chrome.storage.local.get(keepKey);
    if (!(keepKey in kept)) return;
    await chrome.storage.session.set(kept);
    await chrome.storage.local.remove(keepKey);
  };
  const readVersion = async () => {
    const response = await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' });
    return (await response.json()).version; // 고치는 중이라 읽지 못하면 다음 차례에 다시 본다
  };
  const check = async () => {
    const version = await readVersion();
    if (!version || version === chrome.runtime.getManifest().version) return;
    await new Promise((done) => setTimeout(done, SETTLE_MS)); // 다른 파일도 다 바뀔 시간
    if ((await readVersion()) !== version) return;
    await chrome.storage.local.set(await chrome.storage.session.get(keepKey));
    chrome.runtime.reload();
  };
  chrome.alarms.onAlarm.addListener(({ name }) => {
    if (name === CHECK_ALARM) check().catch((error) => console.info('버전 확인 실패:', error.message));
  });
  ensureAlarm(CHECK_ALARM, CHECK_MINUTES);
  restore();
}
