import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadNetwork, resolve, directOptions, planTrip, nearestStop, earliestDep, clock } from '../src/lib/network.js';
import { buildPlaceIndex, findPlaces, parseUtterance, detectIntent, pkey } from '../src/lib/parser.js';
import { checkNetwork, dropMisplacedStops } from '../scripts/check-network.mjs';
import { respond, initialState, onSilence, changeOrigin } from '../src/lib/dialog.js';

const net = loadNetwork(JSON.parse(readFileSync(new URL('../public/data/network.json', import.meta.url))));
const index = buildPlaceIndex(net);
const WED = 2;
const at = (h, m = 0) => ({ net, index, nowMin: h * 60 + m, weekday: WED });
const MORNING = at(8, 30);
const say = (s, text, ctx = MORNING, confidence = 1) => respond(s, { text, confidence }, ctx);
const ref = q => findPlaces(q, index).matches[0]?.refs.map(r => r.ref);

// ---------- network ----------
test('network covers all of Chennai: thousands of stops, every metro line, suburban rail', () => {
  assert.ok(net.stops.length > 2500);
  assert.ok(net.stops.filter(s => s.mode === 'metro').length >= 35);
  assert.ok(net.stops.filter(s => s.mode === 'train').length >= 90);
  assert.ok(net.places.length > 150);
});

test('departures are never in the past, including trips that run past midnight', () => {
  const p = net.patterns.find(x => x.mode === 'bus' && x.t.length > 20);
  for (let m = 0; m < 1440; m += 37) {
    const d = earliestDep(net, p, 0, m, WED);
    if (d != null) assert.ok(d >= m, `${d} < ${m}`);
  }
});

test('return trips work: T. Nagar to Adyar and Adyar to T. Nagar both have direct buses', () => {
  const tn = resolve(net, 'p:t-nagar'), ad = resolve(net, 'p:adyar');
  assert.ok(directOptions(net, ad, tn, 510, WED).length > 0);
  assert.ok(directOptions(net, tn, ad, 510, WED).length > 0);
});

test('trip planner: every leg starts after the previous one ends', () => {
  for (const [a, b] of [['p:anna-nagar', 'p:velachery'], ['p:sholinganallur', 'p:koyambedu'], ['p:avadi', 'p:mylapore']]) {
    const trip = planTrip(net, resolve(net, a), resolve(net, b), 510, WED);
    assert.ok(trip, `${a} -> ${b}`);
    let t = 510;
    for (const l of trip.legs) {
      if (l.mode === 'walk') { t += l.minutes; continue; }
      assert.ok(l.dep >= t - 0.01 && l.arr > l.dep, `${a} -> ${b}: leg ${l.label} at ${clock(l.dep)}`);
      t = l.arr;
    }
  }
});

// ---------- places ----------
test('everyday spellings of the same place resolve to one area', () => {
  for (const q of ['T Nagar', 'Thyagaraya Nagar', 't. nagar', 'tnagar', 'Pondy Bazaar']) assert.deepEqual(ref(q), ['p:t-nagar'], q);
  for (const q of ['Thiruvanmiyur', 'Tiruvanmiyur']) assert.deepEqual(ref(q), ['p:thiruvanmiyur'], q);
  for (const q of ['Nungambakkam', 'Nungambakam']) assert.deepEqual(ref(q), ['p:nungambakkam'], q);
  assert.equal(pkey('Velachery'), pkey('Velacheri'));
});

test('landmarks are understood', () => {
  assert.deepEqual(ref('Kathipara'), ['p:kathipara-junction']);
  assert.deepEqual(ref('Saravana Stores'), ['p:saravana-stores-t-nagar']);
  assert.deepEqual(ref('airport'), ['p:chennai-airport']);
});

test('Anna Nagar is never mistaken for T. Nagar', () => {
  assert.deepEqual(ref('Anna Nagar'), ['p:anna-nagar']);
  const r = say(initialState('p:adyar'), 'next bus to Anna Nagar');
  assert.doesNotMatch(r.reply.speech, /T\. Nagar/);
});

test('Tamil-English mix: destination and intent', () => {
  const p = parseUtterance('Guindy poga entha bus', index);
  assert.deepEqual(p.destination.refs.map(r => r.ref), ['p:guindy']);
  assert.equal(p.intent, 'next');
  assert.equal(detectIntent('which platform for the train to tambaram'), 'platform');
  assert.equal(detectIntent('when is the last bus to tambaram'), 'last');
});

// ---------- conversation ----------
test('full flow: ask, origin question, answer', () => {
  let r = say(initialState(), 'When is the next bus to T. Nagar?');
  assert.match(r.reply.speech, /Where are you now/);
  r = say(r.state, 'Adyar');
  // Two sentences at most: "Bus 19 to T. Nagar leaves X in 2 minutes. The next one is in 7 minutes."
  assert.match(r.reply.speech, /^Bus \S+ to T\. Nagar (leaves|arrives) [^]*? in \d+ minutes?\.( The next one is in \d+ minutes?\.)?$/);
});

test('a near-miss name is confirmed instead of answered', () => {
  let r = say(initialState('p:adyar'), 'next bus to Anna Nagr');
  assert.match(r.reply.speech, /Did you mean Anna Nagar\?/);
  r = say(r.state, 'yes');
  assert.match(r.reply.speech, /Anna Nagar/);
});

test('a place we do not know gets an honest answer, not "didn\'t catch"', () => {
  const r = say(initialState('p:adyar'), 'next bus to Xyzapuram');
  assert.match(r.reply.speech, /don't know a place called Xyzapuram/);
  assert.ok(r.reply.chips.length > 0);
});

test('asking for a bus where only a train is direct says so', () => {
  const r = say(initialState('s:chennai-beach-station'), 'next metro to Tambaram');
  assert.equal(r.reply.card.switched, 'metro');
  // Tambaram has no metro at any hour, so it doesn't say "right now".
  assert.match(r.reply.speech, /^Tambaram has no metro station\. The nearest is Airport/);
});

test('asking for a metro prefers the metro', () => {
  const r = say(initialState('p:guindy'), 'next metro to Airport');
  assert.equal(r.reply.card.mode, 'metro');
  assert.match(r.reply.speech, /Line metro|metro to/);
});

test('which platform: real platform number from the suburban timetable', () => {
  const r = say(initialState('p:guindy'), 'Which platform for the train to Tambaram?');
  assert.match(r.reply.speech, /Platform \d+ for the Tambaram train/);
});

test('last bus: says when the last one leaves', () => {
  const r = say(initialState('p:adyar'), 'When is the last bus to T. Nagar?', at(20, 0));
  assert.equal(r.reply.card.kind, 'last');
  assert.match(r.reply.speech, /The last bus \S+ to T\. Nagar leaves .* at \d+:\d\d pm/);
});

test('late at night: last one gone, first one tomorrow', () => {
  let r = say(initialState('p:besant-nagar'), 'next bus to Anna Nagar', at(23, 55));
  assert.equal(r.reply.card.kind, 'night');
  assert.match(r.reply.speech, /^No more buses to Anna Nagar tonight\. The first one tomorrow is bus \S+ at \d+:\d\d am/);
  r = say(initialState('p:besant-nagar'), 'next bus to Anna Nagar', at(0, 30));
  assert.match(r.reply.speech, /The first one is bus \S+ at \d+:\d\d am/); // after midnight it's today, not "tomorrow"
});

test('night buses count: a late trip is planned, not refused', () => {
  const r = say(initialState('p:adyar'), 'next bus to T Nagar', at(2, 30));
  assert.equal(r.reply.card.kind, 'plan');
});

test('alert me: scheduled from the real stop timings, worded as "about"', () => {
  let r = say(initialState('p:adyar'), 'next bus to T Nagar');
  r = say(r.state, 'Remind me when it is two stops away');
  assert.match(r.reply.speech, /about 2 stops away/);
});

test('low confidence: confirm, then yes continues', () => {
  let r = say(initialState('p:adyar'), 'next bus to t nagar', MORNING, 0.4);
  assert.match(r.reply.speech, /Did you mean T\. Nagar/);
  r = say(r.state, 'yes');
  assert.match(r.reply.speech, /T\. Nagar/);
});

test('correction: "No, I said Guindy" re-runs with the new place', () => {
  let r = say(initialState('p:adyar'), 'next bus to t nagar');
  r = say(r.state, 'No, I said Guindy');
  assert.match(r.reply.speech, /Guindy/);
});

test('same name in two parts of the city: asks which one, with an area to tell them apart', () => {
  let r = say(initialState('p:adyar'), 'next bus to Gandhi Nagar');
  assert.match(r.reply.speech, /Do you mean Gandhi Nagar near .+, or Gandhi Nagar near .+\?/);
  r = say(r.state, r.reply.choices[0]);
  assert.match(r.reply.speech, /Gandhi Nagar/);
});

test('two silences show the tap-button fallback', () => {
  let r = onSilence(initialState());
  assert.equal(r.reply.chips, undefined);
  r = onSilence(r.state);
  assert.equal(r.reply.chips.length, 8);
});

test('GPS: nearest stop is found, and a pre-filled origin skips "Where are you now?"', () => {
  const n = nearestStop(net, 13.0067, 80.2574);
  assert.ok(n.km < 0.5);
  const r = say(initialState(n.ref), 'When is the next bus to T. Nagar?');
  assert.match(r.reply.speech, /T\. Nagar/);
});

test('help and thanks get short, friendly replies', () => {
  assert.match(say(initialState(), 'what can I ask').reply.speech, /next bus to T\. Nagar/);
  assert.match(say(initialState(), 'nandri').reply.speech, /Safe journey/);
});

test('every answer carries a Tamil caption', () => {
  const r = say(initialState('p:adyar'), 'T. Nagar bus eppo varum?');
  assert.match(r.reply.ta, /தி\. நகர்/);
  assert.equal(r.reply.card.kind, 'next');
});

test('answer card lists other options; metro answers carry a fare', () => {
  const r = say(initialState('p:adyar'), 'next bus to T Nagar');
  assert.ok(Array.isArray(r.reply.card.options));
  const m = say(initialState('s:guindy-metro'), 'next metro to Airport');
  assert.ok(m.reply.card.fare > 0);
});

test('answers are fast enough to feel instant', () => {
  const t = performance.now();
  for (const q of ['next bus to Velachery', 'how do I go to Avadi', 'next train to Central']) say(initialState('p:adyar'), q);
  assert.ok((performance.now() - t) / 3 < 400);
});

// ---------- v2.3: off-script fixes from the eval ----------
test('speech-to-text spellings: "tea nagar" is T. Nagar', () => {
  assert.deepEqual(ref('tea nagar'), ['p:t-nagar']);
  assert.match(say(initialState('p:adyar'), 'tea nagar bus').reply.speech, /to T\. Nagar/);
});

test('short forms: IIT, OMR, ECR', () => {
  assert.deepEqual(ref('IIT'), ['p:iit-madras']);
  assert.deepEqual(ref('OMR'), ['p:omr']);
  assert.deepEqual(ref('ECR'), ['p:ecr']);
});

test('"next train to Beach" means Chennai Beach station, not Marina Beach', () => {
  const r = say(initialState('p:tambaram'), 'next train to Beach');
  assert.equal(r.reply.card.mode, 'train');
  assert.match(r.reply.card.to, /Chennai Beach/);
});

test('Thousand Lights is not confused with another stop', () => {
  assert.match(say(initialState('p:anna-nagar'), 'next bus to Thousand Lights').reply.speech, /to Thousand Lights/);
});

test('Tamil particles are not part of the place: "Mylapore ku bus enna"', () => {
  assert.match(say(initialState('p:adyar'), 'Mylapore ku bus enna').reply.speech, /^Bus \S+ to Mylapore/);
});

test('bus numbers: "21G eppo varum", "bus 19 to T Nagar", unknown and far-away numbers', () => {
  let r = say(initialState('p:adyar'), '21G eppo varum');
  assert.equal(r.reply.card.id, '21G');
  r = say(initialState('p:adyar'), 'bus 19 to T Nagar');
  assert.equal(r.reply.card.id, '19');
  assert.match(say(initialState('p:adyar'), 'bus number 999X').reply.speech, /don't know a bus numbered 999X/);
  assert.match(say(initialState('s:adyar-depot'), 'when does 21G come').reply.speech, /closest stop is .+ km away/);
});

test('fares: metro from the fare table, bus and train from their own fare rules', () => {
  assert.match(say(initialState('s:guindy-metro'), 'metro ticket price to airport').reply.speech, /costs about ₹\d+/);
  assert.match(say(initialState('p:adyar'), 'how much is the bus fare to Guindy').reply.speech, /^The bus to Guindy costs about ₹\d+ on an ordinary bus, or ₹\d+ on a deluxe/);
});

test('metro fare asked away from the metro: priced from the nearest station, never swapped for a bus', () => {
  const r = say(initialState('p:adyar'), 'Metro ticket price to Airport').reply;
  assert.equal(r.card.kind, 'fare');
  assert.ok(r.card.fare > 0);
  assert.match(r.speech, /costs about ₹\d+\. That is from .+, the nearest metro station/);
  assert.doesNotMatch(r.speech, /bus/i);
  // No metro there at all: say the metro fare is missing, not the bus fare.
  assert.match(say(initialState('p:adyar'), 'metro fare to Tambaram').reply.speech, /don't have a metro fare for that trip/);
});

test('"pakkam" after a place means near; on its own it is the village', () => {
  const trip = q => { const s = say(initialState('p:adyar'), q).state.slots; return [s.origin, s.destination]; };
  for (const q of ['Amma hospital poganum, Egmore pakkam', 'Egmore pakkam poganum', 'hospital near Egmore', 'next bus to Egmore pakkam'])
    assert.deepEqual(trip(q), ['p:adyar', 'p:egmore'], q);
  assert.deepEqual(trip('Egmore pakkathula irundhu Guindy poganum'), ['p:egmore', 'p:guindy']);
  assert.deepEqual(trip('next bus to Manali pakkam'), ['p:adyar', 'p:manali']);
  for (const q of ['next bus to Pakkam', 'Pakkam poganum']) assert.deepEqual(trip(q), ['p:adyar', 's:pakkam'], q);
  assert.deepEqual(trip('Egmore to Pakkam'), ['p:egmore', 's:pakkam']);
  assert.equal(trip('next bus to Nungambakkam')[1], 'p:nungambakkam');
});

test('long plans: only the first step is spoken, the rest is on screen', () => {
  const r = say(initialState('p:velachery'), 'how do I go to Perambur');
  if (r.reply.card.kind === 'plan' && r.reply.card.changes >= 2) assert.match(r.reply.speech, /more steps, shown on screen/);
  assert.ok(r.reply.speech.length < 200);
});

test('screen shows the full official name; speech keeps it short', () => {
  const r = say(initialState('s:adyar-depot'), 'next bus to Presidency College');
  // Feed name "Kannagi Statue Or Presidency College" shows as "Kannagi Statue (Presidency College)".
  assert.match(r.reply.card.to, /\(Presidency College\)/);
  assert.doesNotMatch(r.reply.card.to, / Or /);
  assert.doesNotMatch(r.reply.speech, / Or /);
});

// ---------- v2.4: review fixes ----------
const SUN = (h, m = 0) => ({ net, index, nowMin: h * 60 + m, weekday: 6 });

test('metro runs on Sunday from CMRL\'s own Sunday timetable, so the answer is not marked estimated', () => {
  const r = say(initialState(), 'metro from Chennai Central to Guindy', SUN(11, 40));
  assert.equal(r.reply.card.mode, 'metro');
  assert.ok(!r.reply.card.switched);
  assert.equal(r.reply.card.note, null);
  const w = say(initialState(), 'metro from Chennai Central to Guindy', at(11, 40));
  assert.equal(w.reply.card.mode, 'metro');
  assert.equal(w.reply.card.note, null);
});

// ---------- CMRL timings, w.e.f. 24 Nov 2026 (data/metro.json) ----------
test('metro follows CMRL\'s current first and last trains, for every day type', () => {
  const blueFromAirport = net.patterns.filter(p => p.mode === 'metro' && p.label === 'Blue' && net.stops[p.s[0]].name === 'Airport Metro');
  const deps = day => blueFromAirport.flatMap(p => p.t.filter((_, k) => (net.services[Array.isArray(p.v) ? p.v[k] : p.v] >> day) & 1)).sort((a, b) => a - b);
  assert.equal(clock(deps(WED)[0]), clock(4 * 60 + 51));  // weekday first train from Airport 04:51
  assert.equal(clock(deps(6)[0]), clock(5 * 60 + 2));     // Sunday first train from Airport 05:02
  assert.equal(deps(WED).at(-1), 23 * 60);                // last train 23:00
});

test('weekday peak: Washermenpet to Alandur short loops make the Blue Line every 3 minutes', () => {
  const r = say(initialState(), 'next metro from Central Metro to Guindy Metro', at(9, 0));
  assert.equal(r.reply.card.mode, 'metro');
  assert.ok(r.reply.card.next - r.reply.card.wait <= 3 + 0.01, `gap ${r.reply.card.next - r.reply.card.wait}`);
});

test('the Yellow Line (Poonamallee Bypass to Vadapalani) answers, and only runs 7 am to 9 pm', () => {
  const r = say(initialState(), 'next metro from Porur to Vadapalani', at(9, 0));
  assert.equal(r.reply.card.mode, 'metro');
  assert.equal(r.reply.card.id, 'Yellow');
  const late = say(initialState(), 'next metro from Porur Junction Metro to Vadapalani', at(21, 30));
  assert.notEqual(late.reply.card?.id, 'Yellow');
});

test('Avadi is not confused with Kumananchavadi or Karayanchavadi metro', () => {
  assert.ok(net.places.find(p => p.id === 'avadi').stops.every(i => net.stops[i].mode !== 'metro'));
});

test('asking for a mode restricts the answer to that mode, alternatives included', () => {
  for (const [o, q, mode] of [['p:tambaram', 'train to Guindy', 'train'], ['p:anna-nagar', 'metro to Central', 'metro'], ['p:adyar', 'bus to T Nagar', 'bus']]) {
    const c = say(initialState(o), q).reply.card;
    const modes = c.kind === 'plan' ? c.legs.filter(l => l.mode !== 'walk').map(l => l.mode) : [c.mode, ...c.options.map(x => x.mode)];
    assert.ok(modes.every(m => m === mode), `${q}: ${modes}`);
  }
});

test('metro to a place with no metro station: rides the metro to the nearest station', () => {
  const r = say(initialState('p:koyambedu'), 'metro to T Nagar');
  const c = r.reply.card;
  const modes = c.kind === 'plan' ? c.legs.map(l => l.mode) : [c.mode];
  // Either the metro, or (when the metro needs a change and is far slower) a faster ride that says so.
  assert.ok(modes.includes('metro') || (c.faster && /metro/.test(r.reply.speech)), JSON.stringify(c));
});

test('"cheapest" changes the pick and says what it is based on', () => {
  const r = say(initialState(), 'cheapest way from Koyambedu to Guindy');
  assert.equal(r.reply.card.pref, 'cheapest');
  assert.match(r.reply.speech, /cheapest/);
  assert.equal(r.reply.understood.pref, 'cheapest');
  const fast = say(initialState(), 'from Koyambedu to Guindy').reply.card;
  const rank = { train: 0, bus: 1, metro: 2 };
  assert.ok(rank[r.reply.card.mode] <= rank[fast.mode]);
});

test('time words are honoured: "evening" searches from 6 pm and the answer says when', () => {
  const r = say(initialState(), 'airport to marina beach evening', at(11, 40));
  assert.equal(r.reply.understood.when, 'this evening');
  assert.match(r.reply.speech, /^This evening,/);
  assert.match(r.reply.speech, /at \d{1,2}:\d{2} pm/);
  assert.ok(r.reply.card.at);
  const seven = say(initialState('p:adyar'), 'next bus to T Nagar at 7 pm', at(11, 40));
  assert.equal(seven.reply.understood.when, 'at 7 pm');
  assert.match(seven.reply.card.at, /^7:\d{2} pm$/);
});

test('outside Chennai and off-topic questions get a clear scope reply, not "unknown place"', () => {
  const out = say(initialState(), 'bus from Chennai to Bangalore').reply;
  assert.equal(out.scope, 'outside');
  assert.match(out.speech, /only cover Chennai.*Bangalore/);
  assert.doesNotMatch(out.speech, /don't know a place/);
  for (const q of ['what is the weather today', 'who won the cricket match', 'tell me a joke about cats please']) {
    assert.equal(say(initialState(), q).reply.scope, 'offTopic', q);
  }
  // Still works: places that look like other words, and short unknown names.
  assert.deepEqual(ref('Pondy Bazaar'), ['p:t-nagar']);
  assert.match(say(initialState('p:adyar'), 'next bus to Velacheri Nagar Extension').reply.speech, /don't know a place|Did you mean|Velachery/);
  assert.ok(say(initialState('p:adyar'), 'Remind me when it is two stops away').reply.scope == null);
});

test('readback: the full understood question, and the origin answer fills the starting point', () => {
  let r = say(initialState(), 'next bus to T Nagar');
  assert.equal(r.reply.ask, 'origin');
  assert.equal(r.reply.understood.to, 'T. Nagar');
  assert.equal(r.reply.understood.from, null);
  r = say(r.state, 'Guindy');
  assert.equal(r.state.slots.origin, 'p:guindy');
  assert.deepEqual({ from: r.reply.understood.from, to: r.reply.understood.to }, { from: 'Guindy', to: 'T. Nagar' });
  const m = say(initialState(), 'metro from Chennai Central to Guindy', at(9)).reply.understood;
  assert.equal(m.mode, 'Metro');
  assert.equal(m.from, 'Chennai Central');
});

test('an unclear answer to "Where are you now?" keeps asking for the starting point', () => {
  let r = say(initialState(), 'next bus to T Nagar');
  r = say(r.state, 'xyzq');
  assert.equal(r.reply.ask, 'origin');
  r = say(r.state, 'from Guindy');
  assert.equal(r.state.slots.origin, 'p:guindy');
  assert.equal(r.state.slots.destination, 'p:t-nagar');
});

// ---------- Tamil speech (mic set to Tamil: the browser writes Tamil script) ----------
import { fromTamil, toLatin } from '../src/lib/tamil.js';
import { tkey } from '../src/lib/parser.js';

test('Tamil script becomes words the parser knows, with place endings split off', () => {
  assert.equal(fromTamil('கிண்டிக்கு அடுத்த பஸ் எப்போ வரும்?'), 'kindi kku next bus eppo varum');
  assert.equal(fromTamil('தாம்பரத்திலிருந்து பீச்சுக்கு ட்ரெயின்'), 'thaamparam irundhu beach kku train');
  assert.equal(fromTamil('21ஜி எப்போ வரும்'), '21g eppo varum');
  assert.equal(fromTamil('விமான நிலையத்துக்கு மெட்ரோ'), 'airport kku metro');
  assert.equal(fromTamil('Guindy bus'), 'Guindy bus'); // English passes through untouched
  assert.equal(toLatin('வேளச்சேரி'), 'velaccheri');
});

test('Tamil sound key: one Tamil letter for k/g, t/d, p/b still finds the English name', () => {
  assert.equal(tkey('kindi'), tkey('kindy'));
  assert.equal(tkey('koyampedu'), tkey('Koyambedu'));
  assert.equal(tkey('thaamparam'), tkey('Tambaram'));
  assert.equal(tkey('velaccheri'), tkey('Velachery'));
});

test('a whole Tamil conversation: question, answer, "no, I said ..." correction', () => {
  const r = say(initialState('p:adyar'), 'கிண்டிக்கு அடுத்த பஸ் எப்போ வரும்?');
  assert.equal(r.reply.card.kind, 'next');
  assert.match(r.reply.speech, /Guindy/);
  const fix = say(r.state, 'இல்லை நான் வேளச்சேரி சொன்னேன்');
  assert.match(fix.reply.speech, /Velachery/);
});

test('Tamil origin and destination: "from Tambaram to Beach" by train', () => {
  const r = say(initialState(), 'தாம்பரத்திலிருந்து பீச்சுக்கு ட்ரெயின்');
  assert.equal(r.reply.card.mode, 'train');
  assert.match(r.reply.speech, /Beach/);
});

// ---------- v2.7: live-app review fixes ----------
test('a train trip far slower than the bus is not the answer; the reply says the bus is faster', () => {
  const r = say(initialState('p:guindy'), 'velachery train eppo', at(21, 40));
  const c = r.reply.card;
  const total = c.kind === 'plan' ? c.total : c.wait + c.ride;
  assert.ok(total < 45, `still a ${Math.round(total)} min trip: ${JSON.stringify(c)}`);
  assert.match(r.reply.speech, /faster/);
});

test('train boards show where the train goes, never the operator code', () => {
  const r = say(initialState('p:guindy'), 'train to Tambaram', at(10));
  const c = r.reply.card;
  const ids = c.kind === 'plan' ? c.legs.filter(l => l.mode === 'train').map(l => l.id) : [c.id];
  for (const id of ids) assert.doesNotMatch(id, /^[A-Z]{2,4}$/, JSON.stringify(c));
});

test('other ways say how much later they arrive than the main answer', () => {
  const r = say(initialState('p:guindy'), 'next bus to T. Nagar');
  for (const o of r.reply.card.options) assert.ok(o.later >= 0, JSON.stringify(o));
});

test('"now" is India time even when the device clock is set to another zone', async () => {
  const { minutesOf, weekdayOf } = await import('../src/lib/network.js');
  const d = new Date('2026-12-16T16:12:00Z'); // 9:42 pm Wednesday in Chennai
  assert.equal(Math.floor(minutesOf(d)), 21 * 60 + 42);
  assert.equal(weekdayOf(d), 2);
});

// ---------- several stops in one question ----------
const TWO = 'I want to go to Koyambedu first, then I have to go to DLF';
const isDlf = r => /^p:dlf$/.test(r);

test('"Koyambedu first, then DLF" answers Koyambedu first and keeps DLF for later', () => {
  let r = say(initialState('p:tambaram'), TWO);
  assert.equal(r.state.slots.destination, 'p:koyambedu');
  assert.equal(r.reply.card.to, 'Koyambedu');
  assert.deepEqual(r.reply.understood.then, ['DLF']);
  assert.match(r.reply.speech, /^First, Tambaram to Koyambedu\./);
  r = say(r.state, 'next stop');
  assert.equal(r.state.slots.origin, 'p:koyambedu');
  assert.ok(isDlf(r.state.slots.destination));
  assert.equal(r.reply.card.to, 'DLF');
  assert.deepEqual(r.reply.understood.then, []);
});

test('two stops with no starting point: asks once, then answers the first trip', () => {
  let r = say(initialState(), TWO);
  assert.equal(r.reply.ask, 'origin');
  assert.deepEqual(r.reply.understood.then, ['DLF']);
  r = say(r.state, 'from T. Nagar');
  assert.equal(r.reply.card.to, 'Koyambedu');
  assert.deepEqual(r.reply.understood.then, ['DLF']);
});

test('other ways of saying two stops keep the right order', () => {
  for (const q of ['first Koyambedu then DLF', 'Koyambedu and then DLF', 'go to Koyambedu after that DLF', 'go to DLF but first go to Koyambedu',
    'DLF via Koyambedu', 'bus to Koyambedu and DLF', 'go to Koyambedu then from Koyambedu to DLF', 'Koyambedu poitu DLF poganum',
    'Koyambedu poganum appuram DLF poganum', 'கோயம்பேடு போயிட்டு அப்புறம் டிஎல்எஃப் போகணும்']) {
    const r = say(initialState('p:adyar'), q);
    assert.equal(r.state.slots.origin, 'p:adyar', q);
    assert.equal(r.state.slots.destination, 'p:koyambedu', q);
    assert.deepEqual(r.reply.understood.then, ['DLF'], q);
  }
});

test('already at the first stop: goes straight to the second', () => {
  const r = say(initialState('p:koyambedu'), TWO);
  assert.equal(r.reply.card.to, 'DLF');
  assert.match(r.reply.speech, /already at Koyambedu/);
});

test('a second place it cannot recognise is mentioned, and can be added', () => {
  let r = say(initialState('p:adyar'), 'go to Koyambedu first then go to Xyzzyplex');
  assert.equal(r.reply.card.to, 'Koyambedu');
  assert.match(r.reply.speech, /not the place after it/);
  r = say(r.state, 'then DLF');
  assert.deepEqual(r.reply.understood.then, ['DLF']);
});

test('one-destination questions are not mistaken for two stops', () => {
  for (const q of ['first bus to Koyambedu', 'next bus from Adyar to Guindy', 'Koyambedu bus eppo varum', 'how to go Koyambedu to DLF', 'bus to Guindy then'])
    assert.equal(parseUtterance(q, index).stops, null, q);
  const p = parseUtterance('how to go Koyambedu to DLF', index);
  assert.equal(p.origin.refs[0].ref, 'p:koyambedu');
});

test('reminder on the first trip does not lose the second', () => {
  let r = say(initialState('p:t-nagar'), TWO);
  r = say(r.state, 'remind me when it is two stops away');
  r = say(r.state, 'next stop');
  assert.equal(r.reply.card.to, 'DLF');
});

test('changing the starting point answers the same question again', () => {
  const r = say(initialState('p:tambaram'), TWO);
  const c = changeOrigin(r.state, 'p:guindy', MORNING);
  assert.match(c.reply.speech, /^First, Guindy to Koyambedu/);
  assert.equal(changeOrigin(initialState(), 'p:guindy', MORNING).reply, null);
});

test('each stop keeps its own mode and time', () => {
  let r = say(initialState('p:tambaram'), 'metro to Koyambedu then bus to DLF at 6 pm');
  assert.equal(r.state.slots.mode, 'metro');
  assert.equal(r.state.slots.when, null);
  r = say(r.state, 'next stop');
  assert.equal(r.state.slots.mode, 'bus');
  assert.equal(r.state.slots.when.label, 'at 6 pm');
  r = say(initialState('p:tambaram'), 'Koyambedu by bus then Airport by metro');
  assert.equal(r.state.slots.mode, 'bus');
  assert.equal(say(r.state, 'next stop').state.slots.mode, 'metro');
});

test('four stops are answered in order, and an unknown one is mentioned', () => {
  let r = say(initialState('p:adyar'), 'go to Koyambedu then T Nagar then Guindy then Velachery');
  const seen = [r.reply.understood.to];
  while (r.reply.understood.then.length) { r = say(r.state, 'next stop'); seen.push(r.reply.understood.to); }
  assert.deepEqual(seen, ['Koyambedu', 'T. Nagar', 'Guindy', 'Velachery']);
  for (const q of ['go to Koyambedu then DLF and then back home', 'go to Koyambedu then Xyzzyplex then DLF'])
    assert.match(say(initialState('p:adyar'), q).reply.speech, /didn't catch one/, q);
  assert.doesNotMatch(say(initialState('p:adyar'), TWO).reply.speech, /didn't catch/);
});

test('two stops survive what a phone microphone does to them', () => {
  const plan = (q, to, then) => {
    const r = say(initialState('p:tambaram'), q);
    assert.equal(r.reply.understood?.to, to, q);
    assert.deepEqual(r.reply.understood.then, then, q);
  };
  for (const y of ['D L F', 'DLS', 'TLF', 'DLF IT Park', 'DLF Porur']) plan(`go to Koyambedu first then I have to go to ${y}`, 'Koyambedu', ['DLF']);
  plan('go to Koyambedu first than go to DLF', 'Koyambedu', ['DLF']);
  plan('bus to Kindi than metro to airport', 'Guindy', ['Airport Metro']);
  plan('bus to Guindy metro to airport', 'Guindy', ['Airport Metro']);
  for (const y of ['d l of', 'dealer', 'delve'])
    assert.match(say(initialState('p:tambaram'), `go to Koyambedu first then go to ${y}`).reply.speech, /not the place after it/, y);
  for (const q of ['next', 'next top', 'nest stop', 'next shop'])
    assert.equal(say(say(initialState('p:tambaram'), TWO).state, q).reply.understood?.to, 'DLF', q);
});

test('a garbled first stop is asked for, not skipped', () => {
  let r = say(initialState('p:tambaram'), 'bus to Indy then metro to airport');
  assert.match(r.reply.speech, /Where are you going first/);
  r = say(r.state, 'to Guindy');
  assert.equal(r.reply.understood.to, 'Guindy');
  assert.equal(r.reply.understood.then.length, 1);
});

test('the phone stops listening at a pause: "Koyambedu first" can be completed', () => {
  let r = say(initialState('p:tambaram'), 'I want to go to Koyambedu first');
  assert.match(r.reply.speech, /not the place after it/);
  r = say(r.state, 'then I have to go to DLF');
  assert.equal(r.reply.understood.to, 'Koyambedu');
  assert.deepEqual(r.reply.understood.then, ['DLF']);
});

// ---------- timetable data ----------
const raw = JSON.parse(readFileSync(new URL('../public/data/network.json', import.meta.url)));
test('the timetable file passes every data check, and the checks catch bad data', () => {
  assert.deepEqual(checkNetwork(raw), []);
  const bad = structuredClone(raw);
  bad.patterns[0].o = bad.patterns[0].o.map(() => 0).fill(-5, 1);
  assert.ok(checkNetwork(bad).length);
});

test('a stop placed 10 km off the route is left out, and the rest of the trip kept', () => {
  const at = (lat, lng, t) => ({ lat, lng, t });
  const trip = [at(13.0878, 80.19, 0), at(13.0759, 80.2788, 3), at(13.0822, 80.1984, 7)];
  assert.equal(dropMisplacedStops(trip).length, 2);
  const fine = [at(13.0878, 80.19, 0), at(13.085, 80.195, 2), at(13.0822, 80.1984, 4)];
  assert.equal(dropMisplacedStops(fine).length, 3);
});

test('an area only offers bus stops that are really in it', () => {
  const names = id => resolve(net, id).stops.map(x => net.stops[x.g].name);
  assert.ok(!names('p:adyar').includes('Adyar Gate'));
  assert.ok(!names('p:velachery').includes('Velachery Main Road'));
  assert.ok(resolve(net, 'p:velachery').stops.some(x => net.stops[x.g].mode === 'train'));
});

test('from an area, never offers a ride that leaves before anyone could reach the stop', () => {
  for (let m = 6 * 60; m < 22 * 60; m += 47) {
    const c = say(initialState('p:adyar'), 'next bus to T Nagar', at(0, m)).reply.card;
    if (c.kind === 'next') assert.ok(c.wait >= 3, `${c.wait} at ${clock(m)}`);
  }
});

test('answers show the scheduled clock time and arrival, not only a countdown', () => {
  const c = say(initialState('p:adyar'), 'next bus to T Nagar').reply.card;
  assert.match(c.depAt, /^\d{1,2}:\d\d am$/);
  assert.match(c.arriveAt, /^\d{1,2}:\d\d am$/);
});

// ---------- follow-up questions ----------
const chat = (origin, ...qs) => qs.reduce((r, q) => say(r.state, q), { state: initialState(origin) });

test('the language examples from the improvement blueprint', () => {
  const to = (q, o = 'p:adyar') => chat(o, q).reply.understood;
  assert.equal(to('Guindy poga entha bus?').to, 'Guindy');
  assert.match(chat('p:adyar', 'T Nagar bus eppo varum?').reply.speech, /by the timetable/);
  assert.deepEqual([to('Anna Nagar la irundhu airport poganum').from, to('Anna Nagar la irundhu airport poganum').to], ['Anna Nagar', 'Chennai Airport']);
  assert.equal(chat(null, 'Tambaram to Central train iruka?').reply.card.mode, 'train');
  assert.equal(to('கிண்டிக்கு எப்படி போகணும்').to, 'Guindy');
  for (const q of ['Bus miss aayiduchu, vera route iruka?', 'பஸ் மிஸ் ஆயிடுச்சு, வேற வழி இருக்கா?']) {
    const a = chat('p:adyar', 'next bus to T Nagar'), b = say(a.state, q);
    assert.notEqual(b.reply.card.id, a.reply.card.id, q);
    assert.equal(b.reply.understood.to, 'T. Nagar', q);
  }
});

test('"I missed it" and "the next one" give a later departure; "any other way" gives another route', () => {
  const a = chat('p:adyar', 'next bus to T Nagar');
  for (const q of ['I missed the bus', 'what time is the next one', 'next bus']) assert.ok(say(a.state, q).reply.card.wait > a.reply.card.wait, q);
  assert.notEqual(say(a.state, 'any other way').reply.card.id, a.reply.card.id);
});

test('changing one thing keeps the rest of the question', () => {
  const a = chat('p:guindy', 'next bus to Airport');
  assert.equal(say(a.state, 'what about metro').reply.card.mode, 'metro');
  assert.equal(say(a.state, 'what about tomorrow morning').reply.understood.when, 'tomorrow morning');
  assert.equal(say(a.state, 'from Tambaram').reply.understood.from, 'Tambaram');
  assert.equal(say(a.state, 'from Tambaram').reply.understood.to, 'Chennai Airport');
  const back = say(a.state, 'go back').reply.understood;
  assert.deepEqual([back.from, back.to], ['Chennai Airport', 'Guindy']);
  assert.equal(say(a.state, 'what about Velachery').reply.understood.to, 'Velachery');
});

test('questions about the answer: how long, why, where, live, repeat', () => {
  const a = chat('p:adyar', 'next bus to T Nagar');
  assert.match(say(a.state, 'how long will it take').reply.speech, /^About \d+ minutes/);
  assert.match(say(a.state, 'why this bus').reply.speech, /directly|only direct/);
  assert.match(say(a.state, 'where do I get on').reply.speech, /^Get on at/);
  assert.match(say(a.state, 'is it live').reply.speech, /timetable times/);
  assert.equal(say(a.state, 'say again').reply.speech, a.reply.speech);
});

test('a follow-up with nothing to follow asks where to go, never "I don\'t know a place called Missed"', () => {
  for (const q of ['I missed the bus', 'any other way', 'how long will it take', 'go back']) assert.equal(chat('p:adyar', q).reply.ask, 'destination', q);
});

test('2,000 random trips across the city: no crashes, and every plan can really be ridden', () => {
  let seed = 7;
  const rnd = n => { seed = (seed * 16807) % 2147483647; return seed % n; };
  for (let i = 0; i < 2000; i++) {
    const a = net.places[rnd(net.places.length)], b = net.places[rnd(net.places.length)];
    if (a === b) continue;
    const from = resolve(net, a.ref), to = resolve(net, b.ref), T = 360 + rnd(900), day = rnd(7);
    // A full answer also works out the other ways, so ask for it on every fourth trip; plan them all.
    if (i % 4 === 0) say(initialState(a.ref), `next bus to ${b.name}`, { net, index, nowMin: T, weekday: day });
    const trip = planTrip(net, from, to, T, day);
    if (!trip) continue;
    let g = trip.legs[0].from, t = T;
    for (const l of trip.legs) {
      assert.equal(l.from, g, `${a.name} -> ${b.name}: legs join up`);
      if (l.mode === 'walk') t += l.minutes; else { assert.ok(l.dep >= t - 0.01, `${a.name} -> ${b.name}: can catch ${l.label}`); t = l.arr; }
      g = l.to;
    }
    assert.ok(to.stops.some(x => x.g === g), `${a.name} -> ${b.name}: ends there`);
  }
});

test('"last bus" then "remind me" works, and a bus number does not leak into later questions', () => {
  assert.ok(chat('p:adyar', 'last bus to T Nagar', 'remind me').reply.speech);
  for (const q of ['go back', 'cheapest', 'tomorrow morning'])
    assert.doesNotMatch(chat('p:adyar', 'bus 19 to T Nagar', q).reply.speech, /null|undefined/, q);
});
