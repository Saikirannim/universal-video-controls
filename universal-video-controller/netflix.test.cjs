const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const scripts = require('./manifest.json').content_scripts;
assert.ok(scripts.find(s => s.js.includes('content.js')).exclude_matches.includes('*://*.netflix.com/*'));
assert.deepEqual(scripts.find(s => s.js.includes('netflix.js')).js, ['preferences.js','feedback.js','netflix.js']);

let handler, pending, title, buttons, time = 12, actions = 0;
const location = {pathname:'/watch/123'};
function action(command) {
  actions++;
  if (command === 'forward10' || command === 'ArrowRight') time += 10;
  else if (command === 'back10' || command === 'ArrowLeft') time -= 10;
  else if (command === 'play-pause' || command === ' ') video.paused = !video.paused;
  else if (command === 'volume') video.muted = !video.muted;
  else assert.fail(command);
}
const video = {
  isConnected:true, paused:false, muted:false, volume:1, duration:100,
  get currentTime() { return time; },
  set currentTime(value) { assert.fail('Direct HTML media seek'); },
  checkVisibility: () => true,
  getBoundingClientRect: () => ({left:0,top:0,right:600,bottom:400,width:600,height:400}),
  dispatchEvent(event) { if (event.type === 'keydown') action(event.key); }
};
const context = vm.createContext({
  location, performance, innerWidth:800, innerHeight:600,
  window: { addEventListener(type, fn) { handler = fn; } },
  document: {
    querySelectorAll: () => [video],
    querySelector: selector => buttons && { click: () => action(selector.split('control-')[1].split('"')[0]) }
  },
  setTimeout(fn) { pending = fn; }, clearTimeout() { pending = null; },
  KeyboardEvent: class { constructor(type, props) { Object.assign(this, props, {type}); } },
  report(video, message) { title = message.title; assert.ok(message.icon && message.subtitle); }
});
const run = file => vm.runInContext(fs.readFileSync(__dirname + '/' + file, 'utf8'), context);
run('preferences.js');
run('feedback.js');
vm.runInContext('videoFeedback.show = report', context);
run('netflix.js');
function press(key, extra = {}) {
  let handled = false;
  handler({key, composedPath: () => [], preventDefault() { handled = true; },
    stopImmediatePropagation() {}, ...extra});
  return handled;
}
for (buttons of [true,false]) {
  for (const [key, expected] of [['d','Forward 10s'],['a','Rewind 10s'],['l','Forward 10s'],
      ['j','Rewind 10s'],['s','Paused'],['k','Playing']]) {
    const before = actions;
    assert.equal(press(key), true);
    assert.equal(actions, before + 1);
    pending();
    assert.equal(title, expected);
  }
  assert.equal(press('m'), buttons);
  if (!buttons) video.muted = false;
  pending();
  assert.equal(title, buttons ? 'Muted' : 'Unmuted');
}
assert.equal(time, 12);
const offscreen = {...video, getBoundingClientRect: () => ({
  left:0, top:900, right:1200, bottom:1800, width:1200, height:900
})};
context.document.querySelectorAll = () => [offscreen];
assert.equal(press('d'), false);
context.document.querySelectorAll = () => [video];
for (const key of ['ArrowLeft','5','End',']']) assert.equal(press(key), false);
assert.equal(press('d', {ctrlKey:true}), false);
assert.equal(press('d', {composedPath: () => [{isContentEditable:true}]}), false);
location.pathname = '/browse';
assert.equal(press('k'), false);
console.log('Netflix native controls, hidden buttons and feedback passed');
