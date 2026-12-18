const $ = id => document.getElementById(id);
const { defaults, labels, actions, display, siteKey, resolve } = preferences;
const fields = Object.keys(defaults).filter(key => key !== 'keys');
const buttons = new Map();
const storage = chrome.storage.local;
let host = '', data, draft, recording, dirty = false;
$('version').textContent = 'v' + chrome.runtime.getManifest().version;

function status(text, error = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', error);
}

function stopRecording() {
  if (!recording) return;
  const button = buttons.get(recording);
  button.classList.remove('listening');
  button.textContent = display(draft.keys[recording]);
  recording = null;
}

for (const id of actions) {
  const label = labels[id] || 'Jump to ' + Number(id)*10 + '%';
  const row = document.createElement('div');
  row.className = 'row';
  row.textContent = label;
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', 'Change shortcut for ' + label);
  button.onclick = () => {
    stopRecording();
    recording = id;
    button.classList.add('listening');
    button.textContent = 'Press a key…';
  };
  button.onblur = stopRecording;
  buttons.set(id,button);
  row.append(button);
  $(labels[id] ? 'bindings' : 'digits').append(row);
}

document.addEventListener('keydown', event => {
  if (!recording || event.key === 'Tab') return;
  event.preventDefault();
  if (event.repeat) return;
  if (event.key === 'Escape') return stopRecording();
  const key = event.key.toLowerCase();
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
      (!preferences.supported(key) && !['backspace','delete'].includes(key))) {
    return status('Use one unmodified letter, number, symbol, arrow, Space, Home or End.', true);
  }
  draft.keys[recording] = ['backspace','delete'].includes(key) ? '' : key;
  stopRecording();
  changed();
});

function changed() {
  dirty = true;
  draw();
}

function draw() {
  const seen = new Map();
  let duplicate = '';
  for (const [id,button] of buttons) {
    const key = draft.keys[id];
    button.textContent = display(key);
    button.classList.remove('conflict');
    if (key && seen.has(key)) {
      duplicate = key;
      button.classList.add('conflict');
      seen.get(key).classList.add('conflict');
      if (/^\d$/.test(id)) $('digits').parentElement.open = true;
    }
    seen.set(key,button);
  }
  $('save').disabled = !!duplicate;
  status(duplicate ? display(duplicate) + ' is assigned twice. Change one binding.' :
    dirty ? 'Unsaved changes' : '', !!duplicate);
  for (const key of ['size','opacity','duration']) {
    document.querySelector('output[for="' + key + '"]').textContent =
      key === 'duration' ? (draft.duration / 1000).toFixed(1) + ' s' : draft[key] + '%';
  }
  $('sample').hidden = draft.mode === 'hidden';
  $('off').hidden = !$('sample').hidden;
  $('stage').style.alignItems = {top:'flex-start',center:'center',bottom:'flex-end'}[draft.position];
  $('sample').style.transform = 'scale(' + draft.size/100 + ')';
  $('sample').style.transformOrigin = draft.position;
  videoFeedback.renderCard($('sample'), { title:'Forward ' + (draft.short || 0) + 's',
    subtitle:'2:18 / 5:00', progress:0.46, icon:'↷' }, draft);
}

function loadDraft(value) {
  stopRecording();
  draft = structuredClone(value);
  for (const key of fields) {
    if (typeof defaults[key] === 'boolean') $(key).checked = draft[key];
    else $(key).value = draft[key];
  }
  draw();
}

for (const key of fields) {
  $(key).oninput = event => {
    const input = event.target;
    draft[key] = typeof defaults[key] === 'boolean' ? input.checked :
      typeof defaults[key] === 'number' ? input.valueAsNumber : input.value;
    changed();
  };
}

async function openProfile(next) {
  if (dirty && !confirm('Discard unsaved changes?')) {
    $('profile').value = host;
    return;
  }
  const stored = await storage.get(null);
  data = Object.fromEntries(Object.entries(stored).filter(([key]) => key === 'global' || key.startsWith('site:')));
  host = next;
  dirty = false;
  const hosts = new Set(Object.keys(data).filter(k => k.startsWith('site:')).map(k => k.slice(5)));
  if (host) hosts.add(host);
  $('profile').replaceChildren(new Option('All websites',''));
  for (const name of [...hosts].sort()) $('profile').add(new Option(name,name));
  $('profile').value = host;
  $('enabledLabel').textContent = host ? 'Enable on this website' : 'Enable shortcuts globally';
  $('hint').textContent = !host ? 'Turning this off pauses the extension on every site.' :
    (data.global?.enabled === false ? 'Global controls are off. ' : '') +
    'Unchanged settings follow your global defaults. Editing a key saves the full shortcut layout for this site.';
  $('reset').textContent = host ? 'Use global settings' : 'Restore defaults';
  history.replaceState(null,'',location.pathname + (host ? '?site=' + encodeURIComponent(host) : ''));
  loadDraft(host ? {...resolve(data,host),enabled:data[siteKey(host)]?.enabled !== false} : resolve(data,''));
}

$('reset').onclick = () => {
  dirty = true;
  loadDraft(host ? {...resolve(data,''),enabled:true} : defaults);
};
$('profile').onchange = () => openProfile($('profile').value);
$('add').onclick = () => $('dialog').showModal();
$('cancel').onclick = () => $('dialog').close();
$('address').oninput = () => $('address').setCustomValidity('');
$('newSite').onsubmit = event => {
  event.preventDefault();
  const input = $('address');
  try {
    const address = input.value.trim();
    const url = new URL(address.includes('://') ? address : 'https://' + address);
    if (!['http:','https:'].includes(url.protocol) || !url.hostname || url.hostname.includes('*')) throw Error();
    $('dialog').close();
    input.value = '';
    openProfile(url.hostname);
  } catch {
    input.setCustomValidity('Enter a valid website address.');
    input.reportValidity();
  }
};

$('settings').onsubmit = async event => {
  event.preventDefault();
  if ($('save').disabled) return;
  const key = siteKey(host);
  const base = host ? {...resolve(data,''), enabled:true} : defaults;
  // Storage can return object keys in a different order after a reload.
  const changes = Object.fromEntries(Object.entries(draft).filter(([name,value]) =>
    name === 'keys' ? actions.some(id => value[id] !== base.keys[id]) : value !== base[name]));
  try {
    const latest = await storage.get([key,'global']);
    if ([key,'global'].some(k => JSON.stringify(latest[k]) !== JSON.stringify(data[k]))) {
      return status('Settings changed elsewhere. Reload before saving.', true);
    }
    if (Object.keys(changes).length) await storage.set({[key]:changes});
    else await storage.remove(key);
    dirty = false;
    await openProfile(host);
    status('Saved');
  } catch {
    status('Could not save. Try again.', true);
  }
};
window.addEventListener('beforeunload',event => {
  if (dirty) { event.preventDefault(); event.returnValue = true; }
});
openProfile(new URLSearchParams(location.search).get('site') || '');
$('clearData').onclick = async () => {
  if (!confirm('Delete all saved bookmarks and playback positions on this device?')) return;
  const stored = await storage.get(null);
  await storage.remove(Object.keys(stored).filter(key => /^(marks|resume):/.test(key)));
  status('Saved video data cleared');
};
