const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
let now = 50, writes = 0, handler, title;
const ranges = (...pairs) => ({length:pairs.length,start:i=>pairs[i][0],end:i=>pairs[i][1]});
class Video {
  duration = Infinity;
  isConnected = true;
  playbackRate = 1;
  seekable = ranges([0,1073741824]);
  buffered = ranges([20,52],[60,80]);
  get currentTime() { return now; }
  set currentTime(t) { writes++; now=t; }
  closest() { return null; }
}
const video = new Video();
const context = vm.createContext({
  HTMLVideoElement:Video,location:{hostname:'www.twitch.tv'},
  document:{querySelectorAll:()=>[video],addEventListener(){}},
  window:{addEventListener(type,fn){ if(type==='keydown') handler=fn; }},
  videoFeedback:{quietPlayer(){},visibleRect:()=>({width:640,height:360,area:230400}),
    notice:title=>({title}),timestamp:String,show:(_,msg)=>{title=msg.title;}}
});
for (const file of ['preferences.js','playback.js','content.js'])
  vm.runInContext(fs.readFileSync(__dirname+'/'+file,'utf8'),context);
const press = key => handler({key,composedPath:()=>[video],preventDefault(){},stopImmediatePropagation(){}});
async function test() {
  for (const key of ['d','l','End']) {
    await press(key);
    assert.equal(title,'Already live');
    assert.equal(writes,0);
  }
  await press('c');
  assert.equal(video.playbackRate,1);
  for (const [key,target] of [['j',40],['a',35],['d',40],['l',50],['a',45],['l',50],['j',40],['End',50]]) {
    await press(key);
    assert.equal(now,target);
  }
  await press('0');
  assert.equal(now,20.1);
  await press('a');
  assert.equal(title,'Earliest available footage');
  await press('9');
  assert.ok(now < 50 && now > 45);
  const previous = writes;
  now = 55;
  await press('d');
  video.buffered = ranges();
  await press('j');
  assert.equal(writes,previous);
  video.duration = 120;
  await press('d');
  assert.equal(now,60);
  console.log('PASS: live edge, buffer gaps, short jumps, earliest footage, empty range and Twitch VOD');
}
test().catch(error=>{ console.error(error); process.exitCode=1; });
