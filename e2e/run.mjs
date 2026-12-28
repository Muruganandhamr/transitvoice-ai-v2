// Browser tests: the real screens, a scripted microphone, and an accessibility scan.
//   npm run build && npm run preview     (in one terminal)
//   cd e2e && npm install && npm test    (in another; uses the Chrome already on your computer)
// Kept in its own folder so the app and its Docker image need no extra packages.
// The microphone is scripted: this tests everything after speech-to-text, not speech-to-text itself.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const URL_ = process.env.APP_URL || 'http://localhost:3000';
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const FIXED = 'near=adyar&time=08:30&day=wed';
const FAKE_MIC = `
  window.__heard = []; window.__said = []; window.__starts = 0;
  class SR { start() { window.__starts++; const s = window.__heard.shift(); if (!s) return;
      if (s.error) return setTimeout(() => this.onerror?.({ error: s.error }), 30);
      const make = (t, c, f) => { const r = [{ transcript: t, confidence: c }]; r.isFinal = f; return { results: [r] }; };
      setTimeout(() => this.onresult?.(make(s.text.slice(0, 12), 0, false)), 60);
      setTimeout(() => { this.onresult?.(make(s.text, s.confidence ?? 0.9, true)); this.onend?.(); }, 250); }
    abort() {} }
  for (const k of ['SpeechRecognition', 'webkitSpeechRecognition']) Object.defineProperty(window, k, { value: SR, configurable: true });
  speechSynthesis.speak = u => { window.__said.push(u.text); window.__u = u; if (!window.__slow) setTimeout(() => u.onend?.(), 40); };
  const cancel = speechSynthesis.cancel.bind(speechSynthesis);
  speechSynthesis.cancel = () => { cancel(); const u = window.__u; window.__u = null; if (u) setTimeout(() => u.onend?.(), 0); };`;

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
let failed = 0;
async function test(name, fn, { query = FIXED, width = 390, height = 844, init = FAKE_MIC, prefs, clock } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  if (clock) await page.clock.install({ time: new Date(clock === true ? '2026-12-23T03:00:00Z' : clock) });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  if (init) await page.addInitScript(init);
  if (prefs) await page.addInitScript(p => localStorage.getItem('transitvoice.v1') || localStorage.setItem('transitvoice.v1', JSON.stringify({ prefs: p })), prefs);
  const app = {
    page,
    say: async (...items) => { await page.evaluate(q => window.__heard.push(...q), items.map(x => (typeof x === 'string' ? { text: x } : x))); await page.click('.mic'); await page.waitForTimeout(900); },
    type: async q => { await page.click('.dock-side >> nth=0'); await page.fill('.type-form input', q); await page.keyboard.press('Enter'); await page.waitForTimeout(250); },
    trip: async () => (await page.innerText('.u-trip')).replace(/\s+/g, ' ').trim(),
    said: () => page.evaluate(() => window.__said.at(-1))
  };
  try {
    await page.goto(`${URL_}/?${query}`); await page.waitForSelector('.mic');
    await fn(app); assert.deepEqual(errors, []);
    console.log('ok   ', name);
  } catch (e) { failed++; console.log('FAIL ', name, '\n      ', String(e.message).split('\n').slice(0, 8).join('\n       ')); }
  await ctx.close();
}

await test('voice: question to answer, with scheduled time and "not live"', async a => {
  await a.say('Next bus to T Nagar');
  assert.match(await a.trip(), /Adyar.*T\. Nagar/);
  assert.match(await a.page.innerText('.board'), /From\s+[\s\S]+?\d+:\d\d am\s+To\s+[\s\S]+?\d+:\d\d am/);
  assert.match(await a.page.innerText('.board'), /not live/i);
});
await test('voice: two stops, then "next stop"', async a => {
  await a.say('I want to go to Koyambedu first then I have to go to DLF');
  assert.match(await a.trip(), /Koyambedu.*DLF/);
  await a.say('next stop');
  assert.match(await a.trip(), /^Koyambedu.*DLF$/s);
});
await test('voice: "missed it, any other way" gives a different route', async a => {
  await a.say('Next bus to T Nagar'); const first = await a.page.innerText('.board-route');
  await a.say('Bus miss aayiduchu, vera route iruka'); assert.notEqual(await a.page.innerText('.board-route'), first);
});
await test('voice: interrupting a question opens the mic once, not twice', async a => {
  await a.page.evaluate(() => { window.__slow = true; });
  await a.say('Next bus to T Nagar');
  const before = await a.page.evaluate(() => window.__starts);
  await a.page.click('.mic'); await a.page.waitForTimeout(300);
  assert.equal(await a.page.evaluate(() => window.__starts), before + 1);
}, { query: 'time=08:30&day=wed' });
await test('voice: low confidence asks before answering', async a => {
  await a.say({ text: 'Next bus to Guindy', confidence: 0.4 }, 'yes');
  assert.ok((await a.page.evaluate(() => window.__said)).some(x => /Did you mean Guindy/.test(x)));
  assert.match(await a.trip(), /Guindy/);
});
await test('mic blocked: says so, and Type still works', async a => {
  await a.say({ error: 'not-allowed' }); assert.match(await a.page.innerText('.error'), /blocked/);
  await a.type('bus to Guindy'); assert.match(await a.trip(), /Guindy/);
});
await test('no internet for voice: explains, offers Try again', async a => {
  await a.say({ error: 'network' }); assert.match(await a.page.innerText('.error'), /internet/);
  await a.page.evaluate(() => window.__heard.push({ text: 'bus to Guindy' }));
  await a.page.click('text=Try again'); await a.page.waitForTimeout(700); assert.match(await a.trip(), /Guindy/);
});
await test('browser with no speech support: typing works', async a => {
  assert.match(await a.page.innerText('.error'), /not available/); await a.type('bus to Guindy'); assert.match(await a.trip(), /Guindy/);
}, { init: `for (const k of ['SpeechRecognition','webkitSpeechRecognition']) Object.defineProperty(window, k, { value: undefined, configurable: true });` });
await test('offline after loading: typed questions still answer', async a => {
  await a.page.context().setOffline(true); await a.type('bus to Guindy'); assert.match(await a.trip(), /Guindy/);
});
await test('read aloud off: nothing is spoken, turning it on reads the card', async a => {
  await a.type('bus to Guindy'); assert.equal(await a.page.evaluate(() => window.__said.length), 0);
  await assert.equal(await a.page.locator('.hear').count(), 0);
  await a.page.click('.board'); assert.equal(await a.page.evaluate(() => window.__said.length), 0);
  await a.page.click('.audio'); assert.equal(await a.page.evaluate(() => window.__said.length), 1);
  await a.page.click('.hear'); assert.equal(await a.page.evaluate(() => window.__said.length), 2);
}, { prefs: { muted: true } });
await test('route card audio: off stops mid-sentence and is remembered, on reads the card; none on the first screen', async a => {
  assert.equal(await a.page.locator('.audio').count(), 0);
  await a.page.evaluate(() => { window.__slow = true; });
  await a.type('bus to Guindy'); assert.equal(await a.page.getAttribute('.board .audio', 'aria-checked'), 'true');
  assert.equal(await a.page.locator('.live.speaking').count(), 1);
  await a.page.click('.audio'); assert.equal(await a.page.locator('.live.speaking').count(), 0);
  const n = await a.page.evaluate(() => window.__said.length);
  await a.type('bus to T Nagar'); assert.equal(await a.page.evaluate(() => window.__said.length), n);
  await a.page.reload(); await a.page.waitForSelector('.mic'); await a.type('bus to Guindy');
  assert.equal(await a.page.getAttribute('.board .audio', 'aria-checked'), 'false'); assert.equal(await a.page.evaluate(() => window.__said.length), 0);
  await a.page.click('.start-trip'); await a.page.waitForSelector('.nav'); assert.equal(await a.page.getAttribute('.nav-card .audio', 'aria-checked'), 'false');
  await a.page.click('.nav-card .audio'); assert.match(await a.said(), /Walk to|Wait at/);
});
await test('language: both choices visible, the one in use marked, tapping it again changes nothing', async a => {
  const on = () => a.page.innerText('.lang [aria-pressed="true"]');
  assert.equal(await a.page.locator('.lang button').count(), 2); assert.equal(await on(), 'English');
  await a.page.click('.lang button >> nth=0'); assert.equal(await on(), 'English');
  await a.page.click('.lang button >> nth=1'); assert.equal(await on(), 'தமிழ்'); assert.equal(await a.page.evaluate(() => document.documentElement.lang), 'ta');
  await a.page.click('.lang button >> nth=0'); assert.equal(await a.page.evaluate(() => document.documentElement.lang), 'en');
});
await test('timetable fails to load: error with a way to try again', async a => {
  await a.page.route('**/network.json', r => r.abort()); await a.page.goto(`${URL_}/?${FIXED}`);
  await a.page.waitForSelector('text=Try again', { timeout: 8000 });
});
await test('ride time passes: says "Likely left" and offers the next one', async a => {
  await a.type('bus to T Nagar'); const wait = parseInt(await a.page.innerText('.board-min'), 10);
  await a.page.clock.fastForward((wait + 4) * 60000); await a.page.waitForSelector('text=Likely left', { timeout: 4000 });
  await a.page.click('text=Show the next one'); await a.page.waitForTimeout(300);
  assert.match(await a.page.innerText('.board-min'), /\d+ min|Due/i);
}, { init: null, query: 'near=adyar', clock: true });
await test('keyboard: sheet traps Tab, Escape closes and returns focus', async a => {
  await a.page.focus('.origin-pill'); await a.page.keyboard.press('Enter');
  for (let i = 0; i < 25; i++) { await a.page.keyboard.press('Tab'); assert.ok(await a.page.evaluate(() => Boolean(document.activeElement.closest('.sheet')))); }
  await a.page.keyboard.press('Escape'); assert.ok(await a.page.evaluate(() => document.activeElement.classList.contains('origin-pill')));
});

// ---------- the guided trip ----------
const kicker = a => a.page.innerText('.nav-kicker');
const main = a => a.page.click('.nav-main').then(() => a.page.waitForTimeout(150));
await test('guide: location refused, the whole trip works by tapping, and Back undoes a wrong tap', async a => {
  await a.type('how do I go to T Nagar'); await a.page.click('.start-trip'); await a.page.waitForSelector('.nav');
  assert.match(await kicker(a), /Walk/); assert.match(await a.said(), /let's go\. Walk to/i);
  await main(a); assert.match(await kicker(a), /Wait/);
  await main(a); assert.match(await kicker(a), /On the way/); assert.match(await a.page.innerText('.nav-gps'), /Location is off/);
  await a.page.click('text=Back one step'); assert.match(await kicker(a), /Wait/);
  for (let i = 0; i < 8 && await a.page.locator('.nav-gps').count(); i++) await main(a);
  assert.match(await a.page.innerText('.nav-title'), /arrived/); await main(a);
  assert.equal(await a.page.locator('.nav').count(), 0);
  // Done goes to the first screen, starting from the place just reached.
  assert.equal(await a.page.locator('.home h1').count(), 1); assert.equal(await a.page.locator('.board').count(), 0);
  assert.match(await a.page.innerText('.origin-pill'), /T\. Nagar/);
});
await test('guide: GPS alone takes a pretend rider from door to stop, and says when to get down', async a => {
  await a.type('next bus to T Nagar'); await a.page.click('.start-trip');
  await a.page.waitForFunction(() => /arrived/.test(document.querySelector('.nav-title')?.innerText || ''), null, { timeout: 120000 });
  const said = await a.page.evaluate(() => window.__said.join('\n'));
  for (const x of [/Wait at/, /It looks like you're on/, /Your stop is here: .* Get down when it stops/, /You have reached/]) assert.match(said, x);
}, { query: `${FIXED}&sim=60` });
await test('guide: questions during the trip are answered; a new place asks before ending it', async a => {
  await a.say('next bus to T Nagar', 'start'); await a.page.click('.mic'); await a.page.waitForSelector('.nav');
  await a.page.waitForTimeout(500);
  await a.say('where do I get down'); assert.match(await a.said(), /Get down at/);
  await a.say("I'm on the bus"); assert.match(await kicker(a), /On the way/);
  await a.say('how many stops'); assert.match(await a.said(), /stops? to go/);
  await a.say('next bus to Guindy'); await a.page.waitForSelector('.sheet'); await a.page.click('.sheet >> text=Keep going');
  assert.equal(await a.page.locator('.nav').count(), 1);
  await a.say('next bus to Guindy', 'yes'); assert.match(await a.trip(), /Guindy/);
});
await test('practice link says it is practice and uses the time now unless a time is set', async a => {
  assert.match(await a.page.innerText('.banner'), /Practice trip\. It moves by itself, 20 times faster/);
  assert.doesNotMatch(await a.page.innerText('.banner'), /not the time now/);
  await a.type('next bus to T Nagar'); assert.match(await a.page.innerText('.trip'), /From[\s\S]+?2:\d\d/);
  await a.page.click('.banner button'); await a.page.waitForSelector('.home'); assert.equal(await a.page.locator('.banner').count(), 0);
}, { query: 'near=adyar&sim=20', clock: '2026-12-23T08:30:00Z' }); // 2 pm in Chennai
await test('a fixed time is labelled, and "Use time now" goes back to the real clock', async a => {
  assert.match(await a.page.innerText('.banner'), /Showing 8:30 am times, not the time now/);
  await a.page.click('text=Use time now'); await a.type('next bus to T Nagar');
  assert.match(await a.page.innerText('.trip'), /From[\s\S]+?2:\d\d/);
}, { clock: '2026-12-23T08:30:00Z' });
await test('guide: a reload in the middle offers to continue the trip', async a => {
  await a.type('next bus to T Nagar'); await a.page.click('.start-trip'); await main(a); await main(a);
  await a.page.reload(); await a.page.click('text=Continue >> nth=-1'); assert.match(await kicker(a), /On the way/);
});
await test('guide: real browser location moves the walk on to the wait', async a => {
  await a.page.context().grantPermissions(['geolocation']);
  await a.page.context().setGeolocation({ latitude: 13.02, longitude: 80.2565, accuracy: 20 });
  await a.type('next bus to T Nagar'); await a.page.click('.start-trip'); await a.page.waitForSelector('text=Following you by GPS');
  const to = await a.page.getAttribute('.nav a.btn', 'href'); const [lat, lng] = to.split('destination=')[1].split(',').map(Number);
  await a.page.context().setGeolocation({ latitude: lat, longitude: lng, accuracy: 20 });
  await a.page.waitForFunction(() => /Wait/.test(document.querySelector('.nav-kicker').innerText), null, { timeout: 8000 });
});

// Every main screen, in both languages and text sizes, on small phones to desktop.
for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1280, 800]])
  for (const voice of ['en', 'ta']) for (const textSize of ['large', 'xl'])
    await test(`layout and accessibility: ${width}px, ${voice}, ${textSize}`, async a => {
      const check = async where => {
        const over = await a.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(over <= 0, `${where}: ${over}px wider than the screen`);
        const small = await a.page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetParent && (b.offsetHeight < 44 || b.offsetWidth < 44)).map(b => `${b.className} ${b.offsetWidth}x${b.offsetHeight}`));
        assert.deepEqual(small, [], `${where}: buttons too small to tap`);
        await a.page.evaluate(AXE);
        const v = await a.page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }).then(r => r.violations.map(x => `${x.id}: ${x.nodes.slice(0, 3).map(n => n.target.join(' ')).join(', ')}`)));
        assert.deepEqual(v, [], where);
      };
      await check('home'); await a.type('go to Koyambedu first then DLF'); await check('two stops');
      await a.type('how do I go to Avadi'); await check('trip with changes');
      await a.page.click('.start-trip'); await check('guide: walk'); await main(a); await check('guide: wait'); await main(a);
      await a.page.click('.nav-stops summary'); await check('guide: ride');
      await a.page.click('.dock-side >> nth=1'); await a.page.waitForTimeout(400); await a.page.click('.sheet .wide-btn >> nth=1');
      await a.page.click('.icon-btn'); await a.page.waitForTimeout(600); await check('settings');
    }, { width, height, prefs: { voice, textSize } });

await browser.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
