// Keep playback under Netflix's control. Only observe the video element.
(() => {
  const { show, playback, sound, fullscreen, timestamp, notice } = videoFeedback;
  const commands = {
    a: 'back10', j: 'back10', d: 'forward10', l: 'forward10',
    s: 'play-pause', k: 'play-pause', m: 'volume', f: 'fullscreen',
    arrowup: 'louder', arrowdown: 'quieter'
  };
  let pending;
  const sent = new WeakSet();
  preferences.onChange(() => clearTimeout(pending));

  function mainVideo() {
    if (!location.pathname.startsWith('/watch/')) return null;
    let best = null, area = 0;
    for (const video of document.querySelectorAll('video')) {
      const rect = videoFeedback.visibleRect(video);
      if (rect && rect.area > area) {
        best = video;
        area = rect.area;
      }
    }
    return best;
  }

  // Read the actual outcome, including partial jumps near the start or end.
  function observe(video, command) {
    clearTimeout(pending);
    const start = performance.now();
    const before = video.currentTime;
    const paused = video.paused, muted = video.muted, volume = video.volume;
    const full = document.fullscreenElement;
    function check() {
      if (!video.isConnected || !location.pathname.startsWith('/watch/')) return;
      const delta = Math.round(video.currentTime - before);
      if (command === 'play-pause' && paused !== video.paused) return show(video, playback(video));
      if (command === 'fullscreen' && full !== document.fullscreenElement) return show(video, fullscreen());
      if (command === 'volume' && muted !== video.muted) return show(video, sound(video, true));
      if (['louder', 'quieter'].includes(command) && (volume !== video.volume || muted !== video.muted))
        return show(video, sound(video, false));
      if ((command === 'back10' && delta < 0) || (command === 'forward10' && delta > 2)) {
        return show(video, {
          title: (delta < 0 ? 'Rewind ' : 'Forward ') + Math.abs(delta) + 's',
          icon: delta < 0 ? '↶' : '↷',
          subtitle: Number.isFinite(video.duration)
            ? timestamp(video.currentTime) + ' / ' + timestamp(video.duration)
            : 'Live playback',
          progress: video.currentTime / video.duration
        });
      }
      if (performance.now() - start < 1500) pending = setTimeout(check, 50);
      else show(video, notice('No change detected'));
    }
    pending = setTimeout(check, 40);
  }

  function sendKey(video, key, code, keyCode) {
    for (const type of ['keydown', 'keyup']) {
      const event = new KeyboardEvent(type, {
        key, code, keyCode, which: keyCode, bubbles: true, cancelable: true
      });
      sent.add(event);
      video.dispatchEvent(event);
    }
  }

  globalThis.chrome?.runtime?.onMessage?.addListener((message, sender, respond) => {
    if (message === 'player-status') respond({ playable: !!mainVideo(), version: chrome.runtime.getManifest().version });
  });

  window.addEventListener('keydown', event => {
    if (sent.has(event)) return;
    const action = preferences.action(event);
    const command = commands[action];
    if (event.key === ' ' && event.composedPath()[0]?.closest?.('button,a,[role="button"]')) return;
    if (!command || event.composedPath().some(node => node.isContentEditable ||
        node.matches?.('input,textarea,select,[role="textbox"],[role="combobox"],[role="slider"]'))) return;
    const video = mainVideo();
    if (!video) return;
    videoFeedback.quietPlayer(event.composedPath()[0]);
    const button = document.querySelector('button[data-uia="control-' + command + '"]:not(:disabled)');
    // Preserve native keys when Netflix hides its controls. Do not send a second action.
    const native = action === event.key.toLowerCase() && (['louder', 'quieter'].includes(command) ||
      (!button && ['volume', 'fullscreen'].includes(command)));
    if (!native) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat && !['louder', 'quieter'].includes(command)) return;
    }
    observe(video, command);
    if (native) return;
    if (button) button.click();
    else if (command === 'play-pause') sendKey(video, ' ', 'Space', 32);
    else if (command === 'back10') sendKey(video, 'ArrowLeft', 'ArrowLeft', 37);
    else if (command === 'forward10') sendKey(video, 'ArrowRight', 'ArrowRight', 39);
    else if (command === 'volume') sendKey(video, 'm', 'KeyM', 77);
    else if (command === 'fullscreen') sendKey(video, 'f', 'KeyF', 70);
    else if (command === 'louder') sendKey(video, 'ArrowUp', 'ArrowUp', 38);
    else if (command === 'quieter') sendKey(video, 'ArrowDown', 'ArrowDown', 40);
  }, true);
})();
