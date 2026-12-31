/**
 * 영상 페이지 안에서 실행되는 함수. chrome.scripting이 글자로 바꿔 보내므로 바깥의 것을 쓸 수 없다.
 * 필요한 상수는 모두 인자(k)로 받는다.
 */
export async function runInPage(action, site, k) {
  const { Action, Signal, Site, Result } = k;
  // 잠든 탭에 쌓였던 버튼이 깨어난 뒤 한꺼번에 실행되지 않게 한다.
  if (Date.now() > k.deadline) return Result.ASLEEP;

  const shadowOf = (el) => el.shadowRoot ?? globalThis.chrome?.dom?.openOrClosedShadowRoot?.(el) ?? null;

  // 디즈니+는 버튼을 여러 겹의 shadow root 안에 그린다.
  function roots(root = document, out = []) {
    out.push(root);
    for (const el of root.querySelectorAll('*')) {
      const shadow = el.localName.includes('-') ? shadowOf(el) : null;
      if (shadow) roots(shadow, out);
    }
    return out;
  }

  const area = (el) => el.getBoundingClientRect().width * el.getBoundingClientRect().height;
  // 가장 큰 영상. 광고와 본편처럼 크기가 비슷하게 겹쳐 있으면 재생 중인 것을 고른다.
  const videos = roots()
    .flatMap((r) => [...r.querySelectorAll('video')])
    .filter((v) => area(v) > 0 && v.checkVisibility({ visibilityProperty: true }));
  const largest = Math.max(0, ...videos.map(area));
  const main = videos.filter((v) => area(v) > largest * 0.8);
  const video = main.find((v) => !v.paused) ?? main.find((v) => v.readyState > 0) ?? main[0];

  const clamp = (v) => Math.min(1, Math.max(0, v));
  const netflix = () => {
    const api = globalThis.netflix?.appContext?.state?.playerApp?.getAPI?.()?.videoPlayer;
    const ids = api?.getAllPlayerSessionIds?.() ?? [];
    const id = ids.find((x) => x.startsWith('watch-'));
    return id ? api.getVideoPlayerBySessionId(id) : null;
  };
  const youtube = () => document.querySelector('#movie_player');

  function seek(seconds) {
    if (site.id === Site.NETFLIX) {
      // currentTime을 직접 바꾸면 넷플릭스가 오류를 낸다. 플레이어 API(밀리초)만 쓴다.
      const player = netflix();
      if (!player) return Result.NO_PLAYER;
      player.seek(Math.max(0, player.getCurrentTime() + seconds * 1000));
      return Result.OK;
    }
    if (site.id === Site.YOUTUBE && youtube()?.seekBy) {
      youtube().seekBy(seconds, true);
      return Result.OK;
    }
    if (!video) return Result.NO_PLAYER;
    video.currentTime = Math.max(0, video.currentTime + seconds);
    return Result.OK;
  }

  function changeVolume(step) {
    if (site.id === Site.YOUTUBE && youtube()?.setVolume) {
      const player = youtube();
      if (step > 0) player.unMute();
      player.setVolume(Math.round(clamp(player.getVolume() / 100 + step) * 100));
      return Result.OK;
    }
    if (!video) return Result.NO_PLAYER;
    if (step > 0) video.muted = false;
    video.volume = clamp(video.volume + step);
    return Result.OK;
  }

  function toggleMute() {
    if (site.id === Site.YOUTUBE && youtube()?.isMuted) {
      const player = youtube();
      if (player.isMuted()) player.unMute();
      else player.mute();
      return Result.OK;
    }
    if (!video) return Result.NO_PLAYER;
    video.muted = !video.muted;
    return Result.OK;
  }

  async function togglePlay() {
    if (!video) return Result.NO_PLAYER;
    if (!video.paused) {
      video.pause();
      return Result.OK;
    }
    try {
      await video.play();
    } catch (error) {
      if (error.name === 'NotAllowedError') return Result.NEEDS_CLICK;
      if (error.name !== 'AbortError') throw error; // AbortError: 재생되기 전에 다시 멈춘 것
    }
    return Result.OK;
  }

  // 다음 편 버튼은 조작 막대와 함께 투명해져 있을 수 있어 그대로 누른다.
  // 건너뛰기 버튼은 투명하면 지금 쓰는 것이 아니다. 누르면 오프닝 끝으로 되돌아갈 수 있다.
  const clickable = (el) =>
    !el.disabled &&
    el.getClientRects().length > 0 &&
    el.checkVisibility({ visibilityProperty: true, opacityProperty: action === Action.SKIP_INTRO });

  function findButton({ selectors, label }) {
    const all = roots();
    for (const selector of selectors) {
      // 'skip-button button'처럼 shadow root 경계를 넘는 선택자는 마지막 조각을 host 안에서 찾는다.
      const [hostTag, inner] = selector.split(' ');
      for (const root of all) {
        const el = [...root.querySelectorAll(selector)].find(clickable);
        if (el) return el;
        if (inner && root.host?.localName === hostTag) {
          const inside = [...root.querySelectorAll(inner)].find(clickable);
          if (inside) return inside;
        }
      }
    }
    const pattern = new RegExp(label, 'i');
    for (const root of all) {
      const el = [...root.querySelectorAll('button, [role="button"]')].find(
        (b) =>
          clickable(b) &&
          [b.getAttribute('aria-label'), b.title, b.textContent].some(
            (text) => text && text.trim().length <= k.LABEL_MAX && pattern.test(text),
          ),
      );
      if (el) return el;
    }
    return null;
  }

  // 조작 막대는 마우스를 움직여야 나온다. 움직인 것처럼 알려 준다.
  function wakeControls() {
    const target = video ?? document.body;
    const box = target.getBoundingClientRect();
    const at = { bubbles: true, composed: true, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
    target.dispatchEvent(new PointerEvent('pointermove', at));
    target.dispatchEvent(new MouseEvent('mousemove', at));
  }

  async function press(spec) {
    if (!spec) return Result.UNSUPPORTED;
    if (!video) return Result.NO_PLAYER;
    const until = Date.now() + k.BUTTON_WAIT_MS;
    for (;;) {
      const button = findButton(spec);
      if (button) {
        button.click();
        return Result.OK;
      }
      if (Date.now() >= until) return Result.NO_BUTTON;
      wakeControls();
      await new Promise((done) => setTimeout(done, 100));
    }
  }

  // 리모컨이 깨어난 것을 영상 테두리의 빛으로 알린다. 영상 위에 덧그릴 뿐, 클릭과 재생은 건드리지 않는다.
  function glow() {
    if (!video) return Result.NO_PLAYER;
    // 가려진 탭에서는 움직임이 멈춰 있다가 나중에 열 때 뒤늦게 빛난다.
    if (document.hidden) return Result.IGNORED;
    const box = video.getBoundingClientRect();
    const size = box.height * k.GLOW.SIZE;
    const light = document.createElement('div');
    light.popover = 'manual'; // 전체 화면 위에도 보이는 맨 위 층
    light.style.cssText = `all: initial; position: fixed; box-sizing: border-box; pointer-events: none;
      left: ${box.x}px; top: ${box.y}px; width: ${box.width}px; height: ${box.height}px;
      box-shadow: inset 0 0 ${size / 6}px ${size / 30}px rgb(${k.GLOW.COLOR} / .7), inset 0 0 ${size}px ${size / 6}px rgb(${k.GLOW.COLOR} / .45)`;
    document.documentElement.append(light);
    light.showPopover();
    const steps = [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }];
    light.animate(steps, { duration: k.GLOW.MS, fill: 'both' });
    setTimeout(() => light.remove(), k.GLOW.MS); // 도중에 탭이 가려져도 남지 않게 시간으로 지운다
    return Result.OK;
  }

  switch (action) {
    case Signal.REMOTE_READY:
      return glow();
    case Action.SEEK_BACK:
      return seek(-k.SEEK_SECONDS);
    case Action.SEEK_FORWARD:
      return seek(k.SEEK_SECONDS);
    case Action.VOLUME_DOWN:
      return changeVolume(-k.VOLUME_STEP);
    case Action.VOLUME_UP:
      return changeVolume(k.VOLUME_STEP);
    case Action.MUTE:
      return toggleMute();
    case Action.PLAY_PAUSE:
      return togglePlay();
    case Action.NEXT_EPISODE:
      if (site.id === Site.YOUTUBE && youtube()?.nextVideo) {
        youtube().nextVideo();
        return Result.OK;
      }
      return press(site.buttons[action]);
    case Action.SKIP_INTRO:
      return press(site.buttons[action]);
    default:
      return Result.UNSUPPORTED;
  }
}
