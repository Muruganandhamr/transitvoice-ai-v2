// Trip guide engine: walk to the stop -> wait -> ride -> (change) -> arrive.
// Pure functions, no browser APIs, so a whole trip can be tested in Node with made-up GPS points.
//
// It follows the RIDER's phone, not the bus: there is no live bus feed. Two sources, in this order:
//   1. GPS from the phone, matched to the line of stops the bus or train follows.
//   2. No GPS (underground metro, location off): count on from the last known place by the timetable,
//      and say it is an estimate. An estimate never says "get down now".
// Every automatic step also has a button, so the guide works with GPS switched off.
//
// Times are the same "abs" minutes as network.js. `pos` is { lat, lng, acc (metres), speed (m/s or null) }.
import { km, resolve, directOptions, planTrip, stopLabel, DAY } from './network.js';

export const metres = (a, b) => km(a, b) * 1000;
const AT_STOP = 70;        // this close to a stop counts as being there (plus GPS error, up to 60 m)
const GPS_STALE = 1.5;     // minutes without a usable fix before the timetable takes over
const MOVING = 3.5;        // m/s: faster than walking, so probably in a vehicle
const ROLL = 4;            // minutes past the scheduled time before the guide looks at the next bus
const GET_OFF = { bus: 250, metro: 300, train: 400 }; // metres before the stop to say "get down here"

const legOf = l => ({ mode: l.mode, label: l.label, pi: l.pi, i: l.i, j: l.j, from: l.from, to: l.to, dep: l.dep, arr: l.arr });
export const legFromOption = o => legOf({ mode: o.p.mode, label: o.p.label, ...o });

// trip: { legs } from planTrip, or one ride from directOptions (see tripOf in dialog.js).
export function startJourney(net, trip, fromRef, toRef, now, weekday) {
  const from = typeof fromRef === 'string' ? resolve(net, fromRef) : fromRef;
  const to = resolve(net, toRef);
  const legs = [], steps = [];
  for (const l of trip.legs) {
    if (l.mode === 'walk') { steps.push({ type: 'walk', g: l.to }); continue; }
    if (!legs.length) steps.push({ type: 'walk', g: l.from, first: true });
    legs.push(legOf(l));
    steps.push({ type: 'wait', leg: legs.length - 1 }, { type: 'ride', leg: legs.length - 1 });
  }
  // An area ("Velachery") ends at the stop. A landmark or an exact stop may need a short walk after it.
  const end = net.stops[legs.at(-1).to];
  if (to.kind !== 'area' && metres(end, to) > 150) steps.push({ type: 'walk', place: true });
  steps.push({ type: 'done' });
  // Already standing at the exact stop? Skip the walk. The first GPS fix can still bring it back.
  const there = from?.kind === 'stop' && from.stops.some(s => s.g === legs[0].from && !s.walk);
  return {
    v: 1, built: net.meta?.built ?? null, weekday, startedAt: now, legs, steps, at: there ? 1 : 0,
    to: { ref: toRef, name: to.name, lat: to.lat, lng: to.lng },
    k: null, off: null, offAt: null,      // while riding: last stop reached, and place on the timetable
    said: 0, stray: null, lost: false,    // alerts given on this ride, when it left the route
    getOff: null, checked: false,         // time "get down here" was said; first fix seen
    fix: null, fixAt: null                // last usable GPS fix
  };
}

export const step = j => j.steps[j.at];
export const legNow = j => { const s = step(j); return s.leg != null ? j.legs[s.leg] : null; };
// After midnight the clock restarts at 0; a trip that began at 11:50 pm carries on past 1440.
export const tripClock = (j, now) => (now < j.startedAt - 720 ? now + DAY : now);
const target = (net, j) => { const s = step(j); return s.type === 'walk' ? (s.place ? j.to : net.stops[s.g]) : null; };
const gpsFresh = (j, now) => j.fixAt != null && now - j.fixAt <= GPS_STALE;

// Boarding one or two stops before the end already says so, so those alerts count as given.
const ridden = j => { const l = legNow(j); return { ...j, said: l.j - j.k <= 1 ? 2 : l.j - j.k === 2 ? 1 : 0 }; };

function enter(net, j, at, now) {
  const n = { ...j, at, k: null, off: null, offAt: null, said: 0, stray: null, lost: false, getOff: null, closest: null, late: 0 };
  const s = n.steps[at];
  if (s.type === 'wait') return retime(net, n, now);
  if (s.type === 'ride') { const l = n.legs[s.leg]; return ridden({ ...n, k: l.i, off: net.patterns[l.pi].o[l.i], offAt: now }); }
  return n;
}

// Every ride of the same kind that goes from this stop to where this leg ends, soonest first, one
// per bus number. At a real stop you take whichever comes, not the one the planner picked.
export function ridesHere(net, j, now) {
  const l = legNow(j);
  if (!l) return [];
  const last = step(j).leg === j.legs.length - 1;
  const dest = last ? resolve(net, j.to.ref) : null;
  const ends = dest && dest.stops.some(s => s.g === l.to) ? dest.stops : [{ g: l.to, walk: 0 }];
  return directOptions(net, { stops: [{ g: l.from, walk: 0 }] }, { stops: ends }, now, j.weekday, { mode: l.mode, horizon: 90 })
    .sort((a, b) => a.dep - b.dep);
}

// At a change, or when the planned bus is well past its time, use the next ride that really is ahead.
function retime(net, j, now) {
  const l = legNow(j);
  if (l.dep >= now - 0.5) return j;
  const list = ridesHere(net, j, now).sort((a, b) => a.arr - b.arr);
  const pick = list.find(o => o.p.label === l.label && o.arr <= list[0].arr + 5) || list[0];
  if (!pick) return { ...j, none: true };
  const legs = [...j.legs]; legs[step(j).leg] = legFromOption(pick);
  return { ...j, legs, none: false };
}

// ---------- matching a GPS point to the route ----------
function along(a, b, p) {
  const x = q => q.lng * 108.1, y = q => q.lat * 111.2;
  const dx = x(b) - x(a), dy = y(b) - y(a), len2 = dx * dx + dy * dy;
  const f = len2 ? Math.max(0, Math.min(1, ((x(p) - x(a)) * dx + (y(p) - y(a)) * dy) / len2)) : 0;
  return { f, away: Math.hypot(x(p) - x(a) - f * dx, y(p) - y(a) - f * dy) * 1000, len: Math.sqrt(len2) * 1000 };
}
// Where on the pattern the phone is, looking only ahead of the last known stop. The next few stops
// are tried first, so a road the bus uses twice doesn't jump the count forward.
// Skipping further ahead (after a gap in GPS) must fit the time passed: many routes loop back close to
// a later stop, and jumping there would say "get down" far too early. `reach`: furthest believable time.
export function match(net, l, k0, pos, reach = Infinity) {
  const p = net.patterns[l.pi], at = k => net.stops[p.s[k]];
  for (const end of [Math.min(k0 + 4, l.j), l.j]) {
    let best = null;
    for (let k = k0; k < end; k++) {
      if (k > k0 && p.o[k] > reach) break;
      const m = along(at(k), at(k + 1), pos);
      // Roads bend between stops, so a long gap between stops gets more room.
      if (m.away > Math.max(350, 0.35 * m.len) + Math.min(pos.acc || 0, 100)) continue;
      const cost = m.away + 40 * (k - k0);
      if (!best || cost < best.cost) best = { k, f: m.f, len: m.len, cost };
    }
    if (best) {
      const off = p.o[best.k] + best.f * (p.o[best.k + 1] - p.o[best.k]);
      const near = (1 - best.f) * best.len < AT_STOP;
      return { k: near ? best.k + 1 : best.k, off, gone: metres(at(k0), pos) };
    }
  }
  return null;
}

// ---------- the ride so far ----------
// { left: stops to go, next: stop index, live: from GPS?, mins: minutes to go }
export function progress(net, j, now) {
  const l = legNow(j), p = net.patterns[l.pi];
  const live = gpsFresh(j, now) && !j.lost;
  let k = j.k ?? l.i, off = j.off ?? p.o[l.i];
  if (!live && j.offAt != null) {
    off = Math.min(off + Math.max(0, now - j.offAt), p.o[l.j]);
    // An estimate never claims the last stop has been reached; only GPS or the rider can say that.
    while (k < l.j - 1 && p.o[k + 1] <= off) k++;
  }
  return { k, left: Math.max(j.getOff != null ? 0 : 1, l.j - k), next: Math.min(k + 1, l.j), live, mins: Math.max(0, p.o[l.j] - off),
    due: !live && off >= p.o[l.j] };
}

export function walkInfo(net, j, now) {
  const t = target(net, j);
  return { lat: t.lat, lng: t.lng, g: step(j).g ?? null, m: gpsFresh(j, now) && j.fix ? metres(j.fix, t) : null };
}

// ---------- one tick ----------
// Called with every GPS fix and every few seconds. Returns the new journey and what to say:
//   { type: 'atStop' | 'boarded' | 'late' | 'ready' | 'next' | 'due' | 'getOff' | 'passed' | 'offRoute' | 'far' | 'arrived' | 'step' }
export function update(net, j0, { now: clock, pos = null }) {
  const now = tripClock(j0, clock), events = [];
  let j = j0;
  const say = (type, extra) => events.push({ type, ...extra });
  const usable = pos && (pos.acc == null || pos.acc <= 250);
  let speed = 0, prev = j.fix;
  if (usable) {
    // Not every phone reports speed. Work it out over 5 seconds or more: one-second steps are mostly noise.
    const base = j.base, secs = base ? (now - base.t) * 60 : 0;
    speed = pos.speed ?? (secs >= 5 && secs < 60 ? metres(base, pos) / secs : secs < 5 && prev ? prev.speed || 0 : 0);
    j = { ...j, fix: { lat: pos.lat, lng: pos.lng, speed }, fixAt: now, base: !base || secs >= 5 ? { lat: pos.lat, lng: pos.lng, t: now } : base };
  }
  const near = t => metres(pos, t) <= AT_STOP + Math.min(pos.acc || 0, 60);

  // Carried past the stop: still moving fast, and getting further away, just after "get down here".
  const left = j.leftAt;
  if (usable && left && now - left.t < 3 && speed > MOVING && !j.passed) {
    const s = net.stops[left.g];
    if (metres(pos, s) > 500 && prev && metres(pos, s) > metres(prev, s) && step(j).type !== 'wait' && step(j).type !== 'ride') {
      j = { ...j, passed: true }; say('passed', { g: left.g });
    }
  }

  const s = step(j);
  if (s.type === 'walk' && usable) {
    const t = target(net, j), d = metres(pos, t);
    if (near(t)) {
      const first = !j.checked;
      j = enter(net, { ...j, checked: true }, j.at + 1, now);
      say(step(j).type === 'done' ? 'arrived' : 'atStop', { first });
    } else if (!j.checked) {
      j = { ...j, checked: true, far: s.first && d > 2500 };
      if (j.far) say('far', { m: d });
    } else if (j.far && d < 2000) j = { ...j, far: false };
  } else if (s.type === 'wait') {
    const l = legNow(j), stop = net.stops[l.from];
    if (usable) {
      const d = metres(pos, stop);
      const hop = d > 100 && near(net.stops[l.to]) && metres(pos, net.stops[l.to]) < d; // a one-stop ride is over before it is noticed
      const m = hop || (d > 180 + Math.min(pos.acc || 0, 100) && speed >= MOVING) ? match(net, l, l.i, pos, hop ? undefined : net.patterns[l.pi].o[l.i] + Math.max(5, now - l.dep + 5)) : null;
      if (!j.checked && d > 250) {
        // The rider said "I'm at Adyar depot" but the phone is somewhere else: show the walk first.
        const w = j.steps.findIndex(x => x.first);
        j = { ...j, checked: true, at: w >= 0 ? w : j.at, far: d > 2500 };
        if (j.far) say('far', { m: d }); else say('step');
        return { j, events };
      }
      j = { ...j, checked: true };
      if (m && (m.k > l.i || m.off > net.patterns[l.pi].o[l.i])) {
        j = ridden({ ...enter(net, j, j.at + 1, now), k: m.k, off: m.off });
        say('boarded', { auto: true });
        return { j, events };
      }
    }
    if (!j.none && now > l.dep + ROLL) {
      const old = l; j = retime(net, j, now);
      j = { ...j, late: (j.late || 0) + 1 };
      if (j.late <= 2 || j.none) say('late', { old, none: Boolean(j.none) }); // after that, only on screen
    }
  } else if (s.type === 'ride') {
    const l = legNow(j), p = net.patterns[l.pi], end = net.stops[l.to];
    if (usable) {
      const m = match(net, l, j.k ?? l.i, pos, (j.off ?? p.o[l.i]) + Math.max(5, 2.5 * (now - (j.offAt ?? now)))), d = metres(pos, end);
      if (m) {
        const k = Math.max(j.k ?? l.i, m.k);
        // A timetable estimate can run ahead of the bus. When GPS says otherwise, allow the alerts again.
        const back = l.j - k > 2 ? 0 : l.j - k === 2 ? Math.min(j.said, 1) : j.said;
        j = { ...j, k, off: m.off, offAt: now, stray: null, lost: false, said: j.getOff != null ? j.said : back };
      } else if (d > 600 && j.getOff == null) {
        // Away from the route for a minute and a half, not for one bad fix.
        j = { ...j, stray: j.stray ?? now };
        if (!j.lost && now - j.stray >= 1.5) { j = { ...j, lost: true }; say('offRoute'); }
      }
      const nearly = l.j - j.k <= 1;
      if (j.getOff == null && nearly && d <= GET_OFF[l.mode]) {
        j = { ...j, getOff: now, said: 3 }; say('getOff');
      } else if (j.getOff != null) {
        // Coming back to the stop after all (the road looped round): take the warning back.
        if (j.passed && d <= GET_OFF[l.mode]) { j = { ...j, passed: false, closest: d, getOff: now }; say('getOff'); }
        j = { ...j, closest: Math.min(j.closest ?? d, d) }; // how near it got: noise alone must not read as "passed"
        if (d > 450 && d > j.closest + 250 && speed > MOVING && prev && d > metres(prev, end) && !j.passed) { j = { ...j, passed: true }; say('passed', { g: l.to }); }
        else if (now - j.getOff >= 0.75 && d <= 150 && speed < 2 && !j.passed) {
          j = { ...enter(net, { ...j, leftAt: { g: l.to, t: now } }, j.at + 1, now) };
          say(step(j).type === 'done' ? 'arrived' : 'step');
          return { j, events };
        }
      }
    }
    if (j.getOff == null && !j.lost) {
      const g = progress(net, j, now);
      const level = g.due ? 2.5 : g.left <= 1 ? 2 : g.left === 2 && l.j - l.i >= 4 ? 1 : 0;
      if (level > j.said) {
        j = { ...j, said: level };
        say(level === 2.5 ? 'due' : level === 2 ? 'next' : 'ready', { live: g.live });
      }
    }
  }
  return { j, events };
}

// ---------- what the rider taps or says ----------
// 'next' does the obvious thing for the current step: at the stop / on the bus / got down.
export function act(net, j, action, clock, arg = null) {
  const now = tripClock(j, clock), s = step(j);
  const move = (at, extra = {}) => {
    const n = { ...enter(net, { ...j, checked: true, far: false, passed: false, leftAt: null }, at, now), ...extra };
    const type = { done: 'arrived', wait: 'atStop', ride: 'boarded', walk: 'step' }[step(n).type];
    return { j: n, events: [{ type, tapped: true }] };
  };
  if (action === 'next' && s.type !== 'done') return move(j.at + 1);
  if (action === 'back' && j.at > 0) return move(j.at - 1); // a wrong tap on a moving bus
  if (action === 'board' && s.type === 'wait') {
    // "I'm on 5B": a different bus that also goes there. Count that bus's stops instead.
    if (arg) { const legs = [...j.legs]; legs[s.leg] = legFromOption(arg); j = { ...j, legs, none: false }; }
    return move(j.at + 1);
  }
  if (action === 'here' && s.type === 'ride') {
    // "We're at Guindy now": set the count by hand (metro announcements, station boards).
    const l = legNow(j), p = net.patterns[l.pi];
    if (arg >= l.j) return move(j.at + 1);
    return { j: { ...j, k: arg, off: p.o[arg], offAt: now, said: 0, getOff: null, closest: null }, events: [] };
  }
  return { j, events: [] };
}

// A fresh plan to the same place from the phone's position (or from the stop the rider is at).
export function replan(net, j, clock, { after = null } = {}) {
  const now = tripClock(j, clock), s = step(j), l = legNow(j);
  const here = gpsFresh(j, now) && j.fix ? j.fix
    : s.type === 'ride' ? net.stops[net.patterns[l.pi].s[progress(net, j, now).next]]
    : s.type === 'wait' ? net.stops[l.from] : j.leftAt ? net.stops[j.leftAt.g] : null;
  if (!here) return null;
  const to = resolve(net, j.to.ref);
  if (metres(here, to) < 300) return null;
  for (const reach of [1, 2.5]) {
    const stops = net.stops.map(x => ({ g: x.i, d: km(x, here) })).filter(x => x.d <= reach).sort((a, b) => a.d - b.d).slice(0, 25)
      .map(x => ({ g: x.g, walk: x.d < 0.08 ? 0 : Math.max(1, Math.round(x.d * 1.3 / 4.5 * 60)) }));
    if (!stops.length) continue;
    const trip = planTrip(net, { stops }, to, Math.max(now, after ?? 0), j.weekday);
    if (!trip) continue;
    const n = startJourney(net, trip, { kind: 'gps', stops }, j.to.ref, now, j.weekday);
    return { ...n, startedAt: j.startedAt, fix: j.fix, fixAt: j.fixAt, checked: Boolean(j.fix) };
  }
  return null;
}

export function reachAt(net, j, clock) {
  const now = tripClock(j, clock), s = step(j), l = legNow(j);
  if (s.type === 'done') return null;
  if (s.type === 'ride') {
    const eta = now + progress(net, j, now).mins;
    const rest = j.legs.slice(s.leg + 1);
    return rest.length ? (rest[0].dep >= eta ? rest.at(-1).arr : null) : eta;
  }
  const next = l ?? j.legs[j.steps.slice(j.at).find(x => x.leg != null)?.leg];
  return next ? (next.dep >= now - ROLL ? j.legs.at(-1).arr : null) : null;
}

// ---------- what was said during a trip ----------
// `t` is normalised text (Tamil already turned into romanised words), `raw` is what the phone heard.
const CMD = [
  ['end', /\b(end|stop|cancel|quit|finish|close) (the |this |my )?(trip|navigation|journey|guide|guiding)\b|^(cancel|quit|stop|start over)$/, /பயணத்தை\s*(முடி|நிறுத்து)|^நிறுத்து/],
  ['again', /\b(repeat|say (it |that )?again|once more|pardon|tell me again)\b/, /(மீண்டும்|மறுபடி|திரும்ப).*(சொல்)/],
  ['offNow', /^(ok |okay |yes )?(i |i ve |i have |we |we ve )?(just |have )?(got|get|gotten|came|climbed) (down|off)( now| here)?$|\biran?g+(iten|itten|idden|iyachu)\b/, /இறங்கி(ட்டேன்|விட்டேன்|யாச்சு)/],
  ['missed', /\b(miss|missed|didn t come|did not come|not come|hasn t come|not coming|varala|varalai|left already|already left|another (bus|way|route|train)|other (bus|way|route))\b/, /வரல|வரவில்லை|போயிடுச்சு|போய்விட்டது|வேறு?\s*(வழி|பஸ்)/],
  ['onNow', /\b(i m|i am|we are|we re|im) (on|in|inside)\b|^(ok |okay |yes )?(i |i ve |i have |we )?(just )?(got|get) (on|in)( it| now| the (bus|train|metro))?$|\bboarded\b|\ber(iten|itten|idden|iyachu)\b/, /ஏறி(ட்டேன்|விட்டேன்|யாச்சு)/],
  ['getOffAt', /\b(where|which stop|when).*(get (down|off)|getting (down|off)|my stop)\b|\benga (iran?g+\w*)|\bmy stop\b/, /எங்கே?.*இறங்க|எப்போ.*இறங்க/],
  ['atStop', /\b(i m|i am|im|we re|we are) (at|near) (the |my )?(stop|station|bus stop|platform)\b|\b(reached|arrived)\b|\bvandhuten\b/, /வந்து(ட்டேன்|விட்டேன்)/],
  ['status', /\b(how many|how much|how long|how far|evlo|evvalavu|what now|what next|what should i|what do i|where am i|next stop|stops|status|when)\b/, /எத்தனை|எவ்வளவு|எங்கே\s*இருக்|அடுத்த\s*(ஸ்டாப்|நிறுத்த)/]
];
export function command(t, raw = '') {
  for (const [name, en, ta] of CMD) if (en.test(t) || ta.test(raw)) return name;
  return null;
}

// ---------- saved trips ----------
// Phones drop background tabs (opening the walking map is enough), so a trip survives a reload.
// Stop numbers change when the timetable is rebuilt, so a trip saved on older data is dropped.
export function usable(net, j, clock) {
  if (!j || j.v !== 1 || j.built !== (net.meta?.built ?? null)) return false;
  const now = tripClock(j, clock);
  return now >= j.startedAt - 1 && now - j.startedAt < 240 && step(j)?.type !== 'done' && j.legs.every(l => net.patterns[l.pi]);
}

// Stop names of the ride, for the list on screen.
export const rideStops = (net, l) => net.patterns[l.pi].s.slice(l.i, l.j + 1).map((g, n) => ({ k: l.i + n, g, name: stopLabel(net, g) }));
