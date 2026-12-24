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
  if (clock) await page.clock.install({ time: new Date('2026-12-23T03:00:00Z') });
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
  assert.match(await a.page.innerText('.board'), /Scheduled \d+:\d\d · arrives \d+:\d\d\sam/);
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
await test('read aloud off: nothing is spoken, "hear again" still speaks', async a => {
  await a.type('bus to Guindy'); assert.equal(await a.page.evaluate(() => window.__said.length), 0);
  await a.page.click('.board-replay'); assert.equal(await a.page.evaluate(() => window.__said.length), 1);
}, { prefs: { muted: true } });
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
      await a.page.click('.icon-btn'); await a.page.waitForTimeout(600); await check('settings');
    }, { width, height, prefs: { voice, textSize } });

await browser.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
