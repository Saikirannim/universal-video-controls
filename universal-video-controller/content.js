/**
 * @file content.js
 * @description This script finds and controls HTML5 video elements on any webpage.
 * It adds YouTube-like keyboard shortcuts for playback control.
 */
(() => {
  if (/(^|\.)netflix\.com$/.test(location.hostname)) return;
  const twitch = /(^|\.)twitch\.tv$/.test(location.hostname);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const { show, timestamp, playback, sound, fullscreen, notice } = videoFeedback;
  let actionId = 0;
  preferences.onChange(() => ++actionId);

  function mainVideo() {
    let best = null, area = 0;
    function scan(root) {
      for (const el of root.querySelectorAll('*')) {
        if (el.shadowRoot) scan(el.shadowRoot);
        if (!(el instanceof HTMLVideoElement)) continue;
        const r = videoFeedback.visibleRect(el);
        if (!r || r.area <= area || r.width <= 150 || r.height <= (twitch ? 80 : 150)) continue;
        best = el;
        area = r.area;
      }
    }
    scan(document);
    return best;
  }

  function seek(video, key) {
    const { short, long } = preferences.current;
    const seeks = { a:-short, d:short, j:-long, l:long };
    let start = 0, end = video.duration, bounded = false;
    const live = tools.live(video);
    if (live) {
      const range = tools.liveWindow(video);
      if (!range) return notice('Live rewind unavailable');
      ({start,end,bounded} = range);
      if (range.badge && key === 'end' && !range.badge.disabled) {
        range.badge.click();
        return notice('Returning to live');
      }
      if (bounded && (key === 'end' || seeks[key] > 0) && end - video.currentTime <= 1)
        return notice('Already live');
      if (bounded && seeks[key] < 0 && video.currentTime - start < 0.1)
        return notice('Earliest available footage');
    }
    if (!Number.isFinite(end) || end <= start) return notice('Seeking unavailable');
    let target, title, icon;
    if (key === 'end') {
      target = end;
      title = live ? 'Live edge' : 'End of video';
      icon = '→';
    } else if (Object.hasOwn(seeks, key)) {
      const before = video.currentTime;
      target = clamp(before + seeks[key], start, end);
      const seconds = Math.round(Math.abs(target - before));
      const back = target < before;
      icon = back ? '↶' : '↷';
      title = (back ? 'Rewind ' : 'Forward ') + seconds + 's';
      if (!seconds) title = target === start ? 'At start' : live ? 'Live edge' : 'At end';
    } else {
      target = start + (end - start) * Number(key) / 10;
      title = 'Jump to ' + Number(key) * 10 + '%';
      icon = '→';
    }
    if (bounded && target === start && seeks[key] < 0) title = 'Earliest available footage';
    if (live && target < video.currentTime) tools.markRewind(video);
    video.currentTime = target;
    const subtitle = live
      ? (end - target < 0.5 ? 'Watching live' : timestamp(end - target) + ' behind live')
      : timestamp(target) + ' / ' + timestamp(end);
    return { title, icon, subtitle, progress: (target - start) / (end - start) };
  }

  async function togglePlayback(video) {
    const id = ++actionId;
    const wasPaused = video.paused;
    // Let Twitch manage the stream when its own playback button is mounted.
    const root = twitch && (video.closest('[data-a-target="video-player"], .video-player') || document);
    const button = root && root.querySelector('button[data-a-target="player-play-pause-button"]:not(:disabled)');
    try {
      if (button) {
        button.click();
        // Never retry a delayed click: a second toggle would reverse it.
        for (let i = 0; i < 25 && video.paused === wasPaused; i++) {
          await new Promise(resolve => setTimeout(resolve, 40));
          if (id !== actionId || !video.isConnected) return;
        }
        if (video.paused === wasPaused) return;
      } else if (wasPaused) {
        await video.play();
      } else {
        video.pause();
      }
    } catch (error) {
      if (id !== actionId || !video.isConnected) return;
      if (video.paused === wasPaused) {
        if (error.name !== 'AbortError') show(video, notice('Playback unavailable'));
        return;
      }
    }
    if (id === actionId && video.isConnected) show(video, playback(video));
  }

  const tools = createPlaybackTools(mainVideo, togglePlayback, twitch);
  async function control(video, key) {
    if (tools.handles(key)) return tools.run(video, key);
    if (['[',']','\\','end'].includes(key)) tools.stopRate();
    switch (key) {
      case 'm':
        video.muted = !video.muted;
        return sound(video, true);
      case 'f':
        if (document.fullscreenElement) await document.exitFullscreen();
        else await video.requestFullscreen();
        return fullscreen();
      case 'arrowup': case 'arrowdown':
        video.volume = clamp(video.volume + (key === 'arrowup' ? 0.05 : -0.05), 0, 1);
        return sound(video, false);
      case '[': case ']': case '\\':
        video.playbackRate = key === '\\' ? 1 :
          clamp(video.playbackRate + (key === '[' ? -0.25 : 0.25), 0.25, 4);
        return { icon: '»', title: video.playbackRate + '×', subtitle: 'Playback speed', progress: video.playbackRate / 4 };
      default:
        return seek(video, key);
    }
  }

  globalThis.chrome?.runtime?.onMessage?.addListener((message, sender, respond) => {
    if (message === 'player-status') respond({ playable: !!mainVideo(), version: chrome.runtime.getManifest().version });
    if (message?.type !== 'bookmarks') return;
    const video = mainVideo();
    if (!video || !preferences.current.enabled) {
      respond({error:'Enable controls and open a video first.'});
      return;
    }
    tools.bookmarks(video,message).then(respond, () => respond({error:'Unable to access bookmarks.'}));
    return true;
  });

  window.addEventListener('keydown', async event => {
    const key = preferences.action(event);
    if (!key) return;
    const focused = event.composedPath()[0];
    const slider = focused.matches?.('input[type="range"],[role="slider"]');
    if (slider ? (!twitch || ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','End','Home'].includes(event.key)) : focused.matches?.("input")) return;
    if (event.key === ' ' && focused.closest?.('button,a,[role="button"]')) return;
    if (event.composedPath().some(el => el.isContentEditable ||
        el.matches?.('textarea,select,[role="textbox"],[role="combobox"]'))) return;

    const video = mainVideo();
    if (!video) return;
    videoFeedback.quietPlayer(focused);
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat && 'skmfp bycvnt'.includes(key)) return;
    if (key === 's' || key === 'k') return togglePlayback(video);
    // A slow play() or fullscreen request must not overwrite a newer action.
    const id = ++actionId;
    let message;
    try {
      message = await control(video, key);
    } catch {
      message = notice('Action unavailable');
    }
    if (message && id === actionId && video.isConnected) show(video, message);
  }, true);
})();
