// 진짜 유튜브 확인(수동). 인터넷이 필요하고 유튜브 사정에 따라 달라지므로 pnpm verify에는 넣지 않는다.
// 실행: node tests/live-youtube.js [영상 주소]
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { Action } from '../extension/src/constants.js';

const EXTENSION = fileURLToPath(new URL('../extension', import.meta.url));
const url = process.argv[2] ?? 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium', headless: true,
  args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`, '--mute-audio',
    '--autoplay-policy=no-user-gesture-required'],
});
const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
const page = await context.newPage();
await page.goto(url);
await page.waitForFunction(() => document.querySelector('#movie_player video')?.readyState > 1, null, { timeout: 30000 });
await page.waitForTimeout(3000);
await (await context.newPage()).bringToFront(); // 유튜브 탭은 뒤에 둔다
const state = () => page.evaluate(() => {
  const p = document.querySelector('#movie_player');
  const v = p.querySelector('video');
  return { time: +v.currentTime.toFixed(1), paused: v.paused, volume: p.getVolume(), muted: p.isMuted(),
    ad: p.classList.contains('ad-showing'), id: new URL(location.href).searchParams.get('v') };
});
console.log('처음', await state());
for (const action of [Action.SEEK_FORWARD, Action.SEEK_FORWARD, Action.SEEK_BACK, Action.PLAY_PAUSE, Action.PLAY_PAUSE,
  Action.VOLUME_DOWN, Action.VOLUME_UP, Action.MUTE, Action.MUTE, Action.SKIP_INTRO, Action.NEXT_EPISODE]) {
  await worker.evaluate((a) => chrome.commands.onCommand.dispatch(a), action);
  await page.waitForTimeout(action === Action.NEXT_EPISODE ? 5000 : 1200);
  const { lastResult } = await worker.evaluate(() => chrome.storage.session.get('lastResult'));
  console.log(action, lastResult.result, await state());
}
await context.close();
