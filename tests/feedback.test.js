// One test per point in the December 2026 tester feedback (v3.1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadNetwork, directOptions, km } from '../src/lib/network.js';
import { buildPlaceIndex, parseUtterance, norm } from '../src/lib/parser.js';
import { respond, initialState, chooseWay, bestHearing } from '../src/lib/dialog.js';
import { ridesOf, longestWait, otherWays } from '../src/lib/ways.js';
import { legFare, tripFare, rideKm } from '../src/lib/fares.js';

const net = loadNetwork(JSON.parse(readFileSync(new URL('../public/data/network.json', import.meta.url))));
const index = buildPlaceIndex(net);
const ctx = (h, m = 0, weekday = 1) => ({ net, index, nowMin: h * 60 + m, weekday });
const ask = (from, q, c = ctx(10), confidence = 1) => respond(initialState(from), { text: q, confidence }, c);
const kinds = o => o.legs.map(l => l.mode).join('>');

test('1. Anna Nagar to Thirumayilai offers metro to Central, walk to Park Town, train', () => {
  const { reply } = ask('p:anna-nagar', 'how do I go to Thirumayilai station');
  assert.ok(reply.card.options.length >= 2);
  assert.ok(reply.card.options.some(o => kinds(o) === 'metro>train'), JSON.stringify(reply.card.options.map(kinds)));
  const rail = ask('p:anna-nagar', 'Thirumayilai station by train').reply.card;
  assert.match(rail.legs.map(l => l.to).join(' | '), /Central.*\| .*Park Town.* \| Thirumayilai/i);
  for (const h of [8, 14, 18]) assert.ok(ask('p:anna-nagar', 'how do I go to Thirumayilai station', ctx(h, 30)).reply.card.options.some(o => kinds(o) === 'metro>train'), `${h}:30`);
});

test('2. Teynampet: the ways an English speech engine writes it', () => {
  for (const x of ['Teynampet', 'tenampet', 'ten am pet', 'Dina pet', 'tenant pet', 'ten and pet', 'Daynampet']) assert.equal(ask('p:adyar', `next bus to ${x}`).reply.understood?.to, 'Teynampet', x);
  // The right name is often the engine's second guess.
  assert.equal(bestHearing(['next bus to den ampere', 'next bus to Teynampet'], index), 'next bus to Teynampet');
  assert.equal(bestHearing(['next bus to Guindy', 'next bus to Teynampet'], index), 'next bus to Guindy');
  assert.equal(bestHearing(['next bus to den ampere'], index), 'next bus to den ampere');
});

test('3. other ways carry time and fare, mark quickest and cheapest, and can be picked', () => {
  const a = ask('p:guindy', 'how do I go to Tambaram');
  const { card } = a.reply;
  assert.ok(card.cost.min > 0 && card.total > 0 && card.options.length);
  for (const o of card.options) assert.ok(o.cost.min > 0 && o.total > 0 && o.arriveAt);
  assert.ok([card, ...card.options].some(x => x.tag === 'fastest'));
  assert.equal([card, ...card.options].filter(x => x.tag === 'fastest').length, 1);
  const o = card.options.at(-1), b = chooseWay(a.state, o.n, ctx(10));
  assert.equal(b.reply.card.arriveAt, o.arriveAt);
  assert.equal(b.reply.card.cost.min, o.cost.min);
  assert.equal(b.reply.understood.to, 'Tambaram');
  assert.ok(b.state.trip, 'the picked way can be started as a guided trip');
  assert.equal(chooseWay(a.state, 9, ctx(10)), null);
});

test('4. a fare question gets a fare first', () => {
  for (const [q, re] of [['how much is the fare to Tambaram', /^The bus to Tambaram costs about ₹\d+/], ['train fare to Tambaram', /^The train to Tambaram station costs about ₹5, second class/],
    ['bus ticket price to Broadway', /^The bus to Broadway costs about ₹/], ['how much to Thiruvottiyur by bus', /₹\d+/]]) assert.match(ask('p:guindy', q).reply.speech, re, q);
  // With a change, and at an hour when nothing runs.
  assert.match(ask('p:anna-nagar', 'ticket price to Thirumayilai station').reply.speech, /costs about ₹\d+/);
  assert.match(ask('p:adyar', 'bus fare to DLF', ctx(1, 30)).reply.speech, /costs about ₹\d+/);
});

test('4b. fare rules: MTC stages, train slabs, and one ticket across metro lines', () => {
  const bus = net.patterns.find(p => p.mode === 'bus' && p.s.length > 30), pi = net.patterns.indexOf(bus);
  const f = j => legFare(net, { p: bus, pi, i: 0, j });
  assert.deepEqual(f(1), { min: 5, max: 11 });
  let last = 0;
  for (let j = 1; j < bus.s.length; j++) { const x = f(j).min; assert.ok(x >= last && x <= 24); last = x; }
  const train = net.patterns.find(p => p.mode === 'train' && rideKm(net, p, 0, p.s.length - 1) > 25);
  assert.equal(legFare(net, { p: train, i: 0, j: train.s.length - 1 }).min, rideKm(net, train, 0, train.s.length - 1) > 45 ? 15 : 10);
  assert.equal(tripFare(net, [{ mode: 'walk' }])?.min, 0);
});

test('5. travel questions that are not routes get an answer, or an honest "I don\'t have that"', () => {
  const said = q => ask('p:adyar', q).reply.speech;
  assert.match(said('does the metro run on Sunday'), /On Sundays, the metro runs from about 4:\d\d am to 1[01]:\d\d pm/);
  assert.match(said('when does the metro close'), /to 1[01]:\d\d pm/);
  assert.match(said('is there a bus at night'), /very few overnight/);
  assert.match(said('do women travel free'), /free on ordinary, express and deluxe/);
  assert.match(said('is there a lift at Guindy metro'), /don't have facts about station facilities/);
  assert.match(said('what time is it'), /10:00 am/);
  for (const q of ['does the metro run on Sunday', 'can I take a cycle on the metro', 'why is the bus red', 'is the bus crowded']) assert.doesNotMatch(said(q), /I don't know a place/, q);
  // A question with a place in it is still a trip.
  for (const q of ['is there a bus to Guindy', 'does any bus go to T Nagar', 'can I go to Guindy by metro', 'which bus goes to Velachery', 'what is the way to Egmore']) assert.ok(ask('p:adyar', q).reply.card?.options, q);
});

test('6. Thambu Chetty Street: said as Thambi Chetty, with or without "street"', () => {
  for (const q of ['Thambi Chetty bus stop', 'Thambu Chetty', 'bus to Thambi Chetty Street', 'next bus to Thambu Chetty Street']) assert.equal(ask('p:adyar', q).reply.understood?.to, 'Thambu Chetty Street', q);
});

test('7. Kasimedu has no metro station: says so and names the real one', () => {
  assert.match(ask('p:chennai-central', 'metro to Kasimedu').reply.speech, /Get off at Tondiarpet, about 600 metres from Kasimedu/);
  for (const from of ['p:adyar', 'p:anna-nagar']) assert.match(ask(from, 'metro to Kasimedu').reply.speech, /^Kasimedu has no metro station\. The nearest is Tondiarpet/, from);
  assert.notEqual(ask('p:adyar', 'how do I go to Kasimedu').reply.card.mode, 'metro');
  assert.match(ask('s:chennai-beach-station', 'next metro to Tambaram').reply.speech, /^Tambaram has no metro station/);
});

test('8. bus stops, train stations and metro stations can be found by their own names', () => {
  // The ~20 that can't are too generic to be a place on their own ("Church", "Post Office", "1st Avenue").
  const missed = net.stops.filter(x => !parseUtterance(norm(`next bus to ${x.name}`), index, null).matches.length).map(x => x.name);
  assert.ok(missed.length <= 20, `${missed.length}: ${missed.join(', ')}`);
  for (const x of ['I.O.C', 'Y W C A', 'Ariyalur Bus Stop', 'T N Police Bus Stop']) assert.ok(!missed.includes(x), x);
});

test('9. full route: every stop of a bus, a metro line and a train, with the train number', () => {
  const b = ask('p:adyar', 'which stops does 47A go to').reply;
  assert.equal(b.card.kind, 'line');
  assert.equal(net.patterns[b.card.rides[0].pi].s.length, b.card.count);
  assert.ok(b.card.count > 20);
  assert.equal(ask('p:adyar', 'show all stations on the blue line').reply.card.mode, 'metro');
  const t = ask('p:guindy', 'next train to Tambaram').reply.card;
  assert.match(net.patterns[t.rides[0].pi].num, /^\d{4,5}$/);
  const plan = ask('p:anna-nagar', 'how do I go to Thirumayilai station').reply.card;
  assert.equal(plan.rides.length, plan.legs.filter(l => l.mode !== 'walk').length);
});

test('10. DLF at 11:45 pm: tomorrow\'s first ride, never a 290 minute trip', () => {
  for (const from of ['p:adyar', 'p:tambaram', 'p:t-nagar', 'p:anna-nagar', 'p:velachery']) for (const [h, m] of [[23, 0], [23, 45], [0, 30]]) {
    const { card, speech } = ask(from, 'how do I go to DLF', ctx(h, m)).reply;
    assert.ok(card.kind === 'night' ? card.first : card.total < 150, `${from} ${h}:${m} ${speech}`);
  }
  // Anywhere to anywhere, late: no answer hides hours of waiting between two rides.
  let seed = 11; const rnd = n => { seed = (seed * 16807) % 2147483647; return seed % n; };
  for (let k = 0; k < 120; k++) {
    const a = net.places[rnd(net.places.length)], b = net.places[rnd(net.places.length)];
    if (km(a, b) < 2) continue;
    const r = ask(a.ref, `how do I go to ${b.name}`, ctx(22 + rnd(2), rnd(60)));
    if (r.state.ways && r.reply.card?.options) for (const w of [r.state.ways.main, ...r.state.ways.ways]) assert.ok(!w.legs || longestWait(w) <= 45, `${a.name} > ${b.name}`);
  }
});

test('answers stay quick with the other ways worked out', () => {
  const t0 = performance.now(); let n = 0;
  for (const a of ['p:adyar', 'p:avadi', 'p:tambaram', 'p:t-nagar']) for (const b of ['Broadway', 'Porur', 'Egmore', 'Sholinganallur']) { ask(a, `how do I go to ${b}`); n++; }
  assert.ok((performance.now() - t0) / n < 400);
  assert.ok(typeof otherWays === 'function' && typeof ridesOf === 'function');
});

test('every metro pair names one real line: Blue, Green or Yellow, never "Green–Blue"', () => {
  const metro = net.stops.filter(s => s.mode === 'metro');
  const lines = { Blue: new Set(), Green: new Set(), Yellow: new Set() };
  for (const p of net.patterns) if (p.mode === 'metro' && p.alandur == null) for (const g of p.s) lines[p.label].add(g);
  const alandur = metro.find(s => /alandur/i.test(s.name)).i;
  let pairs = 0;
  for (const a of metro) for (const b of metro) {
    if (a === b) continue;
    for (const o of directOptions(net, { stops: [{ g: a.i, walk: 0 }] }, { stops: [{ g: b.i, walk: 0 }] }, 600, 1, { mode: 'metro' })) {
      pairs++;
      const both = lines[o.p.label].has(a.i) && lines[o.p.label].has(b.i);
      // The only rides that touch two lines are the direct Green Line trains between Koyambedu side and the Airport.
      assert.ok(both || (o.p.label === 'Green' && o.p.crosses && [a.i, b.i].some(g => lines.Green.has(g)) && [a.i, b.i].some(g => lines.Blue.has(g))), `${a.name} > ${b.name}: ${o.p.label}`);
      if (both) assert.ok(!o.p.crosses || a.i === alandur, `${a.name} > ${b.name}`);
    }
  }
  assert.ok(pairs > 800, String(pairs));
  const line = (from, q) => ask(from, q).reply.card;
  assert.deepEqual([line('s:ekkattuthangal-metro', 'metro to Airport').id, line('s:ekkattuthangal-metro', 'metro to Airport').stay], ['Green', true]);
  assert.match(ask('s:ekkattuthangal-metro', 'metro to Airport').reply.speech, /^The Green Line metro to Airport Metro/);
  assert.equal(line('s:guindy-metro', 'metro to Airport').id, 'Blue');
  assert.equal(line('s:alandur-metro', 'metro to Airport').id, 'Blue');
  assert.equal(line('s:guindy-metro', 'metro to Airport').stay, false);
  assert.equal(line('p:adyar', 'show all stations on the green line').count, 17);
});

test('an area trip ends near its middle, not at the first stop inside its edge', () => {
  const card = q => ask('p:adyar', q, ctx(8, 30, 2)).reply.card;
  const t = card('next bus to T Nagar'), a = card('next bus to Anna Nagar');
  // The same bus is right for both: 47A passes T. Nagar, then goes on to Anna Nagar. The stop and the time differ.
  assert.deepEqual([t.id, a.id], ['47A', '47A']);
  assert.notEqual(t.off, a.off);
  assert.notEqual(t.arriveAt, a.arriveAt);
  assert.match(t.off, /^T\. Nagar Bus Stand/);
  assert.notEqual(a.off, 'V.O.C Nagar');
  let trips = 0, early = 0;
  for (const b of net.places.filter(p => p.kind === 'area' && p.ref !== 'p:guindy')) {
    const c = ask('p:guindy', `how do I go to ${b.name}`).reply.card;
    if (!c?.rides) continue;
    trips++;
    const x = c.rides.at(-1), p = net.patterns[x.pi], d = k => km(net.stops[p.s[k]], b);
    for (let k = x.j + 1; k < p.s.length && p.o[k] - p.o[x.j] <= 8; k++) if (d(x.j) - d(k) > 0.7) { early++; break; }
  }
  assert.ok(trips > 100 && early / trips < 0.04, `${early} of ${trips} end early`);
});

test('"Cheapest is bus 47" is never said when the answer already costs the same', () => {
  for (const b of ['Anna Nagar', 'Egmore', 'Velachery', 'Avadi', 'Porur', 'Broadway', 'Koyambedu', 'Mylapore']) for (const from of ['p:adyar', 'p:guindy', 'p:tambaram']) {
    const { card, speech } = ask(from, `next bus to ${b}`).reply;
    const all = [card, ...(card?.options || [])];
    assert.ok(all.filter(x => x?.tag === 'cheapest').length <= 1, `${from} ${b}`);
    if (/Cheapest is/.test(speech)) assert.ok(Math.min(...card.options.map(o => o.cost?.min ?? 999)) < card.cost.min, `${from} ${b}: ${speech}`);
  }
});
