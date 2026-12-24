// The trip guide, tested with made-up riders on the real Chennai network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadNetwork, resolve, planTrip, directOptions } from '../src/lib/network.js';
import { buildPlaceIndex, norm } from '../src/lib/parser.js';
import { fromTamil, hasTamil } from '../src/lib/tamil.js';
import { respond, initialState } from '../src/lib/dialog.js';
import { startJourney, update, act, replan, step, legNow, progress, command, usable, ridesHere, reachAt } from '../src/lib/journey.js';
import { simulate } from '../src/lib/location.js';
import { navSpeech } from '../src/lib/navtext.js';

const net = loadNetwork(JSON.parse(readFileSync(new URL('../public/data/network.json', import.meta.url))));
const index = buildPlaceIndex(net);
const WED = 2;
const begin = (a, b, now = 510, opts = {}) => {
  const trip = planTrip(net, resolve(net, a), resolve(net, b), now, WED, opts);
  return trip && startJourney(net, trip, a, b, now, WED);
};
const near = g => ({ lat: net.stops[g].lat + 0.003, lng: net.stops[g].lng });
// Runs the pretend rider to the end. `noise`: GPS error in metres. `blind(step)`: true = no GPS now.
function ride(j, { now = 510, noise = 0, blind = () => false, dt = 0.25, max = 300 } = {}) {
  let at = near(j.legs[0].from), log = [], seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  for (let t = 0; t < max && step(j).type !== 'done'; t += dt) {
    now += dt;
    at = simulate(net, j, now, at, dt);
    const pos = blind(j) ? null : { ...at, lat: at.lat + rnd() * noise / 111200, lng: at.lng + rnd() * noise / 108100, acc: 15 + noise };
    const out = update(net, j, { now, pos }); j = out.j;
    for (const e of out.events) log.push({ ...e, now, left: step(j).type === 'ride' ? progress(net, j, now).left : null });
  }
  return { j, now, log, types: log.map(e => e.type) };
}

test('guide: a direct bus trip runs itself from the walk to "arrived"', () => {
  const r = ride(begin('p:adyar', 'p:t-nagar'));
  assert.equal(step(r.j).type, 'done', r.types.join());
  assert.equal(r.types.filter(x => x === 'getOff').length, r.j.legs.length);
  assert.ok(r.types.indexOf('atStop') < r.types.indexOf('boarded') && r.types.indexOf('boarded') < r.types.indexOf('getOff'));
  assert.equal(r.types.at(-1), 'arrived');
});

test('guide: 60 trips across the city, with 40 m GPS error, all arrive and never miss a "get down"', () => {
  const ids = net.places.map(p => p.ref), bad = [];
  let done = 0;
  for (let n = 0; n < 60; n++) {
    const a = ids[(n * 37) % ids.length], b = ids[(n * 53 + 11) % ids.length];
    if (a === b) continue;
    const j = begin(a, b);
    if (!j) continue;
    const r = ride(j, { noise: 40 });
    if (step(r.j).type !== 'done' || r.types.filter(x => x === 'getOff').length !== r.j.legs.length || r.types.includes('offRoute') || r.types.includes('passed')) bad.push(`${a}>${b}: ${r.types.join()}`);
    else done++;
  }
  assert.deepEqual(bad, []);
  assert.ok(done > 50, `${done} trips`);
});

test('guide: the alert before the stop comes with one stop to go', () => {
  const r = ride(begin('p:adyar', 'p:koyambedu'));
  for (const e of r.log.filter(x => x.type === 'next')) assert.ok(e.left <= 1);
  assert.ok(r.log.filter(x => x.type === 'ready').every(e => e.left === 2));
});

test('guide: underground with no GPS it counts by the timetable, says so, and never says "get down here"', () => {
  let j = begin('p:guindy', 'p:chennai-central', 510, { mode: 'metro' });
  const r = ride(j, { blind: x => step(x).type === 'ride', max: 90 });
  assert.equal(step(r.j).type, 'ride');
  assert.ok(!r.types.includes('getOff') && r.types.includes('due'));
  const said = r.log.find(e => e.type === 'next');
  assert.equal(said.live, false);
  assert.match(navSpeech(net, r.j, said, { now: r.now }), /timetable.*Check the stop name/);
  assert.notEqual(step(act(net, r.j, 'next', r.now).j).type, 'ride'); // the rider says when
});

test('guide: location off, the whole trip works by tapping', () => {
  let j = begin('p:avadi', 'p:mylapore'), taps = 0;
  while (step(j).type !== 'done' && taps < 20) { j = act(net, j, 'next', 510 + taps * 5).j; taps++; }
  assert.equal(step(j).type, 'done');
  assert.equal(taps, j.steps.length - 1);
  assert.equal(step(act(net, act(net, begin('p:adyar', 'p:t-nagar'), 'next', 510).j, 'back', 511).j).type, 'walk');
});

test('guide: standing still in traffic does not move the count when GPS works', () => {
  let j = begin('p:adyar', 'p:t-nagar'); j = act(net, act(net, j, 'next', 511).j, 'board', 512).j;
  const s = net.stops[legNow(j).from], start = progress(net, j, 512).left;
  let events = [];
  for (let t = 512; t < 540; t += 0.5) { const o = update(net, j, { now: t, pos: { lat: s.lat, lng: s.lng, acc: 20, speed: 0 } }); j = o.j; events.push(...o.events); }
  assert.equal(progress(net, j, 540).left, start);
  assert.deepEqual(events, []);
});

test('guide: carried past the stop, it says so', () => {
  const j0 = ride(begin('p:adyar', 'p:t-nagar'), { max: 0 }).j;
  let j = act(net, act(net, j0, 'next', 511).j, 'board', 512).j;
  const l = legNow(j), end = net.stops[l.to];
  j = act(net, j, 'here', 520, l.j - 1).j;
  const types = [];
  for (let n = 0; n <= 14; n++) { const o = update(net, j, { now: 520 + n * 0.15, pos: { lat: end.lat + (n - 2) * 0.0006, lng: end.lng, acc: 10, speed: 8 } }); j = o.j; types.push(...o.events.map(e => e.type)); }
  assert.ok(types.includes('getOff') && types.includes('passed'), types.join());
});

test('guide: a bus going the wrong way is noticed', () => {
  let j = act(net, act(net, begin('p:adyar', 'p:t-nagar'), 'next', 511).j, 'board', 512).j;
  const s = net.stops[legNow(j).from], types = [];
  for (let n = 1; n < 30; n++) { const o = update(net, j, { now: 512 + n * 0.25, pos: { lat: s.lat - n * 0.001, lng: s.lng, acc: 10, speed: 8 } }); j = o.j; types.push(...o.events.map(e => e.type)); }
  assert.equal(types.filter(x => x === 'offRoute').length, 1);
  assert.ok(replan(net, j, 520));
});

test('guide: when the planned bus is well past its time, the next one takes its place', () => {
  let j = act(net, begin('p:adyar', 'p:t-nagar'), 'next', 511).j;
  const was = legNow(j).dep, now = was + 5, out = update(net, j, { now });
  assert.equal(out.events[0]?.type, 'late');
  assert.ok(legNow(out.j).dep >= now - 0.5);
});

test('guide: any other bus that goes there can be taken, and its own stops are counted', () => {
  const j = act(net, begin('p:adyar', 'p:t-nagar'), 'next', 511).j;
  const other = ridesHere(net, j, 511).find(o => o.p.label !== legNow(j).label);
  assert.ok(other);
  const k = act(net, j, 'board', other.dep, other).j;
  assert.equal(legNow(k).label, other.p.label); assert.equal(step(k).type, 'ride');
});

test('guide: far from the first stop, it offers a plan from where the phone is', () => {
  const j = begin('p:adyar', 'p:t-nagar'), tb = net.placeById.get('tambaram');
  const o = update(net, j, { now: 511, pos: { lat: tb.lat, lng: tb.lng, acc: 20, speed: 0 } });
  assert.equal(o.events[0].type, 'far');
  const n = replan(net, o.j, 511);
  assert.ok(n && n.to.ref === 'p:t-nagar' && n.legs[0].from !== j.legs[0].from);
});

test('guide: a poor fix (over 250 m) is ignored', () => {
  const j = begin('p:adyar', 'p:t-nagar'), s = net.stops[j.legs[0].from];
  assert.equal(update(net, j, { now: 511, pos: { lat: s.lat, lng: s.lng, acc: 900 } }).j.fix, null);
});

test('guide: a trip over midnight keeps its clock, and a saved trip expires', () => {
  const j = begin('p:adyar', 'p:t-nagar', 1300);
  assert.ok(j);
  const late = { ...j, startedAt: 1430 };
  assert.ok(usable(net, late, 10)); assert.ok(!usable(net, late, 400));
  assert.ok(!usable(net, { ...j, built: '2020-01-01' }, 1301)); assert.ok(!usable(net, null, 1301));
  assert.ok(usable(net, JSON.parse(JSON.stringify(j)), 1301)); // survives being saved
  assert.ok(reachAt(net, j, 1301) > 1301);
});

test('guide: what riders say on the way, in English, Tanglish and Tamil', () => {
  for (const [text, want] of [["I'm on the bus", 'onNow'], ['I got on', 'onNow'], ['yeriten eriten', 'onNow'], ['ஏறிட்டேன்', 'onNow'], ['I got down', 'offNow'], ['iranga iragiten irangiten', 'offNow'], ['இறங்கிட்டேன்', 'offNow'],
    ['where do I get down', 'getOffAt'], ['enga iranganum', 'getOffAt'], ['எங்கே இறங்கணும்', 'getOffAt'], ['how many stops', 'status'], ['evlo stops iruku', 'status'], ['எத்தனை ஸ்டாப் இருக்கு', 'status'],
    ["the bus didn't come", 'missed'], ['bus varala', 'missed'], ['பஸ் வரல', 'missed'], ['I missed the bus', 'missed'], ['say again', 'again'], ['மீண்டும் சொல்லு', 'again'],
    ['end trip', 'end'], ['stop', 'end'], ['பயணத்தை முடி', 'end'], ["I'm at the stop", 'atStop'], ['next bus to Guindy', null]])
    assert.equal(command(norm(hasTamil(text) ? fromTamil(text) : text), text), want, text);
});

test('dialog: "start" hands over the trip on screen; without one it asks where to', () => {
  const ctx = { net, index, nowMin: 510, weekday: WED };
  const say = (s, text) => respond(s, { text }, ctx);
  assert.equal(say(initialState('p:adyar'), 'start').reply.ask, 'destination');
  for (const q of ['next bus to T Nagar', 'how do I go to Avadi', 'cheapest way to Guindy']) {
    const a = say(initialState('p:adyar'), q);
    assert.ok(a.state.trip?.legs.length, q);
    for (const go of ['start', "let's go", 'guide me', 'polaam', 'போகலாம்', 'வழி காட்டு']) assert.equal(say(a.state, go).reply.start, true, go);
    assert.ok(say(a.state, 'is it live').state.trip, 'a follow-up keeps the trip');
    assert.ok(startJourney(net, a.state.trip, 'p:adyar', a.state.slots.destination, 510, WED).legs.length);
  }
  assert.equal(say(initialState('p:adyar'), 'bus to T Nagar tomorrow morning').state.trip, null);
  assert.equal(say(say(initialState('p:adyar'), 'bus to T Nagar').state, 'bus to Bangalore').reply.start, undefined);
});

test('speech: no line ever tells someone to get off while it is moving; Tamil has every line', () => {
  let j = act(net, act(net, begin('p:adyar', 'p:t-nagar'), 'next', 511).j, 'board', 512).j;
  const old = legNow(j);
  for (const type of ['start', 'step', 'status', 'atStop', 'getOffAt', 'boarded', 'ready', 'next', 'due', 'getOff', 'arrived', 'passed', 'offRoute', 'late', 'notYet', 'replanned', 'noWay', 'confirmEnd', 'help'])
    for (const lang of ['en', 'ta']) {
      const s = navSpeech(net, j, { type, g: old.to, old, live: true }, { lang, now: 512 });
      assert.ok(s && !/undefined|null|NaN/.test(s), `${lang} ${type}: ${s}`);
    }
  assert.match(navSpeech(net, j, { type: 'getOff' }, { now: 512 }), /when it stops/);
});
