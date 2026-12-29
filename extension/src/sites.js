import { Action, Site, World } from './constants.js';

// 글자로 찾는 예비 방법. 선택자가 바뀌어도 버튼 이름은 잘 안 바뀐다.
const NEXT_LABEL = '다음\\s*(화|회차?|편|에피소드)(?![가-힣])|next\\s*episode';
const SKIP_LABEL =
  '(오프닝|인트로|줄거리|지난\\s*이야기|요약)\\s*(건너|넘기|스킵)|skip\\s*(intro|recap|opening)';

/**
 * 사이트마다 다른 것은 모두 여기에 둔다. 페이지로 넘기므로 값은 JSON으로 바꿀 수 있어야 한다(정규식은 글자로).
 * selectors는 앞에서부터 찾고, 없으면 label로 버튼 이름을 찾는다.
 */
export const SITES = Object.freeze([
  {
    id: Site.NETFLIX,
    host: 'www.netflix.com',
    watchPath: '^/watch/',
    world: World.MAIN,
    buttons: {
      [Action.NEXT_EPISODE]: {
        selectors: [
          '[data-uia="control-next"]',
          '[data-uia="next-episode-seamless-button"]',
          '[data-uia="next-episode-seamless-button-draining"]',
        ],
        label: NEXT_LABEL,
      },
      [Action.SKIP_INTRO]: {
        selectors: [
          '[data-uia="player-skip-intro"]',
          '[data-uia="player-skip-recap"]',
          '[data-uia="player-skip-preplay"]',
        ],
        label: SKIP_LABEL,
      },
    },
  },
  {
    id: Site.YOUTUBE,
    host: 'www.youtube.com',
    watchPath: '^/(watch|live/)',
    world: World.MAIN,
    buttons: {}, // 다음 영상은 플레이어 API로 한다. 오프닝 건너뛰기는 유튜브에 없다.
  },
  {
    id: Site.TVING,
    host: 'www.tving.com',
    watchPath: '/player/',
    world: World.ISOLATED,
    buttons: {
      [Action.NEXT_EPISODE]: { selectors: ['div[class^="PcNextEpisodeButton_wrap__"] button'], label: NEXT_LABEL },
      [Action.SKIP_INTRO]: { selectors: ['div[class^="PcSkipOpeningButton_overlayButton"] button'], label: SKIP_LABEL },
    },
  },
  {
    id: Site.DISNEY,
    host: 'www.disneyplus.com',
    watchPath: '/(play|video)/',
    world: World.ISOLATED,
    buttons: {
      [Action.NEXT_EPISODE]: { selectors: ['button.end-card-overlay__content-tile'], label: NEXT_LABEL },
      [Action.SKIP_INTRO]: { selectors: ['skip-button button', 'button.skip__button'], label: SKIP_LABEL },
    },
  },
  {
    id: Site.WAVVE,
    host: 'www.wavve.com',
    watchPath: '^/player/(stream/|live|clip)', // /player/vod와 /player/movie는 작품 소개 화면이다
    world: World.ISOLATED,
    buttons: {
      // '다음회차 자동재생 닫기' 버튼을 누르지 않게 이름을 좁게 잡는다.
      [Action.NEXT_EPISODE]: { selectors: ['.btn-play-next:not(.btn-disabled)'], label: '^다음\\s*회차\\s*(\\(|재생하기)' },
      [Action.SKIP_INTRO]: { selectors: ['.opening-skip-btn'], label: SKIP_LABEL },
    },
  },
  {
    id: Site.COUPANG,
    host: 'www.coupangplay.com',
    watchPath: '^(/en)?/play/',
    world: World.ISOLATED,
    buttons: {
      [Action.NEXT_EPISODE]: { selectors: ['[data-cy="playback-control-next-episode"]'], label: NEXT_LABEL },
      [Action.SKIP_INTRO]: { selectors: [], label: SKIP_LABEL }, // 고정된 이름표가 없어 글자로 찾는다
    },
  },
]);

export function siteForUrl(url) {
  if (!url) return null;
  const { hostname, pathname } = new URL(url);
  return SITES.find((s) => s.host === hostname && new RegExp(s.watchPath).test(pathname)) ?? null;
}

/**
 * 조작할 탭 고르기: 소리가 나는 탭 → 마지막에 재생한 탭 → 가장 최근에 본 탭.
 * 모두 멈춰 있으면 지금 보고 있는 탭이 아니라 마지막에 재생한 탭이다. 얼어 있어도 다른 영상을 대신 고르지 않는다.
 * 크롬이 메모리를 아끼려고 내린 탭(discarded)은 조작할 수 없어 뺀다. 그 탭으로 가기만 할 때(toShow)는 가면 다시 열리므로 넣는다. 얼린 탭(frozen)은 다른 탭이 없을 때만 대신 고른다.
 */
export function pickTab(tabs, lastTabId, toShow = false) {
  const loaded = tabs.filter((t) => siteForUrl(t.url) && (toShow || !t.discarded));
  const audible = loaded.filter((t) => t.audible);
  const last = (audible.length ? audible : loaded).find((t) => t.id === lastTabId);
  if (last) return last;
  const awake = loaded.filter((t) => !t.frozen);
  const pool = [audible, awake, loaded].find((list) => list.length) ?? [];
  return [...pool].sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0] ?? null;
}
