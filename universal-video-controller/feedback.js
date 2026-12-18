const videoFeedback = (() => {
  let feedback, panel, timer, frame;

  // Only quiet the focused player surface. Keep focus on buttons, sliders and fields visible.
  let restoreFocus;
  function quietPlayer(node) {
    if (!node?.matches?.('video, #movie_player, .html5-video-player, .video-js, .mejs__container, .mejs-container, .plyr, .vjs-player, [data-a-target="video-player"], .watch-video--player-view')) return;
    if (node.matches('button, input, a, [role="button"], [role="slider"]')) return;
    restoreFocus?.();
    const prior = node.style.getPropertyValue('outline-style');
    const priority = node.style.getPropertyPriority('outline-style');
    node.style.setProperty('outline-style','none','important');
    restoreFocus = () => {
      if (node.style.outlineStyle === 'none') node.style.setProperty('outline-style',prior,priority);
      node.removeEventListener('blur',restoreFocus);
      restoreFocus = null;
    };
    node.addEventListener('blur',restoreFocus);
  }
  if (typeof window !== 'undefined' && location.protocol !== 'chrome-extension:') {
    window.addEventListener('keydown', e => {
      if (e.key === 'Tab') restoreFocus?.();
    },true);
    window.addEventListener('focusin', e => {
      const node = e.composedPath()[0];
      if (preferences.current.enabled && !node.matches?.(':focus-visible')) quietPlayer(node);
    },true);
    preferences.onChange(() => restoreFocus?.());
  }

  function timestamp(seconds) {
    if (!Number.isFinite(seconds)) return 'Live';
    const total = Math.round(seconds);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total / 60) % 60;
    const pad = n => String(n).padStart(2, '0');
    return (hours ? hours + ':' + pad(minutes) : minutes) + ':' + pad(total % 60);
  }

  function visibleRect(video) {
    const rect = video.getBoundingClientRect();
    const left = Math.max(0, rect.left), right = Math.min(innerWidth, rect.right);
    const top = Math.max(0, rect.top), bottom = Math.min(innerHeight, rect.bottom);
    if (left >= right || top >= bottom) return null;
    if (!video.checkVisibility({opacityProperty: true, visibilityProperty: true})) return null;
    return {left, right, top, bottom, area: (right - left) * (bottom - top),
      width: rect.width, height: rect.height};
  }

  function renderCard(panel, { title, subtitle, progress, icon }, settings) {
    const minimal = settings.mode === 'minimal';
    const light = settings.theme === 'light';
    panel.style.cssText = `
      background:${light ? '#f7faff' : '#19191c'};color:${light ? '#101b30' : 'white'};
      border:1px solid #8796ac55;border-radius:18px;padding:${minimal ? '9px 12px' : '14px 16px'};
      opacity:${settings.opacity/100};box-shadow:0 4px 18px #0004;font:600 16px/1.3 system-ui;
      font-variant-numeric:tabular-nums;overflow-wrap:anywhere;
    `;
    // Build with DOM methods so pages enforcing Trusted Types can display the card.
    function append(parent, tag, css) {
      const node = document.createElement(tag);
      node.style.cssText = css;
      parent.append(node);
      return node;
    }
    panel.replaceChildren();
    const row = append(panel, 'div', 'display:flex;align-items:center;gap:12px;text-align:left');
    const badge = append(row, 'span', 'display:grid;place-items:center;width:36px;height:36px;flex:none;border-radius:12px;font-size:21px');
    const text = append(row, 'div', '');
    append(text, 'strong', 'display:block;font-size:16px').textContent = title;
    const detail = append(text, 'small', 'font-size:12px;font-weight:500');
    detail.textContent = subtitle;
    detail.hidden = minimal;
    detail.style.color = light ? '#41516a' : '#ccc9c6';
    const track = append(panel, 'div', 'margin-top:12px;height:4px;background:#444448;border-radius:4px;overflow:hidden');
    const bar = append(track, 'div', 'height:100%');
    badge.textContent = icon;
    badge.style.background = settings.accent;
    const [r,g,b] = [1,3,5].map(i => parseInt(settings.accent.slice(i,i+2),16));
    badge.style.color = r*0.299 + g*0.587 + b*0.114 > 145 ? '#101b30' : 'white';
    track.hidden = minimal || !Number.isFinite(progress);
    bar.style.background = settings.accent;
    bar.style.width = Math.min(1, Math.max(0, progress || 0)) * 100 + '%';
  }

  function hide() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    feedback?.remove();
  }

  function show(video, message) {
    hide();
    const settings = preferences.current;
    if (!settings.enabled || settings.mode === 'hidden') return;
    if (!feedback) {
      feedback = document.createElement('div');
      panel = document.createElement('div');
      feedback.attachShadow({mode: 'open'}).append(panel);
      // The top layer keeps transformed player ancestors from shifting fixed coordinates.
      feedback.popover = 'manual';
      feedback.style.cssText = `
        all: initial; position: fixed; inset: auto; margin: 0; pointer-events: none;
        transform: translate(-50%, -50%); box-sizing: border-box;
        width: 222px; overflow: visible;
      `;
    }
    renderCard(panel, message, settings);
    document.documentElement.appendChild(feedback);
    feedback.showPopover();

    function position() {
      const rect = visibleRect(video);
      if (!rect) return hide();
      const { left, right, top, bottom } = rect;
      if (right - left < 100 || bottom - top < 60) return hide();
      const width = right - left, height = bottom - top;
      feedback.style.maxWidth = width - 12 + 'px';
      const scale = Math.min(settings.size/100, (width-12)/feedback.offsetWidth, (height-12)/feedback.offsetHeight);
      feedback.style.transform = 'translate(-50%, -50%) scale(' + scale + ')';
      const margin = Math.min(height / 2, feedback.offsetHeight * scale / 2 + 18);
      feedback.style.left = (left + right) / 2 + 'px';
      feedback.style.top = (settings.position === 'top' ? top + margin :
        settings.position === 'bottom' ? bottom - margin : (top + bottom) / 2) + 'px';
      frame = requestAnimationFrame(position);
    }
    timer = setTimeout(hide, settings.duration);
    position();
  }


  function playback(video) {
    return { icon: video.paused ? 'Ⅱ' : '▶', title: video.paused ? 'Paused' : 'Playing',
      subtitle: 'Playback · ' + timestamp(video.currentTime || 0) };
  }

  function sound(video, muteKey) {
    const percent = Math.round(video.volume * 100) + '%';
    return { icon: video.muted ? '×' : '♪', title: video.muted ? 'Muted' : muteKey ? 'Unmuted' : 'Volume ' + percent,
      subtitle: muteKey || video.muted ? 'Volume · ' + percent : 'Audio', progress: video.muted ? 0 : video.volume };
  }

  function fullscreen() {
    return { icon: '⛶', title: document.fullscreenElement ? 'Fullscreen' : 'Windowed', subtitle: 'Display' };
  }

  function notice(title) {
    return { icon: 'i', title, subtitle: 'Video Controls' };
  }
  preferences.onChange(hide);
  return { show, timestamp, playback, sound, fullscreen, notice, visibleRect, renderCard, quietPlayer };
})();
