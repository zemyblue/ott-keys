import * as constants from './constants.js';
import { keepWorkFocus } from './focus.js';
import { runInPage } from './page.js';
import { startRemote } from './remote.js';
import { SITES, pickTab, siteForUrl } from './sites.js';
import { startUpdateCheck } from './update.js';

const { Action, Result, Signal, Site, BUTTON_WAIT_MS, GLOW, LABEL_MAX, SEEK_SECONDS, VOLUME_STEP } = constants;
const { NEXT_LOCK_MS, RUN_TIMEOUT_MS, actionLabel, resultLabel } = constants;
const PAGE_CONSTANTS = { Action, Result, Signal, Site, BUTTON_WAIT_MS, GLOW, LABEL_MAX, SEEK_SECONDS, VOLUME_STEP };
const LAST_TAB = 'lastTabId';
const SHORTCUTS_URL = 'chrome://extensions/shortcuts';
const BADGE_MS = 1500;
const BADGE_OK = { text: '✓', color: '#2e7d32' };
const BADGE_FAIL = { text: '!', color: '#c62828' };

/**
 * 영상이 있는 화면으로 간다. 전체 화면이면 macOS가 그 스페이스로 넘겨 준다.
 * 다른 모니터에서 일하던 중이면 포커스는 그 앱에 둔다. 확장만으로는 안 된다: focused: false 로는 크롬이 앞에 남는다(2026-12-29 측정).
 */
async function showVideo(tab) {
  await keepWorkFocus(tab.windowId, async () => {
    // 이미 보이는 탭은 건드리지 않는다. 다른 탭으로 바꾸면 전체 화면이 풀릴 수 있다.
    if (!tab.active) await chrome.tabs.update(tab.id, { active: true });
    return chrome.windows.update(tab.windowId, { focused: true });
  });
  return Result.OK;
}

let nextRunning = false;
let nextLockedUntil = 0;

async function run(action) {
  const tabs = await chrome.tabs.query({ url: SITES.map((s) => `https://${s.host}/*`) });
  const { [LAST_TAB]: lastTabId } = await chrome.storage.session.get(LAST_TAB);
  const tab = pickTab(tabs, lastTabId, action === Action.SHOW_VIDEO);
  if (!tab) return tabs.some((t) => siteForUrl(t.url)) ? Result.ASLEEP : Result.NO_TAB;
  if (action === Action.SHOW_VIDEO) return showVideo(tab);
  const site = siteForUrl(tab.url);
  const script = chrome.scripting.executeScript({
    target: { tabId: tab.id },
    world: site.world,
    func: runInPage,
    args: [action, site, { ...PAGE_CONSTANTS, deadline: Date.now() + RUN_TIMEOUT_MS }],
  });
  const timeout = new Promise((done) => setTimeout(done, RUN_TIMEOUT_MS, [{ result: Result.ASLEEP }]));
  const [frame] = await Promise.race([script, timeout]);
  const result = frame?.result ?? Result.FAILED;
  if (result === Result.OK && action !== Signal.REMOTE_READY) await chrome.storage.session.set({ [LAST_TAB]: tab.id });
  return result;
}

async function runNextOnce() {
  if (nextRunning || Date.now() < nextLockedUntil) return Result.IGNORED;
  nextRunning = true;
  try {
    const result = await run(Action.NEXT_EPISODE);
    if (result === Result.OK) nextLockedUntil = Date.now() + NEXT_LOCK_MS;
    return result;
  } finally {
    nextRunning = false;
  }
}

async function show(action, result) {
  const badge = result === Result.OK ? BADGE_OK : BADGE_FAIL;
  await chrome.action.setBadgeBackgroundColor({ color: badge.color });
  await chrome.action.setBadgeText({ text: badge.text });
  await chrome.action.setTitle({ title: `${actionLabel(action)}: ${resultLabel(result)}` });
  setTimeout(() => chrome.action.setBadgeText({ text: '' }), BADGE_MS);
}

async function handle(action) {
  let result = Result.FAILED;
  try {
    result = action === Action.NEXT_EPISODE ? await runNextOnce() : await run(action);
  } catch (error) {
    console.error(action, error);
  }
  if (result === Result.IGNORED) return;
  console.info(`${actionLabel(action)}: ${resultLabel(result)}`);
  await chrome.storage.session.set({ lastResult: { action, result, at: Date.now() } });
  await show(action, result);
}

chrome.commands.onCommand.addListener(handle);
startRemote(handle, () => run(Signal.REMOTE_READY).catch((error) => console.error(error)));
startUpdateCheck(LAST_TAB);

// 마우스로 튼 영상도 기억한다. 그 영상을 멈춘 뒤 다시 재생할 수 있게.
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.audible && siteForUrl(tab.url)) chrome.storage.session.set({ [LAST_TAB]: tabId });
});

chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: SHORTCUTS_URL }));
