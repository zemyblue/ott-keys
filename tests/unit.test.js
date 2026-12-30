import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Action, FOCUS_HOST_NAME, FocusAsk, FocusReply, HOST_NAME, REMOTE_ACTIONS, RemoteButton, RemoteState, Result, Site, actionLabel, remoteStateLabel, resultLabel } from '../extension/src/constants.js';
import { SITES, pickTab, siteForUrl } from '../extension/src/sites.js';

const manifest = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url)));
const NETFLIX = 'https://www.netflix.com/watch/1';
const YOUTUBE = 'https://www.youtube.com/watch?v=a';

test('manifest의 단축키, 권한이 코드와 같다', () => {
  assert.deepEqual(Object.keys(manifest.commands).sort(), Object.values(Action).sort());
  assert.deepEqual(manifest.host_permissions.sort(), SITES.map((s) => `https://${s.host}/*`).sort());
  assert.ok(Object.values(manifest.commands).every((c) => c.global));
  assert.ok(Object.values(manifest.commands).filter((c) => c.suggested_key).length <= 4);
});

test('모든 동작과 결과에 한국어 이름이 있다', () => {
  for (const a of Object.values(Action)) assert.notEqual(actionLabel(a), a);
  for (const r of Object.values(Result)) assert.notEqual(resultLabel(r), r);
});

test('재생 화면만 고른다', () => {
  assert.equal(siteForUrl(NETFLIX).id, Site.NETFLIX);
  assert.equal(siteForUrl('https://www.netflix.com/browse'), null);
  assert.equal(siteForUrl('https://www.tving.com/player/E1').id, Site.TVING);
  assert.equal(siteForUrl('https://www.disneyplus.com/ko-kr/play/abc').id, Site.DISNEY);
  assert.equal(siteForUrl('https://www.wavve.com/player/stream/vod?contentid=C1').id, Site.WAVVE);
  assert.equal(siteForUrl('https://www.wavve.com/player/live?channelid=K01').id, Site.WAVVE);
  assert.equal(siteForUrl('https://www.wavve.com/player/vod?programid=C1'), null); // 작품 소개 화면
  assert.equal(siteForUrl('https://www.coupangplay.com/play/abc').id, Site.COUPANG);
  assert.equal(siteForUrl('https://www.coupangplay.com/en/play/abc/episode').id, Site.COUPANG);
  assert.equal(siteForUrl('https://www.coupangplay.com/content/abc'), null);
  assert.equal(siteForUrl('https://www.youtube.com/'), null);
  assert.equal(siteForUrl(undefined), null);
});

test('탭: 소리 나는 탭, 마지막에 재생한 탭, 최근 탭 순서', () => {
  const a = { id: 1, url: NETFLIX, audible: false, lastAccessed: 5 };
  const b = { id: 2, url: YOUTUBE, audible: true, lastAccessed: 1 };
  assert.equal(pickTab([a, b], 1).id, 2);
  assert.equal(pickTab([{ ...a, audible: true }, b], 2).id, 2); // 둘 다 소리가 나면 나중에 재생한 것
  assert.equal(pickTab([a, b], undefined).id, 2);
  assert.equal(pickTab([a, b], 99).id, 2); // 마지막 탭을 닫았을 때
  assert.equal(pickTab([a, { ...b, audible: false }], 2).id, 2);
  assert.equal(pickTab([a, { ...b, audible: false }], undefined).id, 1);
  assert.equal(pickTab([{ ...a, discarded: true }], 1), null);
  assert.equal(pickTab([{ ...a, discarded: true }, { ...b, audible: false }], 1, true).id, 1); // 가기만 할 때
  assert.equal(pickTab([{ ...a, frozen: true }, { ...b, audible: false }], 1).id, 1);
  assert.equal(pickTab([{ ...a, frozen: true }, { ...b, audible: false }], undefined).id, 2);
  assert.equal(pickTab([{ ...a, frozen: true }], 1).id, 1);
  assert.equal(pickTab([{ id: 3, url: 'https://www.netflix.com/browse', audible: true }], 3), null);
});

test('다음 편 이름: 비슷한 다른 말은 고르지 않는다', () => {
  const label = new RegExp(SITES.find((s) => s.id === Site.DISNEY).buttons[Action.NEXT_EPISODE].label, 'i');
  for (const yes of ['다음 화', '다음 회차', '다음화 보기', '다음 에피소드', 'Next Episode']) assert.match(yes, label);
  for (const no of ['다음 화면', '다음 회원', '다음 편성표', '다음']) assert.doesNotMatch(no, label);
});

test('웨이브: 자동재생 닫기를 다음 편으로 알지 않는다', () => {
  const label = new RegExp(SITES.find((s) => s.id === Site.WAVVE).buttons[Action.NEXT_EPISODE].label, 'i');
  for (const yes of ['다음회차(shift+n)', '다음 회차 재생하기']) assert.match(yes, label);
  for (const no of ['다음회차 자동재생 닫기', '이전회차(shift+p)']) assert.doesNotMatch(no, label);
});

test('리모컨 도우미와 확장이 같은 이름을 쓴다', () => {
  const read = (path) => readFileSync(new URL(`../host/${path}`, import.meta.url), 'utf8');
  const cases = (source, name) => {
    const line = source.match(new RegExp(`enum ${name}: String.*?\\{ case (.*?) \\}`))[1];
    return line.split(', ').map((c) => c.match(/"(.*)"/)?.[1] ?? c).sort();
  };
  assert.deepEqual(cases(read('Decoder.swift'), 'Button'), Object.values(RemoteButton).sort());
  assert.deepEqual(cases(read('main.swift'), 'State'), Object.values(RemoteState).sort());
  const manifestId = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex').slice(0, 32)
    .replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
  assert.deepEqual(cases(read('focus.swift'), 'Ask'), Object.values(FocusAsk).sort());
  assert.deepEqual(cases(read('focus.swift'), 'Reply'), Object.values(FocusReply).sort());
  assert.ok(read('install-focus.sh').includes(`EXTENSION_ID=${manifestId}\n`));
  assert.ok(read('install-focus.sh').includes(`NAME=${FOCUS_HOST_NAME}\n`));
  for (const b of Object.values(RemoteButton)) assert.ok(Object.values(Action).includes(REMOTE_ACTIONS[b]));
  for (const s of Object.values(RemoteState)) assert.notEqual(remoteStateLabel(s), s);
  const packaged = read('../release/install.sh');
  for (const line of [`EXTENSION_ID=${manifestId} `, `REMOTE_NAME=${HOST_NAME}\n`, `FOCUS_NAME=${FOCUS_HOST_NAME}\n`]) assert.ok(packaged.includes(line));
  assert.ok(read('install.sh').includes(`EXTENSION_ID=${manifestId} `));
  assert.ok(read('install.sh').includes(`NAME=${HOST_NAME}\n`));
});
