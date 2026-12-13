// Dialog engine: a pure function. (state, what the user said) -> (new state, reply).
// No browser APIs here, so the whole conversation can be tested in Node.
//
// ctx = { net, index, nowMin, weekday }: the loaded network, its place index, the time now
// (minutes since midnight) and the day (0 = Monday).
import { parseUtterance, findPlaces, isYes, isNo, norm, parseStopsAway, slotValue, sim } from './parser.js';
import { resolve, directOptions, planTrip, lastDeparture, platformFor, stopsAwayTime, nearestArea, km, routeAt, routeExists, nearestOnRoute } from './network.js';
import { R, POPULAR } from './reply.js';

export const CONFIDENCE_MIN = 0.6; // speech engine confidence below this: repeat back, never guess
export const MATCH_SURE = 0.92;    // place-name match below this: "Did you mean ...?"

// `origin` can be pre-filled from GPS or a saved stop, so we skip "Where are you now?".
export const initialState = (origin = null) => ({
  slots: { intent: null, origin, destination: null, mode: null }, // place ref, or array of refs if ambiguous
  pending: null, // {type:'slot'|'confirm'|'disambiguate', ...}
  last: null,    // last ride we answered with, used by "alert me"
  failures: 0
});

const withChips = (s, reply) => (s.failures >= 2 && !reply.chips ? { ...reply, chips: POPULAR } : reply);
const fail = (s, reply) => { const n = { ...s, failures: s.failures + 1 }; return { state: n, reply: withChips(n, reply) }; };
const ok = (state, reply) => ({ state: { ...state, failures: 0 }, reply });

// Called by the UI when nothing was heard for 5 seconds.
export function onSilence(state) {
  return fail(state, R.silence());
}

export function respond(state, { text, confidence = 1 }, ctx) {
  const t = norm(text);
  if (!t) return onSilence(state);
  const p = parseUtterance(t, ctx.index);

  if (p.intent === 'reset') return ok(initialState(state.slots.origin), R.welcome());
  if (p.intent === 'thanks' && !p.matches.length) return ok(state, R.thanks());
  if (p.intent === 'help' && !p.matches.length) return ok({ ...state, pending: null }, R.help());

  // 1. Waiting for yes/no on a guess
  if (state.pending?.type === 'confirm') {
    if (isYes(t)) return run({ ...state, pending: null, slots: state.pending.slots }, ctx);
    if (isNo(t) && !p.matches.length) return ok({ ...state, pending: null }, R.retry());
  }

  // 2. Correction: "No, I said Guindy" -> discard the last result, re-run with the new place
  if ((isNo(t) || /\bi said\b/.test(t)) && p.matches.length) {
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
    return ok({ ...state, pending: { type: 'confirm', slots: buildSlots(state, p) } }, R.confirm(m.refs[0].name));
  }

  // 5. Answering a question we just asked ("Where are you now?")
  if (state.pending?.type === 'slot') {
    const m = p.matches[0];
    if (!m) return fail(state, p.unknown ? R.unknownPlace(p.unknown) : state.pending.slot === 'origin' ? R.askOrigin() : R.askDestination());
    const slots = { ...state.slots, [state.pending.slot]: slotValue(m) };
    if (m.score < MATCH_SURE) return ok({ ...state, pending: { type: 'confirm', slots } }, R.confirm(m.refs[0].name));
    return run({ ...state, pending: null, slots }, ctx);
  }

  // 6. A fresh question
  if (p.routeUnknown && !p.destination) return fail(state, R.routeUnknown(p.routeUnknown));
  if (p.unknown && !p.destination && p.intent !== 'remind' && !p.route) return fail(state, R.unknownPlace(p.unknown));
  if (!p.matches.length && p.intent !== 'remind' && !p.route) return fail(state, R.notUnderstood());
  const slots = buildSlots(state, p);
  // A close-but-not-exact name ("Anna Nagr") is confirmed, not answered.
  const unsure = [p.destination, p.origin].find(m => m && m.score < MATCH_SURE);
  if (unsure) return ok({ ...state, pending: { type: 'confirm', slots } }, R.confirm(unsure.refs[0].name));
  return run({ ...state, slots }, ctx);
}

// Origin carries over between questions (the person is still in the same place).
function buildSlots(state, p) {
  return {
    intent: p.intent,
    origin: p.origin ? slotValue(p.origin) : state.slots.origin,
    destination: p.intent === 'remind' ? state.slots.destination : p.destination ? slotValue(p.destination) : null,
    stopsAway: parseStopsAway(p.text),
    route: p.route,
    mode: p.mode ?? (p.intent === 'platform' ? 'train' : null)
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
  const hit = findPlaces(t, ctx.index).matches.flatMap(m => m.refs).find(r => options.some(o => o.ref === r.ref));
  return hit?.ref ?? null;
}

function run(state, ctx) {
  const { net, nowMin: now, weekday } = ctx;
  const { intent, origin, destination, mode } = state.slots;

  if (intent === 'remind') {
    if (!state.last) return ok(state, R.needRideFirst());
    const n = state.slots.stopsAway ?? 2;
    const p = net.patterns[state.last.pi];
    const startsHere = state.last.i < n;
    const at = startsHere ? state.last.dep - 2 : stopsAwayTime(p, state.last.i, state.last.dep, n);
    return ok(state, R.reminder(net, { p }, n, at - now, startsHere));
  }
  if (intent === 'route' && !destination) {
    if (!origin) return ask(state, 'origin', R.askOrigin());
    const A = resolve(net, Array.isArray(origin) ? origin[0] : origin);
    if (!routeExists(net, state.slots.route)) return ok(state, R.routeUnknown(state.slots.route));
    const list = routeAt(net, A, state.slots.route, now, weekday);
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
  const A = resolve(net, origin), B = resolve(net, destination);
  if (!A) return ask({ ...state, slots: { ...state.slots, origin: null } }, 'origin', R.askOrigin());
  if (!B) return ask(state, 'destination', R.askDestination());
  if (A.ref === B.ref || km(A, B) < 0.25) return ask(state, 'destination', R.samePlace());

  const remember = (o, reply) => ok({ ...state, last: o ? { pi: o.pi, i: o.i, dep: o.dep } : state.last }, reply);
  const night = () => {
    const last = lastDeparture(net, A, B, weekday, { mode });
    const first = directOptions(net, A, B, now, weekday, { mode, horizon: 1440 }).sort((a, b) => a.dep - b.dep)[0];
    if (!last && !first) return ok(state, R.notFound(B, mode));
    return ok(state, R.night(net, last, first, B, now, mode));
  };

  if (intent === 'platform') {
    const hit = platformFor(net, A, B, now, weekday);
    if (!hit) return ok(state, R.noTrain(B));
    if (hit.dep - now > 180) return night();
    return remember(hit, R.platform(net, hit, B, now));
  }

  if (intent === 'last') {
    const hit = lastDeparture(net, A, B, weekday, { mode }) || lastDeparture(net, A, B, weekday);
    if (!hit) {
      const trip = planTrip(net, A, B, now, weekday);
      return trip ? remember(trip.legs.find(l => l.mode !== 'walk'), R.plan(net, trip, B, now, mode)) : ok(state, R.notFound(B, mode));
    }
    return remember(hit.dep >= now ? hit : null, R.last(net, hit, A, B, now));
  }

  const viaPlan = () => {
    const trip = planTrip(net, A, B, now, weekday);
    if (!trip || trip.dep - now > 120) return night();
    return remember(trip.legs.find(l => l.mode !== 'walk'), R.plan(net, trip, B, now, mode));
  };
  if (intent === 'plan') return viaPlan();

  if (intent === 'route') {
    const all = directOptions(net, A, B, now, weekday, { horizon: 180 });
    const mine = all.find(o => o.p.label === state.slots.route);
    if (mine) return remember(mine, R.next(net, mine, all.filter(o => o !== mine), A, B, now, null));
    return ok(state, R.routeNotThere(net, state.slots.route, B, all[0], now));
  }

  if (intent === 'fare') {
    const all = directOptions(net, A, B, now, weekday, { horizon: 180 });
    const pick = (mode && all.find(o => o.p.mode === mode)) || all.find(o => o.p.mode === 'metro') || all[0];
    if (pick) return remember(pick, R.fare(net, pick, B, now));
    return viaPlan();
  }

  // intent === 'next'
  const opts = directOptions(net, A, B, now, weekday, { horizon: 120 });
  if (!opts.length) return viaPlan();
  const mine = mode ? opts.filter(o => o.p.mode === mode) : opts;
  const best = (mine.length ? mine : opts)[0];
  const others = opts.filter(o => o !== best);
  return remember(best, R.next(net, best, others, A, B, now, mode));
}

const ask = (state, slot, reply) => ok({ ...state, pending: { type: 'slot', slot } }, reply);
