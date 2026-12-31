// 진짜 크롬 엔진에 확장을 올리고 명령을 보낸다.
// 유튜브 말고는 로그인이 필요해 흉내 낸 페이지로 본다: 우리 코드의 동작만 확인하고, 실제 사이트의 버튼 이름이 맞는지는 확인하지 못한다.
import assert from 'node:assert/strict';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { Action, GLOW, HOST_NAME, MessageType, NEXT_LOCK_MS, RemoteButton, RemoteState, Result } from '../extension/src/constants.js';

const EXTENSION = fileURLToPath(new URL('../extension', import.meta.url));
let context;
// 진짜 도우미 대신, 파일에 적힌 메시지를 보내는 가짜 도우미를 시험용 크롬 프로필에만 등록한다.
const PROFILE = mkdtempSync(join(tmpdir(), 'ott-keys-'));
const PRESSED = join(PROFILE, 'pressed');
const FAKE_HOST = `#!${process.execPath}
const fs = require('fs');
process.stdin.on('end', () => process.exit()).resume();
setInterval(() => {
  if (!fs.existsSync('${PRESSED}')) return;
  const message = fs.readFileSync('${PRESSED}', 'utf8');
  if (!message) return;
  fs.rmSync('${PRESSED}');
  const body = Buffer.from(message);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(body.length);
  process.stdout.write(Buffer.concat([size, body]));
}, 30);
`;
const fromHost = (message) => writeFileSync(PRESSED, JSON.stringify({ ...message, remote: 'test' }));
const press = (button) => fromHost({ type: MessageType.BUTTON, button });
let worker;

// 소리가 나는 60초 영상 대신, 60초 소리 파일을 만들어 video에 넣는다.
const MEDIA = `
  const rate = 8000, n = rate * 60, b = new Uint8Array(44 + n), v = new DataView(b.buffer);
  const s = (o, t) => [...t].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true);
  v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) b[44 + i] = 128 + 1.5 * Math.sin(i / 3);
  const video = document.querySelector('video') ?? document.querySelector('x-player').shadowRoot.querySelector('video');
  video.src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  window.media = video; window.clicked = [];
`;
const VIDEO = '<video style="width:600px;height:300px"></video>';

const PAGES = {
  'www.netflix.com': `${VIDEO}<div id="bar"></div><script>${MEDIA}
    // 진짜처럼: 조작 막대는 마우스가 움직여야 생기고, 이동은 API로만 된다.
    media.addEventListener('mousemove', () => setTimeout(() => {
      bar.innerHTML = '<button data-uia="control-next" onclick="clicked.push(\\'next\\')">N</button>'; }, 200));
    window.netflix = { appContext: { state: { playerApp: { getAPI: () => ({ videoPlayer: {
      getAllPlayerSessionIds: () => ['motion-billboard-1', 'watch-2'],
      getVideoPlayerBySessionId: (id) => id === 'watch-2' && ({
        getCurrentTime: () => media.currentTime * 1000, seek: (ms) => { media.currentTime = ms / 1000; } }) } }) } } } };
  </script>`,
  'www.tving.com': `${VIDEO}
    <div class="PcSkipOpeningButton_overlayButton__x"><button type="button" onclick="clicked.push('skip')">건너뛰기</button></div>
    <div class="PcNextEpisodeButton_wrap__y"><button type="button" onclick="clicked.push('next')">▶</button></div>
    <script>${MEDIA}</script>`,
  'www.disneyplus.com': `<x-player></x-player><skip-overlay></skip-overlay><script>
    const attach = (el, html, mode = 'open') => { const r = el.attachShadow({ mode }); r.innerHTML = html; return r; };
    attach(document.querySelector('x-player'), '${VIDEO}<x-controls></x-controls>');
    const controls = attach(document.querySelector('x-player').shadowRoot.querySelector('x-controls'),
      '<button aria-label="다음 에피소드"></button>', 'closed');
    controls.querySelector('button').onclick = () => clicked.push('next');
    const skip = attach(document.querySelector('skip-overlay'), '<skip-button></skip-button>');
    attach(skip.querySelector('skip-button'), '<button>SKIP</button>').querySelector('button').onclick = () => clicked.push('skip');
    ${MEDIA}</script>`,
  // 웨이브: 자동재생 닫기 버튼이 앞에 있고, 다음 편은 조작 막대가 나와야 켜진다.
  'www.wavve.com': `${VIDEO}<button class="btn-stop" onclick="clicked.push('close')"><span>다음회차 자동재생 닫기</span></button>
    <button class="btn-play-next btn-ui" title="다음회차(shift+n)" style="display:none" onclick="clicked.push('next')">다음 회차 재생하기</button>
    <button type="button" class="opening-skip-btn" onclick="clicked.push('skip')">오프닝 건너뛰기</button>
    <script>${MEDIA}
    media.addEventListener('mousemove', () => { document.querySelector('.btn-play-next').style.display = 'block'; });</script>`,
  // 쿠팡플레이: 다음 편은 button이 아니라 div다.
  'www.coupangplay.com': `${VIDEO}<div class="nextEpisode-button" data-cy="playback-control-next-episode" role="button" onclick="clicked.push('next')"><div class="label">다음화</div></div>
    <button onclick="clicked.push('skip')"><span>오프닝 건너뛰기</span></button><script>${MEDIA}</script>`,
};

const send = async (action) => {
  const since = await worker.evaluate(async (name) => {
    const { lastResult } = await chrome.storage.session.get('lastResult');
    await chrome.storage.session.remove('lastResult');
    chrome.commands.onCommand.dispatch(name);
    return lastResult?.at;
  }, action);
  for (let i = 0; i < 80; i++) {
    const { lastResult } = await worker.evaluate(() => chrome.storage.session.get('lastResult'));
    if (lastResult && lastResult.at !== since) return lastResult.result;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`${action}: 응답 없음`);
};

before(async () => {
  const hosts = join(PROFILE, 'NativeMessagingHosts');
  mkdirSync(hosts);
  writeFileSync(join(PROFILE, 'host.cjs'), FAKE_HOST);
  chmodSync(join(PROFILE, 'host.cjs'), 0o755);
  writeFileSync(join(hosts, `${HOST_NAME}.json`), JSON.stringify({ name: HOST_NAME, description: 'test', type: 'stdio',
    path: join(PROFILE, 'host.cjs'), allowed_origins: ['chrome-extension://palehfinelkliabiggchikliaeloolna/'] }));
  context = await chromium.launchPersistentContext(PROFILE, {
    channel: 'chromium',
    headless: true,
    ignoreDefaultArgs: ['--mute-audio'], // 음소거하면 크롬이 '소리 나는 탭'으로 표시하지 않는다. 대신 아주 작은 소리를 쓴다.
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`,
      '--autoplay-policy=no-user-gesture-required'],
  });
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  for (const [host, body] of Object.entries(PAGES)) {
    await context.route(`https://${host}/**`, (r) =>
      r.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html><body>${body}` }));
  }
});
after(async () => {
  await context?.close();
  rmSync(PROFILE, { recursive: true, force: true });
});

test('영상 탭이 없으면 그렇게 알린다', async () => {
  assert.equal(await send(Action.PLAY_PAUSE), Result.NO_TAB);
});

for (const [name, url, hasSkip] of [
  ['넷플릭스', 'https://www.netflix.com/watch/1', false],
  ['티빙', 'https://www.tving.com/player/E1', true],
  ['디즈니+', 'https://www.disneyplus.com/ko-kr/play/a', true],
  ['웨이브', 'https://www.wavve.com/player/stream/vod?contentid=C1', true],
  ['쿠팡플레이', 'https://www.coupangplay.com/play/a', true],
]) {
  test(`${name} 흉내 페이지: 다른 탭을 보는 중에 모든 동작`, async () => {
    await new Promise((r) => setTimeout(r, NEXT_LOCK_MS)); // 앞 시험의 다음 편 잠금이 풀리기를 기다린다
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(() => window.media.readyState > 0);
    const other = await context.newPage(); // 영상 탭을 뒤로 보낸다
    await other.bringToFront();
    const state = () => page.evaluate(() => ({ t: media.currentTime, v: media.volume, m: media.muted, p: media.paused, c: clicked }));

    assert.equal(await send(Action.PLAY_PAUSE), Result.OK);
    assert.equal((await state()).p, false);
    assert.equal(await send(Action.PLAY_PAUSE), Result.OK);
    assert.equal((await state()).p, true);
    const start = (await state()).t;
    assert.equal(await send(Action.SEEK_FORWARD), Result.OK);
    assert.equal(await send(Action.SEEK_FORWARD), Result.OK);
    assert.ok(Math.abs((await state()).t - start - 20) < 0.5);
    assert.equal(await send(Action.SEEK_BACK), Result.OK);
    assert.ok(Math.abs((await state()).t - start - 10) < 0.5);
    await send(Action.VOLUME_DOWN);
    assert.ok(Math.abs((await state()).v - 0.9) < 0.01);
    await send(Action.VOLUME_UP);
    await send(Action.MUTE);
    assert.equal((await state()).m, true);
    assert.equal(await send(Action.NEXT_EPISODE), Result.OK);
    assert.equal(await send(Action.SKIP_INTRO), hasSkip ? Result.OK : Result.NO_BUTTON);
    assert.deepEqual((await state()).c, hasSkip ? ['next', 'skip'] : ['next']);
    await page.close();
    await other.close();
  });
}

test('다음 편을 연달아 눌러도 한 번만 넘어간다', async () => {
  await new Promise((r) => setTimeout(r, NEXT_LOCK_MS)); // 앞 시험의 잠금이 풀리기를 기다린다
  const page = await context.newPage();
  await page.goto('https://www.netflix.com/watch/1');
  await page.waitForFunction(() => window.media.readyState > 0);
  await worker.evaluate((a) => { for (let i = 0; i < 3; i++) chrome.commands.onCommand.dispatch(a); }, Action.NEXT_EPISODE);
  await page.waitForFunction(() => window.clicked.length > 0);
  await page.waitForTimeout(700);
  assert.deepEqual(await page.evaluate(() => clicked), ['next']);
  await page.close();
});

test('마우스로 틀었다가 멈춘 탭을 다시 재생하고, 숨은 영상은 건드리지 않는다', async () => {
  const open = async (url) => {
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(() => window.media.readyState > 0);
    return page;
  };
  const netflix = await open('https://www.netflix.com/watch/1');
  assert.equal(await send(Action.SEEK_FORWARD), Result.OK); // 넷플릭스가 마지막 탭
  const tving = await open('https://www.tving.com/player/E1');
  await tving.evaluate(() => {
    document.body.insertAdjacentHTML('afterbegin', '<video id="hidden" style="display:none"></video>');
    document.querySelector('#hidden').src = media.src;
    return media.play();
  });
  await tving.waitForTimeout(1500); // 크롬이 소리 나는 탭으로 표시할 시간
  await tving.evaluate(() => media.pause());
  await netflix.bringToFront(); // 최근에 본 탭은 넷플릭스
  await tving.waitForTimeout(3000); // 소리 표시가 꺼질 시간
  assert.equal(await send(Action.PLAY_PAUSE), Result.OK);
  assert.equal(await netflix.evaluate(() => media.paused), true);
  assert.equal(await tving.evaluate(() => media.paused), false);
  assert.equal(await tving.evaluate(() => document.querySelector('#hidden').paused), true);
  await netflix.close();
  await tving.close();
});

test('모두 멈춰 있으면 다른 영상 탭을 보고 있어도 마지막에 재생한 탭으로 간다', async () => {
  const open = async (url) => {
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(() => window.media.readyState > 0);
    return page;
  };
  const netflix = await open('https://www.netflix.com/watch/1');
  await netflix.evaluate(() => { media.loop = true; return media.play(); });
  await netflix.waitForTimeout(1500); // 크롬이 소리 나는 탭으로 표시할 시간
  await netflix.evaluate(() => media.pause());
  const tving = await open('https://www.tving.com/player/E1'); // 틀지 않고 보고만 있는 다른 영상
  const work = await context.newPage();
  await tving.bringToFront();
  await tving.waitForTimeout(3000); // 소리 표시가 꺼질 시간
  const find = (url) => worker.evaluate(async (u) => (await chrome.tabs.query({ url: u }))[0], url);
  const before = [await find('https://www.netflix.com/*'), await find('https://www.tving.com/*')];
  assert.deepEqual(before.map((t) => [t.audible, t.active]), [[false, false], [false, true]]);
  assert.equal(await send(Action.SHOW_VIDEO), Result.OK);
  assert.equal((await find('https://www.netflix.com/*')).active, true);
  assert.equal(await send(Action.PLAY_PAUSE), Result.OK);
  assert.equal(await netflix.evaluate(() => media.paused), false);
  assert.equal(await tving.evaluate(() => media.paused), true);
  for (const page of [work, tving, netflix]) await page.close();
});

test('리모컨 버튼이 영상까지 간다', async () => {
  const page = await context.newPage();
  await page.goto('https://www.tving.com/player/E1');
  await page.waitForFunction(() => window.media.readyState > 0);
  press(RemoteButton.RIGHT);
  await page.waitForFunction(() => media.currentTime > 9.5, null, { timeout: 5000 });
  const other = await context.newPage(); // 다른 탭을 보고 있을 때
  const videoShown = () => worker.evaluate(async () => (await chrome.tabs.query({ url: 'https://www.tving.com/*' }))[0].active);
  assert.equal(await videoShown(), false);
  press(RemoteButton.HEART);
  for (let i = 0; i < 60 && !(await videoShown()); i++) await page.waitForTimeout(50);
  assert.equal(await videoShown(), true);
  await other.close();
  await page.close();
});

test('리모컨이 다시 연결되면 조작할 영상의 테두리만 잠깐 빛난다', async () => {
  const open = async (url) => {
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(() => window.media.readyState > 0);
    return page;
  };
  const light = (page) => page.evaluate(() => {
    const el = document.querySelector('[popover]');
    if (!el) return null;
    const [a, b] = [el, media].map((e) => e.getBoundingClientRect());
    return { fits: ['x', 'y', 'width', 'height'].every((key) => Math.abs(a[key] - b[key]) < 1), top: el.matches(':popover-open'),
      through: document.elementFromPoint(b.x + 5, b.y + 5) !== el, full: Boolean(document.fullscreenElement), paused: media.paused };
  });
  const connected = { type: MessageType.STATE, state: RemoteState.CONNECTED };
  // 넷플릭스(MAIN)와 티빙(ISOLATED): 실행 위치가 다른 두 곳, 창과 전체 화면
  for (const url of ['https://www.netflix.com/watch/1', 'https://www.tving.com/player/E1']) {
    const other = await open('https://www.wavve.com/player/stream/vod?contentid=C1');
    const page = await open(url);
    assert.equal(await send(Action.PLAY_PAUSE), Result.OK);
    await page.waitForTimeout(1500); // 크롬이 소리 나는 탭으로 표시할 시간
    for (const full of [false, true]) {
      if (full) {
        await page.evaluate(() => { document.onclick = () => document.documentElement.requestFullscreen(); });
        await page.mouse.click(5, 500);
        await page.waitForFunction(() => document.fullscreenElement);
      }
      fromHost(connected);
      await page.waitForSelector('[popover]', { state: 'attached', timeout: 3000 });
      assert.deepEqual(await light(page), { fits: true, top: true, through: true, full, paused: false });
      assert.equal(await light(other), null);
      await page.waitForTimeout(GLOW.MS + 300);
      assert.equal(await light(page), null);
    }
    await page.close();
    await other.close();
  }
});

test('폴더의 버전이 바뀌면 스스로 다시 불러오고 마지막 탭을 잊지 않는다', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'ott-keys-update-'));
  const copy = join(profile, 'extension');
  cpSync(EXTENSION, copy, { recursive: true });
  // 옛 버전에는 없던 사이트가 새 버전에서 늘어나도 권한을 다시 묻지 않고 켜져 있어야 한다.
  const manifest = JSON.parse(readFileSync(join(copy, 'manifest.json'), 'utf8'));
  const added = manifest.host_permissions.at(-1);
  writeFileSync(join(copy, 'manifest.json'), JSON.stringify({ ...manifest, host_permissions: manifest.host_permissions.slice(0, -1) }));
  const browser = await chromium.launchPersistentContext(join(profile, 'chrome'), {
    channel: 'chromium', headless: true, args: [`--disable-extensions-except=${copy}`, `--load-extension=${copy}`],
  });
  try {
    const old = browser.serviceWorkers()[0] ?? (await browser.waitForEvent('serviceworker'));
    // 쓰는 크롬처럼 개발자 모드를 켠다. 꺼져 있으면 다시 불러온 확장을 크롬이 꺼 버린다.
    const settings = await browser.newPage();
    await settings.goto('chrome://extensions/');
    await settings.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
    const check = (target) => target.evaluate(() => chrome.alarms.onAlarm.dispatch({ name: 'update-check' }));
    const version = (target) => target.evaluate(() => chrome.runtime.getManifest().version);
    await old.evaluate(() => chrome.storage.session.set({ lastTabId: 77 }));
    await check(old);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(browser.serviceWorkers()[0], old); // 버전이 같으면 그대로
    writeFileSync(join(copy, 'manifest.json'), JSON.stringify({ ...manifest, version: '99.0.0' }));
    const reloaded = browser.waitForEvent('serviceworker', { timeout: 10000 });
    await check(old).catch(() => {});
    const fresh = await reloaded;
    assert.equal(await version(fresh), '99.0.0');
    assert.equal(await fresh.evaluate((origin) => chrome.permissions.contains({ origins: [origin] }), added), true);
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(await fresh.evaluate(() => chrome.storage.session.get('lastTabId')), { lastTabId: 77 });
  } finally {
    await browser.close();
    rmSync(profile, { recursive: true, force: true });
  }
});
