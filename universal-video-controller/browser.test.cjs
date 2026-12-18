// Run with Playwright installed and a Chromium build supporting unpacked extensions.
const { chromium } = require(process.env.PLAYWRIGHT_PACKAGE || 'playwright');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const id = createHash('sha256').update(__dirname).digest('hex').slice(0,32)
  .replace(/./g, c => String.fromCharCode(97 + parseInt(c,16)));
const base = 'chrome-extension://' + id + '/';

async function test() {
  const context = await chromium.launchPersistentContext('', {
    channel:'chromium', headless:true, viewport:{width:1160,height:880},
    args:['--disable-extensions-except=' + __dirname,'--load-extension=' + __dirname]
  });
  try {
    const errors = [];
    context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
    context.setDefaultTimeout(5000);
    await context.route('https://*.example.test/**', route => route.fulfill({
      contentType:'text/html',body:'<input><video style="display:block;width:600px;height:340px"></video>' +
        (route.request().url().endsWith('/embed') ? '<iframe src="https://player.example.test/" width="700" height="430"></iframe>' : '')
    }));
    const video = await context.newPage();
    await video.goto('https://watch.example.test/');
    const settings = await context.newPage();
    await settings.goto(base + 'settings.html');
    await settings.waitForSelector('#bindings button');
    const key = settings.locator('#bindings button').first();
    // Poll from Node because extension pages prohibit eval-based wait predicates.
    async function until(page, check) {
      for (let attempt = 0; attempt < 50; attempt++) {
        if (await page.evaluate(check)) return;
        await page.waitForTimeout(80);
      }
      throw Error('Timed out: ' + check + ' (' + await page.innerText('#status') + ')');
    }
    const save = async () => {
      await settings.click('#save');
      await until(settings,() => document.querySelector('#status').textContent === 'Saved');
    };
    const press = async (page, key) => {
      await page.keyboard.press(key);
      await page.waitForTimeout(100);
    };
    const muted = page => page.locator('video').evaluate(v => v.muted);
    await press(video,'m');
    assert.equal(await muted(video),true);
    await key.click();
    await settings.keyboard.press('m');
    assert.equal(await settings.isDisabled('#save'),true);
    await key.click();
    await settings.keyboard.press('Backspace');
    assert.equal(await key.innerText(),'Off');
    await settings.getByRole('button',{name:'Change shortcut for Mute / unmute'}).click();
    await settings.keyboard.press('x');
    await settings.fill('#short','0');
    assert.equal(await settings.locator('#short').evaluate(el => el.validity.valid),false);
    await settings.fill('#short','12');
    await settings.fill('#long','45');
    await settings.selectOption('#position','bottom');
    await settings.selectOption('#theme','light');
    await settings.selectOption('#mode','minimal');
    await settings.locator('#duration').press('Home');
    await save();
    await settings.reload();
    await until(settings,() => document.querySelector('#short').value === '12');
    assert.equal(await key.innerText(),'Off');
    await press(video,'m');
    assert.equal(await muted(video),true);
    await press(video,'x');
    assert.equal(await muted(video),false);
    const card = video.locator('div:popover-open');
    assert.equal(await card.locator('strong').innerText(),'Unmuted');
    assert.equal(await card.locator('small').isVisible(),false);
    assert.ok((await card.boundingBox()).y > 225);
    await card.waitFor({state:'detached',timeout:900});
    await video.locator('input').focus();
    await press(video,'x');
    assert.equal(await muted(video),false);
    await video.locator('input').evaluate(el => el.blur());
    // Use a silent local WAV so the isolated content script sees a real media timeline.
    const loadMedia = async (page = video) => page.locator('video').evaluate(async v => {
      const samples = 8000 * 90;
      const wav = new DataView(new ArrayBuffer(44 + samples));
      const tag = (offset, value) => [...value].forEach((c,i) => wav.setUint8(offset+i,c.charCodeAt(0)));
      tag(0,'RIFF'); tag(8,'WAVEfmt '); tag(36,'data');
      for (const [offset,value] of [[4,36+samples],[16,16],[24,8000],[28,8000],[40,samples]])
        wav.setUint32(offset,value,true);
      for (const [offset,value] of [[20,1],[22,1],[32,1],[34,8]]) wav.setUint16(offset,value,true);
      new Uint8Array(wav.buffer,44).fill(128);
      v.src = URL.createObjectURL(new Blob([wav], {type:'audio/wav'}));
      await new Promise((resolve,reject) => { v.onloadedmetadata = resolve; v.onerror = reject; });
    });
    await loadMedia();
    for (const [key, target] of [['d',12],['l',57],['a',45],['j',0]]) {
      await press(video,key);
      assert.equal(await video.locator('video').evaluate(v => v.currentTime),target);
    }
    const media = video.locator('video');
    const time = () => media.evaluate(v => v.currentTime);
    await press(video,'d');
    await press(video,'v');
    await press(video,'d');
    await press(video,'n');
    assert.equal(await time(),12);
    await press(video,'b');
    await press(video,'d');
    await press(video,'b');
    assert.equal(await time(),12);
    await press(video,'b');
    await press(video,'.');
    assert.ok(Math.abs(await time()-12-1/30)<0.001);
    await press(video,',');
    await video.keyboard.down('Space');
    await video.waitForTimeout(430);
    assert.equal(await media.evaluate(v => v.playbackRate),2);
    await video.keyboard.up('Space');
    assert.equal(await media.evaluate(v => v.playbackRate),1);
    await press(video,'=');
    assert.equal(await media.evaluate(v => v.style.scale),'1.25');
    await press(video,'t');
    await press(video,'Escape');
    assert.equal(await media.evaluate(v => v.style.scale),'');
    await press(video,'y');
    assert.equal(await card.locator('strong').innerText(),'Sleep timer');
    await press(video,'y');
    assert.equal(await card.locator('strong').innerText(),'Timer cancelled');
    await settings.click('#resume');
    await save();
    await video.waitForTimeout(150);
    await press(video,'k');
    await video.waitForTimeout(250);
    await press(video,'k');
    await video.waitForTimeout(150);
    await video.reload();
    await loadMedia();
    await video.waitForTimeout(150);
    await press(video,'k');
    await until(video,() => document.querySelector('video').currentTime > 10);
    await press(video,'k');
    await settings.click('#resume');
    await save();
    await settings.click('#add');
    await settings.fill('#address','https://watch.example.test/any-path');
    await settings.click('#newSite .primary');
    await until(settings,() => document.querySelector('#profile').value === 'watch.example.test');
    await settings.selectOption('#mode','hidden');
    await settings.getByRole('button',{name:'Change shortcut for Mute / unmute'}).click();
    await settings.keyboard.press('z');
    await save();
    await press(video,'x');
    assert.equal(await muted(video),false);
    await press(video,'z');
    assert.equal(await muted(video),true);
    assert.equal(await card.count(),0);
    const other = await context.newPage();
    await other.goto('https://other.example.test/');
    await other.waitForTimeout(150);
    await press(other,'x');
    assert.equal(await muted(other),true);
    assert.equal(await other.locator('div:popover-open').count(),1);
    const popup = await context.newPage();
    await video.bringToFront();
    await popup.goto(base + 'popup.html');
    await popup.waitForSelector('#site');
    assert.equal(await popup.innerText('#hostname'),'watch.example.test');
    assert.equal(await popup.getByText('Buy me a coffee').getAttribute('href'),'https://buymeacoffee.com/mainuser');
    assert.equal(await popup.getByText('Rate this extension').getAttribute('href'),
      'https://chromewebstore.google.com/detail/universal-video-controls/ejjlofmioefodnodednjdjebfihimfch/reviews');
    assert.match(await popup.innerText('main'),/12s/);
    assert.match(await popup.innerText('main'),/45s/);
    assert.match(await popup.innerText('main'),/Z/);
    assert.ok(await popup.evaluate(() => document.body.offsetHeight <= 600));
    await popup.click('[data-panel=library]');
    await popup.waitForSelector('#marks button');
    await popup.fill('#note','Study point');
    await popup.click('#add button');
    await popup.waitForSelector('text=Study point');
    await popup.click('#marks li:last-child button:last-child');
    await until(popup,() => document.querySelectorAll('#marks li').length === 1);
    await popup.click('[data-panel=main]');
    await popup.click('#enabled');
    await until(popup,() => !document.querySelector('#enabled').disabled);
    await press(video,'z');
    assert.equal(await muted(video),true);
    await video.goto('https://watch.example.test/embed');
    const frame = video.frames()[1];
    await frame.locator('video').click();
    await press(video,'z');
    assert.equal(await muted(frame),false);
    await popup.click('#enabled');
    await until(popup,() => !document.querySelector('#enabled').disabled);
    await video.waitForTimeout(120);
    await press(video,'z');
    assert.equal(await muted(frame),true);
    await settings.reload();
    await until(settings,() => document.querySelector('#mode').value === 'hidden');
    await settings.click('#reset');
    await save();
    assert.equal(await settings.inputValue('#mode'),'minimal');
    await press(video,'x');
    assert.equal(await muted(frame),false);
    await settings.selectOption('#profile','');
    await until(settings,() => location.search === '');
    await settings.click('#enabled');
    await save();
    await press(other,'x');
    assert.equal(await muted(other),true);
    await settings.click('#reset');
    await save();
    assert.equal(await settings.inputValue('#short'),'5');
    settings.once('dialog', dialog => dialog.accept());
    await settings.click('#clearData');
    await until(settings,() => document.querySelector('#status').textContent === 'Saved video data cleared');
    assert.equal(await settings.evaluate(async () => Object.keys(await chrome.storage.local.get(null))
      .some(key => /^(marks|resume):/.test(key))),false);
    // Intercept these paths locally to exercise the manifest's site routing.
    const fixture = await context.newPage();
    await fixture.route('**/*',route => route.fulfill({
      contentType:'text/html',
      body:'<video width="240" height="120"></video><button data-uia="control-forward10" onclick="this.textContent=1">0</button>'
    }));
    await fixture.goto('https://www.twitch.tv/test');
    await fixture.waitForTimeout(160);
    await press(fixture,'m');
    assert.equal(await muted(fixture),true);
    await loadMedia(fixture);
    await fixture.evaluate(async () => {
      const video = document.querySelector('video');
      await video.play();
      const toggle = document.createElement('button');
      toggle.dataset.aTarget = 'player-play-pause-button';
      toggle.dataset.count = '0';
      toggle.onclick = () => {
        toggle.dataset.count = String(Number(toggle.dataset.count)+1);
        setTimeout(() => video.paused ? video.play() : video.pause(),60);
      };
      document.body.append(toggle);
    });
    const toggle = fixture.locator('[data-a-target="player-play-pause-button"]');
    const heading = fixture.locator('div:popover-open strong');
    for (const [key,expected,count] of [['k','Paused','1'],['s','Playing','2'],['Space','Paused','3']]) {
      await press(fixture,key);
      await fixture.waitForTimeout(190);
      assert.equal(await toggle.getAttribute('data-count'),count);
      assert.equal(await heading.innerText(),expected);
    }
    await toggle.evaluate(el => el.remove());
    await press(fixture,'k');
    await press(fixture,'k');
    assert.equal(await heading.innerText(),'Paused');
    assert.equal(await fixture.locator('video').evaluate(v=>v.paused),true);
    await fixture.goto('https://www.netflix.com/watch/123');
    await fixture.waitForTimeout(160);
    await press(fixture,'d');
    assert.equal(await fixture.innerText('button'),'1');
    await press(fixture,']');
    assert.equal(await fixture.locator('video').evaluate(v => v.playbackRate),1);
    if (process.env.UVC_PREVIEW) await settings.screenshot({path:process.env.UVC_PREVIEW});
    // tests.html loads its own scripts. Run it without the unpacked content scripts.
    const isolated = await chromium.launch({channel:'chromium'});
    try {
      const tests = await isolated.newPage();
      tests.on('pageerror', error => errors.push(error.message));
      await tests.goto(pathToFileURL(__dirname + '/tests.html').href);
      await tests.waitForTimeout(4300);
      assert.equal(await tests.innerText('#results'),'PASS',errors.join(', '));
    } finally {
      await isolated.close();
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: popup, profiles, persistence, conflicts, remapping, overlay, iframe, toggles, reset and player regressions');
  } finally {
    await context.close();
  }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
