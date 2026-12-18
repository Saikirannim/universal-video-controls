const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const events = {};
let now = 0, seconds, expire, hidden, pip = false;
const doc = {
  pictureInPictureEnabled:true,
  addEventListener(name,fn){ events[name] = fn; },
  async exitPictureInPicture(){ doc.pictureInPictureElement = null; pip = false; }
};
class Player {
  currentTime = 50;
  duration = 120;
  isConnected = true;
  paused = false;
  playbackRate = 1;
  closest(){return null;}
  pause(){this.paused = true;}
  async requestPictureInPicture(){doc.pictureInPictureElement = this; pip = true;}
}
const video = new Player();
const config = {enabled:true,smart:true,sleep:15,resume:false,keys:{' ':' '}};
const env = vm.createContext({
  HTMLVideoElement:Player,document:doc,window:{addEventListener(){}},
  videoFeedback:{show(){},timestamp:String,notice:title=>({title})},
  preferences:{current:config,onChange(fn){hidden=fn;}},
  Date:{now:()=>now},setTimeout(fn,ms){seconds=ms/1000;expire=fn;return 1;},
  clearTimeout(id){if(id)expire=null;}
});
vm.runInContext(fs.readFileSync(__dirname+'/playback.js','utf8'),env);
const tools = env.createPlaybackTools(()=>video);
async function test() {
  const event = {target:video};
  events.pause(event);
  now += 31000;
  events.play(event);
  assert.equal(video.currentTime,45);
  events.pause(event);
  now += 31000;
  video.currentTime = 60;
  events.play(event);
  assert.equal(video.currentTime,60);
  await tools.run(video,'y');
  assert.equal(seconds,900);
  expire();
  assert.equal(video.paused,true);
  await tools.run(video,'p');
  assert.equal(pip,true);
  await tools.run(video,'p');
  assert.equal(pip,false);
  await tools.run(video,'b');
  video.currentTime = 70;
  await tools.run(video,'b');
  video.currentTime = 70.1;
  events.timeupdate(event);
  assert.equal(video.currentTime,60);
  await tools.run(video,'y');
  hidden();
  assert.equal(expire,null);
  video.currentTime = 71;
  events.timeupdate(event);
  assert.equal(video.currentTime,71);
  console.log('PASS: smart rewind, explicit seek, sleep expiry, PiP requests, loop repeat and cleanup');
}
test().catch(err=>{console.error(err);process.exitCode=1;});
