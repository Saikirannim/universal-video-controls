// Generic HTML media only. This script is excluded from Netflix in the manifest.
function createPlaybackTools(mainVideo, togglePlayback, twitch = false) {
  const { show, timestamp, notice } = videoFeedback;
  const storage = globalThis.chrome?.storage?.local;
  let held, rate, loop, sleeper, cinema, zoom;
  const pauses = new WeakMap();
  const progress = new WeakMap();
  function liveBadge(v) {
    const player = v.closest('.html5-video-player');
    if (!player || player.classList.contains('ad-showing')) return null;
    const badge = player.querySelector('.ytp-live-badge');
    return badge && (badge.offsetWidth || badge.disabled || player.classList.contains('ytp-live')) ? badge : null;
  }
  const live = v => v.duration === Infinity || !!liveBadge(v) || !!v.closest('.html5-video-player.ytp-live');
  // Both Twitch and YouTube can advertise a synthetic end far beyond playable media.
  // YouTube may also buffer well ahead of its native live position.
  const liveHeads = new WeakMap();
  function liveWindow(v) {
    if (!live(v)) return null;
    const badge = liveBadge(v);
    const bounded = twitch || !!badge;
    const ranges = bounded ? v.buffered : v.seekable;
    for (let i = ranges.length - 1; i >= 0; i--) {
      const start = ranges.start(i), end = ranges.end(i);
      if (!Number.isFinite(end) || end <= start) continue;
      if (!bounded) return {start, end};
      if (v.currentTime < start || v.currentTime > end) continue;
      let safeEnd = end - 2;
      if (badge) {
        // The badge can stay disabled after a short rewind. Keep the pre-seek
        // position moving with the broadcast until playback catches up.
        const now = performance.now();
        let head = liveHeads.get(v);
        const predicted = head && head.time + (now - head.at)/1000;
        if (badge.disabled && (!head?.rewound || predicted <= v.currentTime + 1 || now-head.at > 60000)) {
          head = {time:v.currentTime,at:now};
          liveHeads.set(v,head);
        }
        if (head) safeEnd = Math.min(safeEnd,head.time+(now-head.at)/1000);
      }
      return {start: Math.min(start + 0.1, v.currentTime),
        end: Math.max(v.currentTime, safeEnd), bounded, badge};
    }
    return null;
  }
  const recorded = v => !live(v) && Number.isFinite(v.duration) && v.duration > 0;
  const card = (icon,title,subtitle) => ({icon,title,subtitle});
  const config = () => preferences.current;
  const valid = v => v instanceof HTMLVideoElement && config().enabled && v.isConnected;
  const timeCard = (v,title) => card('↻',title,timestamp(v.currentTime));

  function stopRate() {
    if (!rate) return;
    const {video,original,applied} = rate;
    rate = null;
    if (video.playbackRate === applied) video.playbackRate = original;
  }
  function temporaryRate(video,applied,kind) {
    stopRate();
    const original = video.playbackRate;
    video.playbackRate = applied;
    rate = {video,original,applied,kind};
  }
  function release(cancel) {
    if (!held) return;
    const {video,timer,boosted} = held;
    held = null;
    clearTimeout(timer);
    if (boosted) {
      if (rate?.kind === 'hold') stopRate();
      return;
    }
    if (cancel || !valid(video)) return;
    togglePlayback(video);
  }
  window.addEventListener('keyup', event => {
    if (held && event.key.toLowerCase() === held.key) {
      event.preventDefault();
      event.stopImmediatePropagation();
      release(false);
    }
  },true);
  window.addEventListener('blur',() => release(true));
  document.addEventListener('visibilitychange',() => { if (document.hidden) release(true); });

  // Store only a fingerprint of the page/media identity, never a raw URL.
  function identity(v) {
    const url = new URL(location.href);
    const src = v.currentSrc.startsWith('http') ? new URL(v.currentSrc) : null;
    return [url.origin,url.pathname,url.searchParams.get('v') || url.searchParams.get('id'),
      url.searchParams.has('v') ? '' : src?.pathname,Math.round(v.duration)].join('|');
  }
  async function recordKey(prefix,id) {
    const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id));
    return prefix + ':' + Array.from(new Uint8Array(bytes),b => b.toString(16).padStart(2,'0')).join('');
  }
  async function bookmarks(v, {op='list', index, note}) {
    if (!recorded(v) || !storage || !crypto.subtle) return {error:'Open a recorded video on a secure page.'};
    const id = identity(v), time = v.currentTime;
    const key = await recordKey('marks',id);
    const marks = (await storage.get(key))[key] || [];
    if (!valid(v) || id !== identity(v)) return {error:'Video changed. Reopen the popup.'};
    if (op === 'save') {
      if (marks.length >= 100) return {error:'100 bookmarks reached. Remove one first.'};
      marks.push({time,note:String(note || '').trim().slice(0,120)});
      marks.sort((a,b) => a.time - b.time);
    } else if (op === 'delete' && marks[index]) marks.splice(index,1);
    else if (op === 'next' || op === 'jump') {
      const mark = op === 'next' ? marks.find(m => m.time > time + 0.5) || marks[0] : marks[index];
      if (!mark) return {error:'No bookmarks yet'};
      loop = null;
      v.currentTime = mark.time;
    }
    if (op === 'save' || op === 'delete') {
      if (marks.length) await storage.set({[key]:marks});
      else await storage.remove(key);
    }
    return {marks};
  }

  // Resume only at the start of playback. Respect explicit seeks and site resume points.
  async function resume(v) {
    if (!config().resume || !storage || !crypto.subtle || !recorded(v) || v.duration < 30 || v !== mainVideo()) return;
    const id = identity(v);
    if (progress.get(v)?.id === id) return;
    const state = {id,last:Date.now()};
    progress.set(v,state);
    const key = await recordKey('resume',id);
    const saved = (await storage.get(key))[key];
    if (!valid(v) || !config().resume || identity(v) !== id || progress.get(v) !== state) return;
    state.key = key;
    if (v.currentTime < 2 && !v.seeking && saved > 3 && saved < v.duration-5) v.currentTime = saved;
  }
  function savePosition(v, force = false) {
    const state = progress.get(v);
    if (!storage || !config().resume || !state?.key || !recorded(v) ||
        (!force && Date.now()-state.last < 5000) || identity(v) !== state.id) return;
    state.last = Date.now();
    if (v.ended || v.currentTime > v.duration-5) storage.remove(state.key).catch(() => {});
    else if (v.currentTime > 3) storage.set({[state.key]:v.currentTime}).catch(() => {});
  }
  document.addEventListener('pause', e => {
    const v = e.target;
    if (!valid(v)) return;
    if (config().smart && recorded(v)) pauses.set(v,{at:Date.now(),time:v.currentTime});
    savePosition(v,true);
  }, true);
  document.addEventListener('play', e => {
    const v = e.target;
    if (!valid(v)) return;
    const pause = pauses.get(v);
    pauses.delete(v);
    if (config().smart && pause && Date.now()-pause.at >= 30000 &&
        Math.abs(v.currentTime-pause.time) < 0.5 && recorded(v) && loop?.video !== v)
      v.currentTime = Math.max(0,v.currentTime-5);
    resume(v).catch(() => {});
  },true);
  document.addEventListener('timeupdate', e => {
    const v = e.target;
    if (!valid(v)) return;
    if (loop?.video === v && loop.end && !v.seeking && v.currentTime >= loop.end) v.currentTime = loop.start;
    if (rate?.video === v && rate.kind === 'live') {
      const window = liveWindow(v);
      if (!window || window.end-v.currentTime <= (window.bounded ? 1 : 2) || v.playbackRate !== rate.applied) stopRate();
    }
    savePosition(v);
  },true);

  function clearCinema() {
    if (!cinema) return;
    cinema.mask.remove();
    cancelAnimationFrame(cinema.frame);
    cinema = null;
  }
  function dim(v) {
    const same = cinema?.video === v;
    clearCinema();
    if (same) return notice('Cinema off');
    const mask = document.createElement('div');
    mask.style.cssText = 'all:initial;position:fixed;pointer-events:none;z-index:2147483646;box-shadow:0 0 0 200vmax #000d';
    document.documentElement.append(mask);
    cinema = {video:v,mask};
    function place() {
      const r = videoFeedback.visibleRect(v);
      if (!r) return clearCinema();
      Object.assign(mask.style,{left:r.left+'px',top:r.top+'px',width:(r.right-r.left)+'px',height:(r.bottom-r.top)+'px'});
      cinema.frame = requestAnimationFrame(place);
    }
    place();
    return card('◐','Cinema on','Toggles page dimming');
  }

  function resetZoom() {
    if (!zoom) return;
    const {video,styles} = zoom;
    for (const [name,value] of Object.entries(styles)) video.style[name] = value;
    zoom = null;
  }
  function magnify(video,delta) {
    if (zoom?.video !== video) resetZoom();
    const scale = Math.min(4,Math.max(1,(zoom?.scale || 1) + delta));
    if (scale === 1) {
      resetZoom();
      return notice('Original size');
    }
    if (!zoom) zoom = {video,styles:{scale:video.style.scale,clipPath:video.style.clipPath,transformOrigin:video.style.transformOrigin}};
    zoom.scale = scale;
    const inset = 50 - 50/scale;
    Object.assign(video.style,{scale:String(scale),clipPath:'inset(' + inset + '%)',transformOrigin:'center'});
    return card('＋',Math.round(scale*100) + '%','Video zoom');
  }
  function clearSleep() {
    clearTimeout(sleeper?.timer);
    sleeper = null;
  }
  function cleanup(v) {
    if (!v || v === held?.video) release(true);
    if (!v || v === rate?.video) stopRate();
    if (!v || v === cinema?.video) clearCinema();
    if (!v || v === zoom?.video) resetZoom();
    if (!v || v === sleeper?.video) clearSleep();
    if (!v || v === loop?.video) loop = null;
  }
  document.addEventListener('emptied',e => {
    cleanup(e.target);
    liveHeads.delete(e.target);
    pauses.delete(e.target);
    progress.delete(e.target);
  },true);
  preferences.onChange(() => cleanup());
  window.addEventListener('pagehide',() => {
    if (config().resume && config().enabled) {
      const v = mainVideo();
      if (v) savePosition(v,true);
    }
    cleanup();
  });
  window.addEventListener('keydown',e => {
    if (e.key === 'Escape') { clearCinema(); resetZoom(); release(true); }
  },true);

  async function run(v,key) {
    switch (key) {
      case 'p':
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else if (document.pictureInPictureEnabled && !v.disablePictureInPicture) await v.requestPictureInPicture();
        else return notice('Picture in picture unavailable');
        return notice(document.pictureInPictureElement ? 'Picture in picture' : 'Back in tab');
      case ' ':
        if (held) return;
        held = {video:v,key:config().keys[' '],timer:setTimeout(() => {
          if (!valid(v)) return release(true);
          held.boosted = true;
          temporaryRate(v,2,'hold');
          show(v,card('»','2×','Release to restore'));
        },300)};
        return;
      case 'b':
        if (!recorded(v)) return notice('Loop needs recorded video');
        if (loop?.video !== v || loop.end) {
          const clear = loop?.video === v;
          loop = clear ? null : {video:v,start:v.currentTime};
          return clear ? notice('Loop cleared') : timeCard(v,'Loop start');
        }
        if (v.currentTime < loop.start+0.25) return notice('Choose a later end');
        loop.end = v.currentTime;
        v.currentTime = loop.start;
        return card('↻','Loop on',timestamp(loop.start)+' – '+timestamp(loop.end));
      case ',': case '.':
        if (!recorded(v)) return notice('Frame step unavailable');
        v.pause();
        v.currentTime = Math.max(0,Math.min(v.duration,v.currentTime + (key === '.' ? 1 : -1)/config().fps));
        return card('▸',key === '.' ? 'Next frame' : 'Previous frame',v.currentTime.toFixed(3)+' s');
      case 'y': {
        if (sleeper) { clearSleep(); return notice('Timer cancelled'); }
        const minutes = config().sleep;
        sleeper = {video:v,timer:setTimeout(() => {
          clearSleep();
          if (valid(v)) { v.pause(); show(v,notice('Sleep timer ended')); }
        },minutes*60000)};
        return card('◷','Sleep timer',minutes+' min · repeat to cancel');
      }
      case 'c': {
        if (rate?.kind === 'live') { stopRate(); return notice('Catch-up off'); }
        const range = liveWindow(v);
        if (!range) return notice('Live playback required');
        if (range.end-v.currentTime <= (range.bounded ? 1 : 2)) return notice('At live edge');
        temporaryRate(v,1.25,'live');
        return card('»','Catching up','1.25× until near live');
      }
      case 'v': case 'n': {
        const result = await bookmarks(v,{op:key === 'v' ? 'save' : 'next'});
        return result.error ? notice(result.error) : timeCard(v,key === 'v' ? 'Bookmark saved' : 'Bookmark');
      }
      case 't': return dim(v);
      case '=': case '-': return magnify(v,key === '=' ? 0.25 : -0.25);
      case 'r': resetZoom(); return notice('Original size');
    }
  }
  function markRewind(v) {
    const head = liveHeads.get(v);
    if (head) head.rewound = true;
  }
  return {run,bookmarks,stopRate,live,liveWindow,markRewind,handles:key => 'p b,.ycvnt=-r'.includes(key)};
}
