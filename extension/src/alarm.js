/** 반복 알람을 한 번만 만든다. 깨어날 때마다 새로 만들면 시각이 계속 밀린다. */
export async function ensureAlarm(name, periodInMinutes) {
  if (!(await chrome.alarms.get(name))) await chrome.alarms.create(name, { periodInMinutes });
}
