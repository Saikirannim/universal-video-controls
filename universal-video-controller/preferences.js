const preferences = (() => {
  // Action IDs are the original keys. An empty binding deliberately leaves a key free.
  const labels = {
    s:'Play / pause', k:'Play / pause (alternate)', a:'Back · first interval', d:'Forward · first interval',
    j:'Back · second interval', l:'Forward · second interval', end:'End / live edge',
    '[':'Slower', ']':'Faster', '\\':'Reset speed', arrowup:'Volume up', arrowdown:'Volume down',
    m:'Mute / unmute', f:'Fullscreen', p:'Picture in picture', ' ':'Hold for 2× · tap to play or pause',
    b:'Loop start / end / clear', ',':'Previous frame', '.':'Next frame', y:'Sleep timer',
    c:'Catch up to live', v:'Save bookmark', n:'Next bookmark', t:'Cinema mode',
    '=':'Zoom in', '-':'Zoom out', r:'Reset zoom'
  };
  const actions = [...Object.keys(labels), ...'0123456789'];
  const defaults = {
    enabled:true, short:5, long:10, mode:'detailed', position:'center', size:100,
    opacity:95, duration:1100, accent:'#ff9361', theme:'dark',
    smart:false, resume:false, sleep:30, fps:30,
    keys:Object.fromEntries(actions.map(key => [key,key]))
  };
  const names = {arrowup:'↑', arrowdown:'↓', arrowleft:'←', arrowright:'→', end:'End', home:'Home', ' ':'Space'};
  const display = key => names[key] || key.toUpperCase() || 'Off';
  const supported = key => key.length === 1 || Object.hasOwn(names,key);
  const siteKey = host => host ? 'site:' + host : 'global';
  function resolve(data, host) {
    const base = {...defaults, ...data.global};
    const site = host ? data[siteKey(host)] : null;
    const keys = {...defaults.keys, ...(site?.keys || base.keys)};
    // Keep earlier custom bindings when upgrading an existing profile.
    const saved = site?.keys || data.global?.keys || {};
    for (const id of actions) {
      if (!Object.hasOwn(saved,id) && Object.values(saved).includes(id)) keys[id] = '';
    }
    return {...base, ...site, keys, enabled:base.enabled && site?.enabled !== false};
  }
  // Embedded players follow the site shown in the address bar.
  function hostname() {
    const origins = location.ancestorOrigins;
    if (origins?.length) {
      try { return new URL(origins[origins.length - 1]).hostname; } catch {}
    }
    return location.hostname || '';
  }
  const host = hostname();
  const storage = globalThis.chrome?.storage;
  let current = storage ? {...defaults, enabled:false} : defaults;
  let bindings = new Map(actions.map(key => [key,key]));
  const listeners = new Set();
  function apply(data) {
    current = resolve(data, host);
    bindings = new Map(actions.filter(id => current.keys[id]).map(id => [current.keys[id], id]));
    listeners.forEach(fn => fn());
  }
  function action(event) {
    if (!current.enabled || event.defaultPrevented || event.isComposing || event.ctrlKey ||
        event.altKey || event.shiftKey || event.metaKey) return;
    return bindings.get(event.key.toLowerCase());
  }
  if (storage && location.protocol !== 'chrome-extension:') {
    const keys = ['global', siteKey(host)];
    let revision = 0;
    async function reload() {
      const request = ++revision;
      try {
        const data = await storage.local.get(keys);
        if (revision === request) apply(data);
      } catch {
        if (revision === request) apply({global:{enabled:false}});
      }
    }
    storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && keys.some(key => Object.hasOwn(changes,key))) reload();
    });
    reload();
  }
  return { defaults, labels, actions, display, supported, siteKey, resolve, action,
    get current() { return current; }, onChange(fn) { listeners.add(fn); } };
})();
