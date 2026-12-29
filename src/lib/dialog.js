// Dialog engine: a pure function. (state, what the user said) -> (new state, reply).
// No browser APIs here, so the whole conversation can be tested in Node.
//
// ctx = { net, index, nowMin, weekday }: the loaded network, its place index, the time now
// (minutes since midnight) and the day (0 = Monday).
import { detectMode, detectWhen, parseUtterance, findPlaces, isYes, isNo, norm, parseStopsAway, slotValue, sim } from './parser.js';
import { resolve, rideOn, stopLabel, clock, DAY, directOptions, planTrip, lastDeparture, platformFor, stopsAwayTime, nearestArea, km, routeAt, routeExists, nearestOnRoute, withModeStops, metroFareNear, isEstimated, refName } from './network.js';
import { R, POPULAR, option, lineId, who } from './reply.js';
import { hasTamil, fromTamil } from './tamil.js';
import { answerInfo, cannotAnswer } from './info.js';
import { otherWays, ridesOf, costOf, longestWait, MAX_WAIT } from './ways.js';

export const CONFIDENCE_MIN = 0.6; // speech engine confidence below this: repeat back, never guess
const CATCHABLE = 3; // minutes a rider somewhere in an area needs to reach a stop
export const MATCH_SURE = 0.92;    // place-name match below this: "Did you mean ...?"

// `origin` can be pre-filled from GPS or a saved stop, so we skip "Where are you now?".
export const initialState = (origin = null) => ({
  slots: { intent: null, origin, destination: null, mode: null, pref: null, when: null, stops: null }, // place ref, or array of refs if ambiguous
  pending: null, // {type:'slot'|'confirm'|'disambiguate', ...}
  last: null,    // last ride we answered with, used by "alert me"
  failures: 0
});

// The trip on screen in the form the guide (journey.js) needs, or null when it can't start now.
const tripOf = (o, when, now) => (!o || when?.tomorrow || o.dep - now > 90 ? null
  : o.legs ? { legs: o.legs } : { legs: [{ ...o, mode: o.p.mode, label: o.p.label }] });
const withChips = (s, reply) => (s.failures >= 2 && !reply.chips ? { ...reply, chips: POPULAR } : reply);
// While a question is still open ("Where are you now?"), every follow-up reply keeps saying which
// question it is, so tap-to-answer chips fill the right slot and carry the right heading.
const keepAsk = (s, reply) => (s.pending?.type === 'slot' && !reply.ask ? { ...reply, ask: s.pending.slot } : reply);
const fail = (s, reply) => { const n = { ...s, failures: s.failures + 1 }; return { state: n, reply: keepAsk(n, withChips(n, reply)) }; };
const ok = (state, reply) => ({ state: { ...state, failures: 0 }, reply });

// Called by the UI when nothing was heard for 5 seconds.
export function onSilence(state) {
  return fail(state, R.silence());
}

export function respond(state, { text, confidence = 1 }, ctx) {
  // Tamil speech arrives in Tamil script: turn it into the romanised words the parser knows.
  const tamil = hasTamil(text);
  const t = norm(tamil ? fromTamil(text) : text);
  if (!t) return onSilence(state);
  const p = parseUtterance(t, ctx.index, ctx.nowMin, { tamil });

  if (p.intent === 'reset') return ok(initialState(state.slots.origin), R.welcome());
  if (p.intent === 'thanks' && !p.matches.length) return ok(state, R.thanks());
  if (p.intent === 'help' && !p.matches.length) return ok({ ...state, pending: null }, R.help());
  // "Start" / "guide me" / "polaam": hand the trip on screen to the guide. With a place in it, it is a new question.
  if (START.test(t) && !p.matches.some(m => m.score >= MATCH_SURE) && !state.pending) return state.trip ? ok(state, { start: true }) : ask(state, 'destination', R.askDestination());
  // Which stops, what hours, who rides free, or something it has no facts for.
  if (!state.pending || state.pending.type === 'slot') {
    const info = answerInfo(t, p, state, { ...ctx, resolve });
    if (info) return ok(info.card ? { ...state, pending: null, last: null, trip: null, answer: null } : state, info);
  }
  // "I missed it", "any other way?", "what about the metro?", "from Tambaram": about the trip on screen.
  const more = state.pending ? null : followUp(t, p, state, ctx);
  if (more) return more;
  const no = state.pending ? null : cannotAnswer(t, p);
  if (no) return ok(state, no);
  // Out of scope: say what this app covers instead of "I don't know a place called Weather".
  if (p.outside) return ok({ ...state, pending: null }, R.outside(p.outside));
  if (p.offTopic && state.pending?.type !== 'confirm' && state.pending?.type !== 'disambiguate') return ok({ ...state, pending: null }, R.offTopic());

  // Part-way through "Koyambedu first, then DLF": "next stop" (or "I reached Koyambedu") moves on.
  if (state.slots.stops?.length > 1 && NEXT_STOP.test(t) && p.matches.every(m => slotValue(m) === state.slots.destination))
    return run(advance(state, ctx), ctx);
  // The second place wasn't recognised the first time: "then DLF" adds it to the trip.
  if (state.slots.missed && /^(and )?(then|than)\b/.test(t) && p.matches.length && state.slots.destination)
    return run({ ...state, pending: null, slots: { ...state.slots, missed: false,
      stops: [...(state.slots.stops || [{ ref: state.slots.destination }]), ...p.matches.map(asStop)] } }, ctx);
  // A question with several stops is always a new question, even if we were waiting for an answer.
  if (p.stops) state = { ...state, pending: null };

  // 1. Waiting for yes/no on a guess
  if (state.pending?.type === 'confirm') {
    if (isYes(t)) return run({ ...state, pending: null, slots: state.pending.slots }, ctx);
    if (isNo(t) && !p.matches.length) return ok({ ...state, pending: null }, R.retry());
  }

  // 2. Correction: "No, I said Guindy" -> discard the last result, re-run with the new place
  if ((isNo(t) || /\bi said\b/.test(t)) && p.matches.length && !p.stops) {
    const base = state.pending?.type === 'confirm' ? state.pending.slots : state.slots;
    const slot = state.pending?.slot ?? (base.destination ? 'destination' : 'origin');
    return run({ ...state, pending: null, last: null, slots: { ...base, [slot]: slotValue(p.matches[0]) } }, ctx);
  }

  // 3. Waiting for the user to pick between two places with the same name
  if (state.pending?.type === 'disambiguate') {
    const pick = pickOption(t, state.pending.options, ctx);
    if (!pick) return fail(state, R.disambiguate(state.pending.options));
    return run({ ...state, pending: null, slots: { ...state.slots, [state.pending.slot]: pick } }, ctx);
  }

  // 4. Low speech confidence: never guess, repeat back what we think we heard
  if (confidence < CONFIDENCE_MIN) {
    const m = p.destination || p.matches[0];
    if (!m) return fail(state, p.unknown ? R.unknownPlace(p.unknown) : R.notUnderstood());
    return ok({ ...state, pending: { type: 'confirm', slots: buildSlots(state, p) } }, R.confirm(p.stops ? p.stops.map(x => x.refs[0].name).join(', then ') : m.refs[0].name));
  }

  // 5. Answering a question we just asked ("Where are you now?")
  if (state.pending?.type === 'slot') {
    const m = p.matches[0];
    if (!m) return fail(state, p.unknown ? R.unknownPlace(p.unknown) : state.pending.slot === 'origin' ? R.askOrigin() : R.askDestination());
    // "Where are you now?" answered with a full question ("from Adyar to Guindy") fills both ends.
    const slots = { ...state.slots, [state.pending.slot]: slotValue(m),
      ...(p.origin && p.destination ? { origin: slotValue(p.origin), destination: slotValue(p.destination), stops: null, missed: false } : {}),
      ...(p.mode ? { mode: p.mode } : {}), ...(p.pref ? { pref: p.pref } : {}), ...(p.when ? { when: p.when } : {}) };
    if (m.score < MATCH_SURE) return ok({ ...state, pending: { type: 'confirm', slots } }, R.confirm(m.refs[0].name));
    return run({ ...state, pending: null, slots }, ctx);
  }

  // 6. A fresh question
  if (p.routeUnknown && !p.destination) return fail(state, R.routeUnknown(p.routeUnknown));
  if (p.unknown && !p.destination && p.intent !== 'remind' && !p.route) return fail(state, R.unknownPlace(p.unknown));
  if (!p.matches.length && p.intent !== 'remind' && !p.route) return fail(state, R.notUnderstood());
  const slots = buildSlots(state, p);
  // Heard the second stop but not the first: ask for it, never skip it.
  if (p.missedFirst) {
    const later = asStop(p.destination);
    return fail({ ...state, slots: { ...slots, destination: null, mode: null, when: null, stops: [{ ref: null }, later] }, pending: { type: 'slot', slot: 'destination' } }, R.missedFirst(later.name));
  }
  // A close-but-not-exact name ("Anna Nagr") is confirmed, not answered.
  const unsure = [...(p.stops || [p.destination]), p.origin].find(m => m && m.score < MATCH_SURE);
  if (unsure) return ok({ ...state, pending: { type: 'confirm', slots } }, R.confirm(unsure.refs[0].name));
  return run({ ...state, slots }, ctx);
}

const START = /^(ok |okay )?(start|begin|go|let s go|start now|polaa?m|pokalaam|pogalaam)$|\b(guide me|navigate|start (the |my )?(trip|journey|navigation))\b|\b(way|vazhi) (kaaddu|kaattu|kattu)\b/;

// ---------- follow-up questions ----------
// These carry no destination of their own, so they are read against the trip already on screen.
const ASK = {
  again: /^(please )?(repeat|say (it |that )?again|tell me again|once more|pardon)\b/,
  live: /\b(live|real ?time)\b|\bwhere is (the|my) (bus|train|metro)\b/,
  long: /\b(how long|how much time|evlo (neram|time)|evvalavu (neram|time)|travel time|(when|what time) (will|do|can) (i|we|it) (reach|arrive|get there))\b/,
  where: /\b(where (do|should|can|to) (i |we )?(get on|board|catch|stand|wait)|which stop|entha stop)\b/,
  why: /\bwhy\b/,
  back: /\b((go|going|come|coming|way) back|return|opposite direction)\b/,
  other: /\b(another|other|others|different|vera|veru) (way|ways|route|routes|bus|buses|train|trains|metro|option|options|vazhi)\b|\balternatives?\b/,
  missed: /\b(missed|miss|just left|already (left|gone|went)|poyiduchu|poiduchu|poyiruchu|poidichu)\b/,
  later: /\b(next|later) one\b|\b(one|bus|train|metro) after (that|this)\b|^(and )?after that$|^(the )?(next|adutha) (bus|train|metro)( eppo)?( varum)?$/
};
const rideNow = i => (['remind', 'last', 'fare', 'platform', 'route'].includes(i) ? 'next' : i);

function followUp(t, p, state, ctx) {
  const s = state.slots, a = state.answer;
  const known = typeof s.destination === 'string' || (s.route && a);
  // A clear mention of some other place makes it a new question.
  if (p.route || p.stops || p.outside || p.missed || p.missedFirst) return null;
  const places = p.matches.filter(m => m.score >= MATCH_SURE);
  if (places.some(m => ![s.destination, s.origin].includes(slotValue(m)))) {
    // "from Tambaram" on its own corrects the starting point and keeps the destination.
    const only = p.origin && !p.destination && p.matches.length === 1 && p.intent === 'next' && !p.mode;
    return known && only ? changeOrigin(state, slotValue(p.origin), ctx) : null;
  }
  const kind = Object.keys(ASK).find(k => ASK[k].test(t));
  const go = (slots, before) => {
    const out = run({ ...state, slots: { ...s, avoid: null, after: null, ...slots } }, ctx);
    return before && ['next', 'plan'].includes(out.reply.card?.kind) ? { ...out, reply: R.lead(out.reply, before) } : out;
  };
  if (kind === 'live') return places.length ? null : ok(state, R.notLive());
  if (kind === 'again') return state.said ? ok(state, { ...state.said, repeat: true }) : fail(state, R.notUnderstood());
  if (kind && !known) return places.length ? null : ask(state, 'destination', R.askDestination());
  if (kind === 'long') return a?.arr ? ok(state, R.howLong(a)) : null;
  if (kind === 'where') return a?.from ? ok(state, R.getOnAt(a)) : null;
  if (kind === 'why') return a ? ok(state, R.why(a)) : null;
  if (kind === 'back') return typeof s.origin === 'string' && typeof s.destination === 'string'
    ? go({ origin: s.destination, destination: s.origin, stops: null, route: null, when: null, intent: rideNow(s.intent) }) : null;
  if (kind === 'other' && a && typeof s.destination === 'string') {
    const out = go({ avoid: [...(s.avoid || []), a.key], mode: p.mode, route: null, intent: 'next' }, 'other');
    return ['next', 'plan'].includes(out.reply.card?.kind) ? out : ok(state, R.noOther(a));
  }
  if ((kind === 'missed' || kind === 'later') && a)
    return go({ after: a.dep + 0.5, avoid: s.avoid, mode: p.mode ?? s.mode, intent: s.route ? s.intent : rideNow(s.intent) }, 'later');
  // "What about the metro?", "tomorrow morning?", "cheapest?", "how much is it?", "the last bus?"
  const asks = ['last', 'fare', 'platform', 'plan'].includes(p.intent);
  if (known && s.destination && !p.matches.length && !p.unknown && !p.routeUnknown && (p.mode || p.when || p.pref || asks))
    return go({ intent: asks ? p.intent : rideNow(s.intent), mode: p.mode ?? (p.intent === 'platform' ? 'train' : s.mode), when: p.when ?? s.when, pref: p.pref ?? s.pref, route: null });
  return null;
}

// What the last answer said, kept so follow-ups can be answered from it.
function answerOf(state, reply, ctx) {
  const c = reply.card, now = state.slots.when ? state.slots.when.min : ctx.nowMin;
  if (!['next', 'plan'].includes(c?.kind) || !state.last) return null;
  const p = state.last.j == null ? ctx.net.patterns[state.last.pi] : rideOn(ctx.net.patterns[state.last.pi], state.last.i, state.last.j);
  const first = c.legs?.find(l => l.mode !== 'walk');
  return { key: `${p.mode}:${p.label}`, mode: p.mode, id: first ? first.id : c.id, to: c.to, from: first ? first.from : c.from, dep: now + c.wait,
    arr: c.kind === 'plan' ? now + c.total : c.ride != null ? now + c.wait + c.ride : null, others: c.options?.length || 0, changes: c.changes || 0, cheapest: c.pref === 'cheapest' };
}

// ---------- several stops: "Koyambedu first, then DLF" ----------
// slots.stops = the stops still to visit, in order; the first is always the current destination.
// One trip is answered at a time: nobody can say how long the person will stay at the first place,
// so a time for the second trip would be a guess.
// Includes what phones write for a mumbled "next stop" ("next top", "nest stop"); it only counts mid-trip.
const NEXT_STOP = /^(ok |okay )?(next$|(next|nest|text) (stops?|top|shop|step|up|place|trip)\b|(i |i m |i have |i ve )?(reached|done|finished|arrived)\b)/;
const asStop = m => ({ ref: slotValue(m), name: m.refs[0].name, part: m.part });
function advance(state, ctx) {
  const { stops, destination, intent } = state.slots;
  const rest = stops.slice(1);
  return { ...state, pending: null, last: null, slots: { ...state.slots, origin: destination, destination: rest[0].ref,
    stops: rest.length > 1 ? rest : null, missed: false, route: null, after: null, avoid: null,
    // This stop's own mode and time ("then bus to DLF at 6 pm"), read against the time now.
    mode: detectMode(rest[0].part || ''), when: detectWhen(rest[0].part || '', ctx.nowMin), intent: intent === 'remind' || intent === 'route' ? 'next' : intent } };
}

// The person corrected where they are (the "From" pill): answer the same question again from there.
export function changeOrigin(state, origin, ctx) {
  const slots = { ...state.slots, origin, after: null, avoid: null, intent: state.slots.intent === 'remind' ? 'next' : state.slots.intent };
  const next = { ...state, slots, pending: null, last: null };
  return slots.destination || slots.route ? run(next, ctx) : { state: next, reply: null };
}

// Origin carries over between questions (the person is still in the same place).
function buildSlots(state, p) {
  const remind = p.intent === 'remind';
  return {
    stops: remind ? state.slots.stops : p.stops ? p.stops.map(asStop) : null,
    missed: remind ? false : p.missed,
    intent: p.intent,
    origin: p.origin ? slotValue(p.origin) : state.slots.origin,
    destination: p.intent === 'remind' ? state.slots.destination : p.destination ? slotValue(p.destination) : null,
    stopsAway: parseStopsAway(p.text),
    route: p.route,
    mode: p.mode ?? (p.intent === 'platform' ? 'train' : null),
    pref: p.pref,
    when: p.when
  };
}

// What the app understood, shown above the answer so a misheard word is caught at a glance:
// "Metro · Chennai Central → Guindy · this evening · cheapest".
export function understood(slots, ctx) {
  if (!slots || (!slots.destination && !slots.route)) return null;
  const name = v => (typeof v === 'string' ? refName(ctx.net, v) : Array.isArray(v) ? null : null);
  return {
    mode: slots.route ? `Bus ${slots.route}` : slots.mode ? { bus: 'Bus', train: 'Train', metro: 'Metro' }[slots.mode] : null,
    from: name(slots.origin), to: name(slots.destination),
    then: (slots.stops || []).slice(1).map(s => s.name),
    when: slots.when?.label ?? null, pref: slots.pref === 'cheapest' ? 'cheapest' : null
  };
}

// Labels for same-named places: "Gandhi Nagar near Adyar". Closest to the other end of the trip first.
function optionsFor(refs, near, ctx) {
  const list = refs.map(ref => {
    const r = resolve(ctx.net, ref);
    const area = nearestArea(ctx.net, r, 6);
    const label = area && !r.name.toLowerCase().includes(area.name.toLowerCase()) ? `${r.name} near ${area.name}` : r.name;
    return { ref, label, d: near ? km(r, near) : 0 };
  });
  const seen = new Set();
  return list.sort((a, b) => a.d - b.d).filter(o => !seen.has(o.label) && seen.add(o.label)).slice(0, 3);
}

function pickOption(t, options, ctx) {
  const ord = { first: 0, one: 0, second: 1, two: 1, third: 2, three: 2 };
  const w = t.split(' ').find(x => x in ord);
  if (w != null && options[ord[w]]) return options[ord[w]].ref;
  let best = null;
  for (const o of options) {
    const l = norm(o.label);
    const near = l.split(' near ')[1];
    const s = Math.max(sim(t, l), near && t.includes(near) ? 1 : 0, t.includes(l) ? 1 : 0);
    if (!best || s > best.s) best = { s, ref: o.ref };
  }
  if (best && best.s >= 0.7) return best.ref;
  const hit = findPlaces(t, ctx.index, { tamil: true }).matches.flatMap(m => m.refs).find(r => options.some(o => o.ref === r.ref));
  return hit?.ref ?? null;
}

function run(state, ctx) {
  const { net } = ctx;
  // Already at the first stop: go straight to the next one instead of "That's where you are now".
  let skipped = null;
  while (state.slots.stops?.length > 1 && typeof state.slots.origin === 'string' && typeof state.slots.destination === 'string') {
    const A = resolve(net, state.slots.origin), B = resolve(net, state.slots.destination);
    if (!A || !B || (A.ref !== B.ref && km(A, B) >= 0.25)) break;
    skipped = B;
    state = advance(state, ctx);
  }
  let out = runQuery(state.slots.intent === 'remind' ? state : { ...state, trip: null }, ctx);
  const { slots } = out.state;
  if (out.reply.card && slots.intent !== 'remind') {
    const here = resolve(net, slots.destination);
    if (slots.stops?.length > 1) out = { ...out, reply: R.firstOf(out.reply, resolve(net, slots.origin), here, slots.stops[1].name, slots.missed) };
    else if (slots.missed) out = { ...out, reply: R.missedNext(out.reply, here) };
    else if (skipped) out = { ...out, reply: { ...out.reply, speech: `You're already at ${skipped.name}. ${out.reply.speech}` } };
  }
  // Remember the answer for follow-up questions. A reminder doesn't replace it.
  if (out.reply.card && slots.intent !== 'remind') out = { ...out, state: { ...out.state, answer: answerOf(out.state, out.reply, ctx) } };
  if (out.reply.speech && !out.reply.ask) out = { ...out, state: { ...out.state, said: { speech: out.reply.speech, ta: out.reply.ta } } };
  const u = understood(out.state.slots, ctx);
  return u ? { ...out, reply: { ...out.reply, understood: u } } : out;
}

function runQuery(state, ctx) {
  const { net } = ctx;
  // after: "I missed it" / "the next one" looks only at later departures. avoid: "any other way?"
  // leaves out the routes already offered.
  const { intent, origin, destination, mode, pref, when, after, avoid } = state.slots;
  // "Evening" / "at 7 pm" / "tomorrow": search from that time instead of now.
  const now = when ? when.min : ctx.nowMin;
  const weekday = when?.tomorrow ? (ctx.weekday + 1) % 7 : ctx.weekday;
  const opt = { when, weekday, estimated: m => isEstimated(net, m, weekday), noStation: null };

  if (intent === 'remind') {
    if (!state.last) return ok(state, R.needRideFirst());
    const n = state.slots.stopsAway ?? 2;
    const p = net.patterns[state.last.pi];
    const startsHere = state.last.i < n;
    const at = startsHere ? state.last.dep - 2 : stopsAwayTime(p, state.last.i, state.last.dep, n);
    return ok(state, R.reminder(net, { p: state.last.j == null ? p : rideOn(p, state.last.i, state.last.j) }, n, at - now, startsHere));
  }
  if (intent === 'route' && !destination) {
    if (!origin) return ask(state, 'origin', R.askOrigin());
    const A = resolve(net, Array.isArray(origin) ? origin[0] : origin);
    if (!routeExists(net, state.slots.route)) return ok(state, R.routeUnknown(state.slots.route));
    const list = routeAt(net, A, state.slots.route, Math.max(now, after ?? 0), weekday);
    if (!list.length) return ok(state, R.routeNotHere(state.slots.route, A, nearestOnRoute(net, A, state.slots.route), net));
    return ok({ ...state, last: { pi: list[0].pi, i: list[0].i, dep: list[0].dep } }, R.routeHere(net, list, A, now));
  }
  if (!destination) return ask(state, 'destination', R.askDestination());
  if (!origin) return ask(state, 'origin', R.askOrigin());
  for (const slot of ['destination', 'origin']) {
    const v = state.slots[slot];
    if (Array.isArray(v)) {
      const other = state.slots[slot === 'origin' ? 'destination' : 'origin'];
      const near = typeof other === 'string' ? resolve(net, other) : null;
      const options = optionsFor(v, near, ctx);
      return ok({ ...state, pending: { type: 'disambiguate', slot, options } }, R.disambiguate(options));
    }
  }
  const A = withModeStops(net, resolve(net, origin), mode), B = withModeStops(net, resolve(net, destination), mode);
  // "Metro to Kasimedu": there is no metro there, at any hour. Say that, and name the nearest station.
  if (B && (mode === 'metro' || mode === 'train') && !resolve(net, destination).stops.some(x => net.stops[x.g].mode === mode)) {
    const s = net.stops.filter(x => x.mode === mode).map(x => ({ x, km: km(x, B) })).sort((a, b) => a.km - b.km)[0];
    opt.noStation = { mode, name: stopLabel(net, s.x.i).replace(/ (Metro|station)$/, ''), km: s.km };
  }
  if (!A) return ask({ ...state, slots: { ...state.slots, origin: null } }, 'origin', R.askOrigin());
  if (!B) return ask(state, 'destination', R.askDestination());
  if (A.ref === B.ref || km(A, B) < 0.25) return ask(state, 'destination', R.samePlace());

  // "I'm in Adyar" is an area, not a stop: a bus leaving within 3 minutes can't be caught from there.
  const T = Math.max(now + (when || A.kind === 'stop' ? 0 : CATCHABLE), after ?? 0);

  const remember = (o, reply, trip = o, ways = null) => (ways ? present(state, ctx, { main: o, ways, out: reply, now, when })
    : ok({ ...state, last: o ? { pi: o.pi, i: o.i, j: o.j, dep: o.dep } : state.last, trip: tripOf(trip, when, ctx.nowMin) }, reply));
  const night = () => {
    const last = lastDeparture(net, A, B, weekday, { mode });
    let first = directOptions(net, A, B, T, weekday, { avoid, mode, horizon: 1440 }).sort((a, b) => a.dep - b.dep)[0];
    // The first way in the morning may need a change; it still beats "I couldn't find anything".
    const dawn = T < 270 ? 270 : DAY + 270;
    const early = first && first.dep < dawn + 90 ? null : planTrip(net, A, B, dawn, weekday, { avoid, horizon: 240 });
    if (early && longestWait(early) <= MAX_WAIT && (!first || early.arr < first.arr)) first = { ...ridesOf(early)[0], changes: early.rides - 1 };
    if (!last && !first) return ok(state, R.notFound(B, mode));
    return ok(state, R.night(net, last, first, B, now, mode, opt));
  };

  if (intent === 'platform') {
    const hit = platformFor(net, A, B, T, weekday);
    if (!hit) return ok(state, R.noTrain(B));
    if (hit.dep - now > 180) return night();
    return remember(hit, R.platform(net, hit, B, now));
  }

  if (intent === 'last') {
    const hit = lastDeparture(net, A, B, weekday, { mode }) || lastDeparture(net, A, B, weekday);
    if (!hit) {
      const trip = planTrip(net, A, B, T, weekday, { avoid });
      return trip ? remember(trip.legs.find(l => l.mode !== 'walk'), R.plan(net, trip, B, now, mode), trip) : ok(state, R.notFound(B, mode));
    }
    return remember(hit.dep >= now ? hit : null, R.last(net, hit, A, B, now));
  }

  // Puts an answer on screen with its fare, its stops and the other ways to go, so they can be compared.
  const reply = w => (w.legs ? R.plan(net, w, B, now, null, opt) : R.next(net, w, [], A, B, now, null, opt));
  const show = (main, out, direct = []) => {
    let ways = otherWays(net, A, B, T, weekday, main, direct, { avoid });
    if (mode && ridesOf(main).every(l => l.p.mode === mode)) ways = ways.filter(w => ridesOf(w).every(l => l.p.mode === mode)); // asked for one kind: only that kind
    return present(state, ctx, { main, ways, out, now, when });
  };

  // With a mode asked for, plan with that mode only first; another mode only if it has none.
  const viaPlan = () => {
    const own = mode && mode !== 'bus' ? planTrip(net, A, B, T, weekday, { avoid, mode }) : null;
    const any = own ? planTrip(net, A, B, T, weekday, { avoid }) : null;
    const slow = own && any && any.dep - now <= 120 ? slowerBy(own, any, now) : 0;
    const trip = own && own.dep - now <= 120 && !slow ? own : any || planTrip(net, A, B, T, weekday, { avoid });
    if (!trip || trip.dep - now > 120) return night();
    // Hours at a dark bus stop until the first morning bus is not a trip. Another way, or tomorrow.
    if (longestWait(trip) > MAX_WAIT) {
      const [better] = otherWays(net, A, B, T, weekday, trip, [], { avoid });
      if (better) return show(better, reply(better));
      if (T >= 20 * 60 || T < 270) return night();
    }
    return show(trip, R.plan(net, trip, B, now, mode, { ...opt, slowerBy: slow }));
  };
  if (intent === 'plan' && pref !== 'cheapest') return viaPlan();

  if (intent === 'route') {
    const all = directOptions(net, A, B, T, weekday, { avoid, horizon: 180 });
    const mine = all.find(o => o.p.label === state.slots.route);
    if (mine) return show(mine, R.next(net, mine, all.filter(o => o !== mine), A, B, now, null, opt), all.filter(o => o !== mine));
    return ok(state, R.routeNotThere(net, state.slots.route, B, all[0], now));
  }

  // "Cheapest way": by fare, then by arrival. Bus fares are an estimate (see lib/fares.js).
  if (pref === 'cheapest') {
    const all = directOptions(net, A, B, T, weekday, { avoid, horizon: 120 });
    const pool = mode ? all.filter(o => o.p.mode === mode) : all;
    const cost = o => costOf(net, o)?.min ?? 999;
    const pick = [...(pool.length ? pool : all)].sort((a, b) => cost(a) - cost(b) || a.arr - b.arr)[0];
    if (pick) return show(pick, R.cheapest(net, pick, costOf(net, pick), A, B, now, opt), all.filter(o => o !== pick));
    return viaPlan();
  }

  if (intent === 'fare') {
    const all = directOptions(net, A, B, T, weekday, { avoid, horizon: 180 });
    const own = mode && all.find(o => o.p.mode === mode);
    const pick = own || all[0];
    // They asked what the metro costs. With no direct metro from here, price it from the nearest
    // station; don't switch to a bus and lose the question.
    if (mode === 'metro' && pick?.p.mode !== 'metro') {
      const near = metroFareNear(net, A, B);
      if (near) return ok({ ...state, last: null, trip: null }, R.fareNear(net, near, B));
    }
    if (pick) return show(pick, R.fare(net, pick, costOf(net, pick), B, now, mode), all.filter(o => o !== pick));
    // No direct ride now. A fare doesn't depend on the hour, so price a daytime trip if nothing runs.
    const live = planTrip(net, A, B, T, weekday, { avoid });
    if (live && live.dep - now <= 120 && longestWait(live) <= MAX_WAIT) return show(live, R.farePlan(net, live, costOf(net, live), B, now, opt));
    const day = directOptions(net, A, B, 600, 0, {})[0] || planTrip(net, A, B, 600, 0, {});
    if (day) return ok({ ...state, last: null, trip: null }, R.fareOnly(net, day, costOf(net, day), B));
    return viaPlan();
  }

  // intent === 'next' (and 'plan' + cheapest fell through above)
  const opts = directOptions(net, A, B, T, weekday, { avoid, horizon: 120 });
  const mine = mode ? opts.filter(o => o.p.mode === mode) : opts;
  if (mine.length) {
    // Asked for a mode: show only that mode, with its other routes as alternatives.
    // One direct bus an hour away, when two buses would get you there sooner: lead with the sooner one.
    if (!mode && !when && mine[0].dep - T > 25) {
      const trip = planTrip(net, A, B, T, weekday, { avoid });
      if (trip && trip.rides > 1 && mine[0].arr - trip.arr > 15 && longestWait(trip) <= MAX_WAIT) {
        const out = R.plan(net, trip, B, now, null, opt);
        const than = `Sooner than waiting for ${mine[0].p.mode === 'bus' ? `bus ${mine[0].p.label}` : `the ${lineId(net, mine[0].p)} ${mine[0].p.mode}`}`;
        return show(trip, { ...out, card: { ...out.card, note: [than, out.card.note].filter(Boolean).join(' · ') } }, mine);
      }
    }
    return show(mine[0], R.next(net, mine[0], mine.slice(1), A, B, now, mode, opt), mine.slice(1));
  }
  if (mode && mode !== 'bus') {
    // No direct metro/train: a metro/train trip with a change beats switching to a bus.
    const own = planTrip(net, A, B, T, weekday, { avoid, mode });
    if (own && own.dep - now <= 120) {
      // A direct ride of another mode (usually a bus) that is much faster wins, and says so.
      const slow = opts.length ? slowerBy(own, opts[0], now) : 0;
      if (slow) return remember(opts[0], R.next(net, opts[0], opts.slice(1), A, B, now, mode, { ...opt, slowerBy: slow }), opts[0], opts.slice(1, 3));
      if (!opts.length) {
        const any = planTrip(net, A, B, T, weekday, { avoid });
        const slow2 = any && any.dep - now <= 120 ? slowerBy(own, any, now) : 0;
        if (slow2) return remember(any, R.plan(net, any, B, now, mode, { ...opt, slowerBy: slow2 }), any, []);
      }
      return show(own, R.plan(net, own, B, now, mode, opt));
    }
    // Metro, then a suburban train (Anna Nagar to Thirumayilai): still the kind of trip they asked for.
    const rail = planTrip(net, A, B, T, weekday, { avoid, mode: ['metro', 'train'] });
    if (rail && rail.dep - now <= 60 && longestWait(rail) <= MAX_WAIT && ridesOf(rail).some(l => l.p.mode === mode)) {
      const soonest = Math.min(opts.length ? Math.min(...opts.map(o => o.arr)) : Infinity, planTrip(net, A, B, T, weekday, { avoid })?.arr ?? Infinity);
      if (rail.arr - soonest <= 40) return show(rail, R.plan(net, rail, B, now, mode, opt));
    }
  }
  if (!opts.length) return viaPlan();
  if (opts[0].dep - T > 25 && !when) {
    const trip = planTrip(net, A, B, T, weekday, { avoid });
    if (trip && opts[0].arr - trip.arr > 15 && longestWait(trip) <= MAX_WAIT) return viaPlan();
  }
  return remember(opts[0], R.next(net, opts[0], opts.slice(1), A, B, now, mode, opt), opts[0], opts.slice(1, 3));
}

// One answer plus its alternatives, each with arrival, total time and fare. The quickest and the
// cheapest are marked when they aren't the same one.
function present(state, ctx, { main, ways, out, now, when }) {
  const { net } = ctx, card0 = out.card;
  const all = [main, ...ways].map(w => ({ w, cost: costOf(net, w) }));
  const quick = Math.min(...all.map(x => x.w.arr)), low = Math.min(...all.map(x => x.cost?.min ?? Infinity));
  const quickest = all.find(x => x.w.arr === quick);
  const cheapest = all.find(x => x.cost?.min === low); // the first one only: when fares tie, the answer already given wins
  const tag = x => (all.length < 2 ? null : x === quickest ? 'fastest' : x === cheapest && low < (quickest.cost?.min ?? Infinity) ? 'cheapest' : null);
  // Asked about later ("tomorrow at 7"): the trip itself, not the hours until then.
  const total = w => Math.round(when ? w.arr - w.dep : w.arr - now);
  const rides = w => ridesOf(w).map(l => ({ pi: l.pi, i: l.i, j: l.j, dep: l.dep }));
  const options = all.slice(1).map((x, k) => ({ ...option(net, { ...ridesOf(x.w)[0], arr: x.w.arr }, now, main), n: k + 1, tag: tag(x), cost: x.cost,
    later: Math.max(0, Math.round(x.w.arr - main.arr)), total: total(x.w), arriveAt: clock(x.w.arr), at: when ? clock(x.w.dep) : null,
    legs: ridesOf(x.w).map(l => ({ mode: l.p.mode, id: lineId(net, l.p), ...who(net, l.p) })) }));
  const first = ridesOf(main)[0];
  // Worth hearing, not just seeing: a cheaper way exists.
  const cheap = options.find(o => o.tag === 'cheapest');
  if (cheap && !when && !card0.pref) {
    const names = cheap.legs.map(l => (l.mode === 'bus' ? `bus ${l.id}` : `the ${l.id} ${l.mode}`)).join(', then ');
    const line = `${out.speech} Cheapest is ${names}, about ₹${cheap.cost.min}.`;
    if (line.length < 200) out = { ...out, speech: line, ta: `${out.ta} குறைந்த கட்டணம்: ${cheap.legs.map(l => l.id).join(', ')}, சுமார் ₹${cheap.cost.min}.` };
  }
  const card = { ...out.card, options, asked: state.slots.intent === 'fare' ? 'fare' : null, tag: tag(all[0]), cost: all[0].cost, rides: rides(main), total: total(main) };
  return ok({ ...state, last: { pi: first.pi, i: first.i, j: first.j, dep: first.dep }, trip: tripOf(main, when, ctx.nowMin), ways: { main, ways } }, { ...out, card });
}

// The person tapped one of the other ways: make it the answer and keep the rest to compare.
export function chooseWay(state, n, ctx) {
  const { main, ways } = state.ways || {};
  const pick = ways?.[n - 1];
  if (!pick) return null;
  const { net } = ctx, { when, origin, destination } = state.slots;
  const now = when ? when.min : ctx.nowMin, weekday = when?.tomorrow ? (ctx.weekday + 1) % 7 : ctx.weekday;
  const A = resolve(net, origin), B = resolve(net, destination);
  const opt = { when, weekday, estimated: m => isEstimated(net, m, weekday) };
  const said = pick.legs ? R.plan(net, pick, B, now, null, opt) : R.next(net, pick, [], A, B, now, null, opt);
  const res = present(state, ctx, { main: pick, ways: [main, ...ways.filter(w => w !== pick)], out: said, now, when });
  const u = understood(res.state.slots, ctx);
  return { state: { ...res.state, answer: answerOf(res.state, res.reply, ctx), said: { speech: said.speech, ta: said.ta } }, reply: u ? { ...res.reply, understood: u } : res.reply };
}

// Speech engines offer several guesses. If the best-scored one has no place we know ("bus to ten unpaid")
// and another does ("bus to Teynampet"), the one with a real place is what was said.
export function bestHearing(texts, index) {
  const sure = x => parseUtterance(norm(hasTamil(x) ? fromTamil(x) : x), index, null, { tamil: hasTamil(x) });
  const [first, ...rest] = texts.filter(Boolean);
  const p = first && sure(first);
  if (!first || p.matches.some(m => m.score >= MATCH_SURE) || p.route || !p.unknown) return first;
  return rest.find(x => sure(x).matches.some(m => m.score >= MATCH_SURE)) || first;
}

// A train or metro trip that needs a change can take far longer than the bus that goes straight
// there (Guindy to Velachery: about an hour by train via Chennai Fort). Locals know that, so when the
// asked-for mode is much slower, answer with the faster ride and say why. Returns minutes slower, or 0.
export function slowerBy(own, fastest, now) {
  if (!own || !fastest) return 0;
  const diff = own.arr - fastest.arr;
  return diff >= Math.max(15, 0.4 * (fastest.arr - now)) ? diff : 0;
}

const ask = (state, slot, reply) => ok({ ...state, pending: { type: 'slot', slot } }, reply);
