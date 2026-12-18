const $ = id => document.getElementById(id);
const storage = chrome.storage.local;
const version = chrome.runtime.getManifest().version;
$('version').textContent = 'v' + version;
$('options').onclick = () => chrome.runtime.openOptionsPage();

function render(config, netflix) {
  const main = document.querySelector('main');
  main.replaceChildren();
  function section(title, rows, parent = main) {
    if (title) {
      const heading = document.createElement('h2');
      heading.textContent = title;
      parent.append(heading);
    }
    const list = document.createElement('ul');
    for (const [label, ids] of rows) {
      const row = document.createElement('li');
      row.textContent = label;
      const group = document.createElement('span');
      group.className = 'keys';
      for (const id of ids) {
        const key = document.createElement('kbd');
        key.textContent = id === 'range' ? '0–9' : preferences.display(config.keys[id]);
        group.append(key);
      }
      row.append(group);
      list.append(row);
    }
    parent.append(list);
  }
  const tools = $('tools');
  tools.replaceChildren();
  $('library').querySelector('form').hidden = netflix;
  if (!netflix) {
    section('Watch',[['Picture in picture','p'],['Hold for 2× · tap to toggle',' '],['Cinema mode','t'],
      ['Zoom in / out / reset','=-r'],['Sleep timer · ' + config.sleep + ' min','y']],tools);
    section('Review',[['Loop start / end / clear','b'],['Previous / next frame',',.'],
      ['Save / next bookmark','vn'],['Catch up to live','c']],tools);
    const tip = document.createElement('p');
    tip.textContent = 'Press the timer or catch-up key again to cancel. Escape clears cinema mode and zoom.';
    tools.append(tip);
  } else tools.textContent = 'Netflix uses its own player. Only the playback shortcuts are available.';
  const playback = [['Play / pause','sk'], ['Back / forward ' + (netflix ? 10 : config.short) + 's','ad'],
    ['Back / forward ' + (netflix ? 10 : config.long) + 's','jl']];
  const digits = [...'0123456789'];
  const custom = digits.some(id => config.keys[id] !== id);
  if (!netflix) {
    if (!custom) playback.push(['Jump to 0–90%',['range']]);
    playback.push(['Jump to end / live',['end']]);
  }
  section('Playback',playback);
  if (!netflix) {
    if (custom) {
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = 'Percentage jumps';
      details.append(summary);
      section('',digits.map(id => [Number(id)*10 + '%',[id]]),details);
      main.append(details);
    }
    section('Speed',[['Slower / faster by 0.25×','[]'],['Reset to 1×','\\']]);
  }
  section('Sound & display',[['Volume up / down',['arrowup','arrowdown']],['Mute / unmute','m'],['Toggle fullscreen','f']]);
}

async function init() {
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  const host = /^https?:/.test(tab.url) ? new URL(tab.url).hostname : '';
  const key = preferences.siteKey(host);
  const netflix = /(^|\.)netflix\.com$/.test(host);
  const markRequest = async (op,index) => {
    $('info').textContent = '';
    $('marks').replaceChildren();
    if (netflix) { $('info').textContent = 'Bookmarks are unavailable on Netflix.'; return; }
    try {
      const result = await chrome.tabs.sendMessage(tab.id,{type:'bookmarks',op,index,note:$('note').value},{frameId:0});
      if (result.error) { $('info').textContent = result.error; return; }
      if (op === 'save') $('note').value = '';
      $('info').textContent = result.marks.length ? 'Select a time to jump back.' : 'Save a moment to revisit it here.';
      for (const [i,mark] of result.marks.entries()) {
        const row = document.createElement('li');
        const jump = document.createElement('button');
        const remove = document.createElement('button');
        jump.textContent = Math.floor(mark.time/60) + ':' + String(Math.floor(mark.time%60)).padStart(2,'0') + '  ' + mark.note;
        jump.onclick = () => markRequest('jump',i);
        remove.textContent = 'Delete';
        remove.onclick = () => markRequest('delete',i);
        row.append(jump,remove);
        $('marks').append(row);
      }
    } catch { $('info').textContent = 'Open a video in the main page first.'; }
  };
  $('add').onsubmit = event => { event.preventDefault(); markRequest('save'); };
  const tabs = document.querySelectorAll('nav button');
  for (const button of tabs) button.onclick = () => {
    for (const item of tabs) {
      item.classList.toggle('selected',item === button);
      $(item.dataset.panel).hidden = item !== button;
    }
    if (button.dataset.panel === 'library') markRequest('list');
  };
  const toggle = $('enabled');
  $('site').hidden = !host;
  $('hostname').textContent = host;
  $('customize').onclick = () => chrome.tabs.create({url:chrome.runtime.getURL('settings.html?site=' + encodeURIComponent(host))});
  const data = await storage.get(['global',key]);
  let site = data[key] || {};
  let state = 'Refresh tab or check site access';
  function update() {
    const config = preferences.resolve(data,host);
    toggle.checked = config.enabled;
    toggle.disabled = data.global?.enabled === false;
    $('status').textContent = toggle.disabled ? 'Disabled globally' : config.enabled ? state : 'Disabled on this site';
    render(config,netflix);
  }
  toggle.onchange = async () => {
    toggle.disabled = true;
    const next = {...site};
    if (toggle.checked) delete next.enabled;
    else next.enabled = false;
    try {
      if (Object.keys(next).length) await storage.set({[key]:next});
      else await storage.remove(key);
      site = data[key] = next;
      update();
    } catch {
      update();
      $('status').textContent = 'Could not save setting';
    }
  };
  update();
  try {
    const response = await chrome.tabs.sendMessage(tab.id,'player-status',{frameId:0});
    state = response.version !== version ? 'Refresh tab to load v' + version :
      response.playable ? 'Video detected' : 'No video in main frame';
    update();
  } catch { /* Restricted pages cannot receive content scripts. */ }
}
init().catch(() => { $('status').textContent = 'Settings unavailable'; });
