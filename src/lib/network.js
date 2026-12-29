// The Chennai network: loading, place lookup and trip finding. Pure functions, no browser APIs.
//
// Times are minutes since today's midnight ("abs" minutes). A trip that starts yesterday after
// midnight (GTFS times past 24:00) or tomorrow is found by trying day offsets -1, 0 and +1.
// `weekday` is 0 = Monday ... 6 = Sunday, matching the service bit masks built from calendar.txt.

export const DAY = 1440;
const INF = 1e9;
export const km = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lng - b.lng) * 108.1);
// Timetables are Chennai times, so "now" is always India time (UTC+5:30), whatever the phone's
// time zone is set to (a judge's laptop abroad, a cloud test browser on UTC).
const IST_OFFSET = 330;
export const inIndia = (d = new Date()) => new Date(d.getTime() + (IST_OFFSET + d.getTimezoneOffset()) * 60000);
export const weekdayOf = (d = new Date()) => (inIndia(d).getDay() + 6) % 7;
export const minutesOf = (d = new Date()) => { const x = inIndia(d); return x.getHours() * 60 + x.getMinutes() + x.getSeconds() / 60; };

export function loadNetwork(json) {
  const stops = json.stops.map(([id, name, lat, lng, mode, full], i) => ({ i, id, name, lat, lng, mode, full: full || name }));
  const patterns = json.patterns.map(p => {
    const [label, mode, num] = json.routes[p.r]; // num: a suburban train's own number
    // The direct Central - Airport train via Koyambedu: a Green Line service (see rideOn).
    const through = mode === 'metro' && label.includes('–');
    return { ...p, label: through ? 'Green' : label, alandur: through ? p.s.findIndex(g => /alandur/i.test(stops[g].name)) : null, mode, num: num ?? null, svc: Array.isArray(p.v) ? p.v : null, svc0: Array.isArray(p.v) ? null : p.v };
  });
  const stopPats = stops.map(() => []);
  patterns.forEach((p, pi) => p.s.forEach((g, i) => { if (i < p.s.length - 1) stopPats[g].push(pi, i); }));
  const walks = json.walks.map(w => { const out = []; for (let k = 0; k < w.length; k += 2) out.push([w[k], w[k + 1]]); return out; });
  const stopById = new Map(stops.map(s => [s.id, s]));
  const places = json.places.map(p => ({ ...p, ref: `p:${p.id}` }));
  const placeById = new Map(places.map(p => [p.id, p]));
  const areas = places.filter(p => p.kind === 'area');
  const services = [...json.services];
  const estimated = fillMissingDays(patterns, services);
  return { meta: json.meta, services, stops, patterns, stopPats, walks, stopById, places, placeById, areas, fares: json.fares, estimated };
}

// The source timetable has no Sunday metro trips at all, but Chennai Metro runs every day. When a
// whole mode has no service on a day, borrow the nearest day's timetable for that mode only and
// remember it, so replies can say the times are estimated. Returns { metro: [6] } style.
function fillMissingDays(patterns, services) {
  const estimated = {};
  const svcOf = (p, k) => (p.svc ? p.svc[k] : p.svc0);
  for (const mode of ['metro', 'train', 'bus']) {
    const mine = patterns.filter(p => p.mode === mode);
    if (!mine.length) continue;
    const runsOn = d => mine.some(p => p.t.some((_, k) => (services[svcOf(p, k)] >> d) & 1));
    const missing = [0, 1, 2, 3, 4, 5, 6].filter(d => !runsOn(d));
    if (!missing.length || missing.length === 7) continue;
    const remap = new Map();
    const widen = s => {
      if (remap.has(s)) return remap.get(s);
      let mask = services[s];
      for (const d of missing) {
        // Sunday borrows Saturday; any other day borrows the closest day that runs.
        const from = [d === 6 ? 5 : d - 1, d + 1, d - 2, d + 2].find(x => x >= 0 && x <= 6 && !missing.includes(x));
        if (from != null && (mask >> from) & 1) mask |= 1 << d;
      }
      let idx = services.indexOf(mask);
      if (idx < 0) { idx = services.length; services.push(mask); }
      remap.set(s, idx);
      return idx;
    };
    for (const p of mine) {
      if (p.svc) p.svc = p.svc.map(widen); else p.svc0 = widen(p.svc0);
    }
    estimated[mode] = missing;
  }
  return estimated;
}
export const isEstimated = (net, mode, weekday) => Boolean(net.estimated?.[mode]?.includes(((weekday % 7) + 7) % 7));

// A place with no stop of the asked-for mode ("metro to T. Nagar") also gets that mode's stations
// within walking distance, so the answer can be a metro ride plus a short walk.
export function withModeStops(net, place, mode, maxKm = 1.6) {
  if (!place || !mode || mode === 'bus' || place.stops.some(x => net.stops[x.g].mode === mode)) return place;
  const extra = net.stops.filter(s => s.mode === mode && km(s, place) <= maxKm)
    .map(s => ({ g: s.i, walk: Math.max(1, Math.round(km(s, place) * 1.3 / 4.5 * 60)) }));
  return extra.length ? { ...place, stops: [...place.stops, ...extra] } : place;
}

// ---------- places ----------
// A place reference is a string: "p:t-nagar" (area or landmark), "s:adyar-depot" (one stop group),
// or "m:12,40" (several stop groups with the same name close together).
// Short name for speech; `full` gives the official name for the screen.
export function stopLabel(net, g, full = false) {
  const s = net.stops[g];
  const name = full ? displayName(s) : s.name;
  return s.mode === 'train' && !/station$/i.test(name) ? `${name} station` : name;
}
export const stopFull = (net, g) => stopLabel(net, g, true);

// Screen name for a stop. The feed's official names are clumsy ("Concorde Or Chellammal College",
// "Thiyagarayanagar Terminus"), so the screen uses the same short name the voice says, and adds the
// stop's other local name in brackets when it has one: "Concorde (Chellammal College)".
const titleCase = x => x.replace(/\b([a-z])([a-z]*)/gi, (_, a, b) => a.toUpperCase() + b.toLowerCase()).replace(/\b(Mtc|Tnhb|Rto|Gh|Iit|Clri)\b/g, m => m.toUpperCase());
export function displayName(s) {
  const parts = String(s.full || s.name).split(/\s+Or\s+/);
  const alt = parts.slice(1).map(titleCase).filter(a => !s.name.toLowerCase().includes(a.toLowerCase()));
  return alt.length && parts[0].toLowerCase().startsWith(s.name.toLowerCase().split(' ')[0]) ? `${s.name} (${alt.join(', ')})` : s.name;
}

export function nearestArea(net, pt, maxKm = 4) {
  let best = null;
  for (const a of net.areas) { const d = km(a, pt); if (d < maxKm && (!best || d < best.d)) best = { a, d }; }
  return best?.a ?? null;
}

export function resolve(net, ref) {
  if (!ref || typeof ref !== 'string') return null;
  const [kind, id] = [ref[0], ref.slice(2)];
  if (kind === 'p') {
    const p = net.placeById.get(id);
    if (!p) return null;
    return { ref, kind: p.kind, name: p.name, ta: p.ta, lat: p.lat, lng: p.lng, stops: p.stops.map(g => ({ g, walk: 0 })) };
  }
  const gs = kind === 's' ? [net.stopById.get(id)?.i] : id.split(',').map(Number);
  if (gs.some(g => g == null || !net.stops[g])) return null;
  const first = net.stops[gs[0]];
  const lat = gs.reduce((s, g) => s + net.stops[g].lat, 0) / gs.length;
  const lng = gs.reduce((s, g) => s + net.stops[g].lng, 0) / gs.length;
  // One stop: you can also walk a few minutes to the stops around it (other side of the road, the station).
  const list = gs.map(g => ({ g, walk: 0 }));
  if (gs.length === 1) for (const [h, w] of net.walks[gs[0]]) if (w <= 6) list.push({ g: h, walk: w });
  const area = nearestArea(net, { lat, lng }, 2);
  return { ref, kind: 'stop', name: stopLabel(net, gs[0]), fullName: stopFull(net, gs[0]), ta: area && first.name.toLowerCase().includes(area.name.toLowerCase()) ? area.ta : null,
    lat, lng, mode: first.mode, stops: list, area: area?.name ?? null };
}

export const refName = (net, ref) => { const r = resolve(net, ref); return r ? r.fullName || r.name : ''; };

export function nearestStop(net, lat, lng) {
  let best = null;
  for (const s of net.stops) { const d = km(s, { lat, lng }); if (!best || d < best.km) best = { id: s.id, ref: `s:${s.id}`, km: d }; }
  return best;
}

// ---------- trips ----------
const runs = (net, p, k, day) => {
  const svc = p.svc ? p.svc[k] : p.svc0;
  return (net.services[svc] >> ((day + 7) % 7)) & 1;
};

// Earliest departure of pattern p from stop index i at or after abs time T. Returns abs minutes or null.
export function earliestDep(net, p, i, T, weekday) {
  let best = null;
  for (let d = -1; d <= 1; d++) {
    const target = T - p.o[i] - DAY * d;
    let lo = 0, hi = p.t.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (p.t[m] < target) lo = m + 1; else hi = m; }
    for (let k = lo; k < p.t.length; k++) {
      if (runs(net, p, k, weekday + d)) {
        const dep = p.t[k] + p.o[i] + DAY * d;
        if (best == null || dep < best) best = dep;
        break;
      }
    }
    if (best != null && d < 1 && best < p.t[0] + p.o[i] + DAY * (d + 1)) break;
  }
  return best;
}

// The line a metro ride is on, as CMRL names it. The direct Central - Koyambedu - Airport train is a
// Green Line service that carries on along the Blue Line's tracks after Alandur, so a ride on it is
// "Green Line", unless the whole ride is between Alandur and the Airport, where every train is "Blue Line".
// Returns the pattern as this rider sees it; crosses = they pass Alandur and stay on.
export function rideOn(p, i, j) {
  if (p.alandur == null) return p;
  const out = p.alandur > p.s.length / 2; // Central to Airport; the other way Alandur comes early
  const tail = out ? i >= p.alandur : j <= p.alandur;
  return { ...p, label: tail ? 'Blue' : 'Green', crosses: !tail && i < p.alandur && j > p.alandur };
}

// Which stop to get off at for an area. An area is a circle of stops, and the first one a bus reaches is
// its edge: "Anna Nagar" meant V.O.C Nagar, 1.5 km short, when the same bus went closer 2 minutes later.
// Weighs a few more minutes on board against the walk to the middle. A stop named after the place
// ("T. Nagar Bus Stand", "Avadi Mosque") counts as nearer than it measures.
const STAY_ON_MAX = 10, WALK_PER_KM = 17;
export function bestStop(net, p, j, to) {
  if (to.kind !== 'area' || to.lat == null) return j;
  const plain = x => x.toLowerCase().replace(/[^a-z]/g, '');
  const names = [to.name, ...(net.placeById.get(to.ref?.slice(2))?.aliases || [])].map(plain).filter(x => x.length > 4);
  const cost = k => {
    const s = net.stops[p.s[k]], d = km(s, to), named = names.some(n => plain(s.name).includes(n) || plain(s.full || '').includes(n));
    return p.o[k] - p.o[j] + WALK_PER_KM * (named ? d / 2 : d);
  };
  const inside = new Set(to.stops.map(x => x.g));
  let best = j;
  for (let k = j + 1; k < p.s.length && p.o[k] - p.o[j] <= STAY_ON_MAX; k++) if (inside.has(p.s[k]) && cost(k) < cost(best)) best = k;
  return best;
}

// Every direct ride from any origin stop to any destination stop. One per route label, best first.
export function directOptions(net, from, to, T, weekday, { mode = null, horizon = 240, avoid = null } = {}) {
  const dest = new Map(to.stops.map(x => [x.g, x.walk]));
  const best = new Map();
  for (const o of from.stops) {
    const sp = net.stopPats[o.g];
    for (let k = 0; k < sp.length; k += 2) {
      const p = net.patterns[sp[k]], i = sp[k + 1];
      if (mode && p.mode !== mode) continue;
      let j = -1;
      for (let x = i + 1; x < p.s.length; x++) if (dest.has(p.s[x]) && p.s[x] !== o.g) { j = x; break; }
      if (j < 0) continue;
      j = bestStop(net, p, j, to);
      const seen = rideOn(p, i, j);
      if (avoid?.includes(`${p.mode}:${seen.label}`)) continue; // "any other way?"
      const dep = earliestDep(net, p, i, T + o.walk, weekday);
      if (dep == null || dep - T > horizon) continue;
      const arr = dep + p.o[j] - p.o[i] + dest.get(p.s[j]);
      const key = `${p.mode}:${seen.label}`;
      const cur = best.get(key);
      const deps = cur ? cur.deps : [];
      deps.push(dep, earliestDep(net, p, i, dep + 1, weekday));
      if (!cur || arr < cur.arr) best.set(key, { p: seen, pi: sp[k], i, j, from: o.g, to: p.s[j], walk: o.walk, dep, arr, deps });
    }
  }
  const list = [...best.values()].sort((a, b) => a.arr - b.arr || a.dep - b.dep);
  // "The next one": the following departure of the same route (each suburban train is its own pattern).
  for (const x of list) {
    const later = x.deps.filter(d => d != null && d > x.dep + 0.5);
    x.next = later.length && Math.min(...later) - x.dep < 120 ? Math.min(...later) : null;
    delete x.deps;
  }
  return list;
}

// Last direct departure on today's service day (late-night trips past midnight count as today).
export function lastDeparture(net, from, to, weekday, { mode = null } = {}) {
  const dest = new Set(to.stops.map(x => x.g));
  let best = null;
  for (const o of from.stops) {
    const sp = net.stopPats[o.g];
    for (let k = 0; k < sp.length; k += 2) {
      const p = net.patterns[sp[k]], i = sp[k + 1];
      if (mode && p.mode !== mode) continue;
      let j = -1;
      for (let x = i + 1; x < p.s.length; x++) if (dest.has(p.s[x]) && p.s[x] !== o.g) { j = x; break; }
      if (j < 0) continue;
      for (let t = p.t.length - 1; t >= 0; t--) {
        if (!runs(net, p, t, weekday)) continue;
        const dep = p.t[t] + p.o[i];
        if (!best || dep > best.dep) best = { p: rideOn(p, i, j), pi: sp[k], i, j, from: o.g, to: p.s[j], dep, arr: dep + p.o[j] - p.o[i] };
        break;
      }
    }
  }
  return best;
}

// "When does 21G come?": the next departure of one bus number near you, each direction.
export function routeAt(net, from, label, T, weekday) {
  const best = new Map();
  // People will walk further for a bus they know by number: look up to about 1.2 km away.
  // An area is wider than a stop, so allow a little more from its middle.
  const reach = from.kind === 'area' ? 1.8 : 1.2;
  const near = new Map(from.stops.map(o => [o.g, o.walk]));
  for (const s of net.stops) {
    const d = km(s, from);
    if (d <= reach && !near.has(s.i)) near.set(s.i, Math.max(1, Math.round(d * 1.3 / 4.5 * 60)));
  }
  for (const [g, walk] of near) {
    const o = { g, walk };
    const sp = net.stopPats[o.g];
    for (let k = 0; k < sp.length; k += 2) {
      const p = net.patterns[sp[k]], i = sp[k + 1];
      if (p.label !== label) continue;
      const dep = earliestDep(net, p, i, T + o.walk, weekday);
      if (dep == null || dep - T > 240) continue;
      const end = p.s[p.s.length - 1];
      const cur = best.get(end);
      if (!cur || dep < cur.dep) best.set(end, { p, pi: sp[k], i, from: o.g, walk: o.walk, dep });
    }
  }
  return [...best.values()].sort((a, b) => a.dep - b.dep);
}

export const routeExists = (net, label) => net.patterns.some(p => p.label === label);
export function nearestOnRoute(net, from, label) {
  let best = null;
  for (const p of net.patterns) if (p.label === label) for (const g of p.s) { const d = km(net.stops[g], from); if (!best || d < best.d) best = { g, d }; }
  return best;
}

// Trip planner: RAPTOR over route patterns, up to `maxRides` vehicles, with short walks between
// stops. Prefers fewer changes unless a change saves real time.
export function planTrip(net, from, to, T, weekday, { maxRides = 3, horizon = 300, changeCost = 8, mode = null, avoid = null } = {}) {
  const n = net.stops.length;
  const destWalk = new Map(to.stops.map(x => [x.g, x.walk]));
  const best = new Float64Array(n).fill(INF);
  const rounds = [];
  let tau = new Float64Array(n).fill(INF);
  let marked = new Set();
  const label0 = new Map();
  for (const o of from.stops) {
    const t = T + o.walk;
    if (t < tau[o.g]) { tau[o.g] = t; best[o.g] = t; label0.set(o.g, { type: 'start', walk: o.walk }); marked.add(o.g); }
  }
  rounds.push({ tau, label: label0 });
  let bound = T + horizon;
  for (let k = 1; k <= maxRides && marked.size; k++) {
    const prev = rounds[k - 1].tau;
    const cur = new Float64Array(n).fill(INF);
    const label = new Map();
    const queue = new Map();
    for (const g of marked) {
      const sp = net.stopPats[g];
      for (let q = 0; q < sp.length; q += 2) {
        const pi = sp[q], i = sp[q + 1];
        if (mode && !mode.includes(net.patterns[pi].mode)) continue; // "metro to X": metro rides only. A list allows several kinds
        if (avoid?.includes(`${net.patterns[pi].mode}:${net.patterns[pi].label}`)) continue;
        if (!queue.has(pi) || i < queue.get(pi)) queue.set(pi, i);
      }
    }
    const reached = new Set();
    for (const [pi, i0] of queue) {
      const p = net.patterns[pi];
      let start = null, b = -1;
      for (let i = i0; i < p.s.length; i++) {
        const g = p.s[i];
        if (start != null) {
          const arr = start + p.o[i];
          if (arr < best[g] && arr < bound) {
            cur[g] = arr; best[g] = arr; label.set(g, { type: 'ride', pi, b, a: i, start }); reached.add(g);
            if (destWalk.has(g)) bound = Math.min(bound, arr + destWalk.get(g) + changeCost * 2);
          }
        }
        if (prev[g] < INF && i < p.s.length - 1) {
          const ready = prev[g] + (k > 1 ? 2 : 0);
          if (start == null || ready < start + p.o[i]) {
            const dep = earliestDep(net, p, i, ready, weekday);
            if (dep != null && (start == null || dep < start + p.o[i])) { start = dep - p.o[i]; b = i; }
          }
        }
      }
    }
    // Walk from stops reached by a ride to stops nearby (bus stop <-> station). Each walk starts
    // from the ride itself, kept separately: a shorter walk to the same stop may replace its label,
    // and following that led to "walk, then walk" with no ride (it crashed 1 trip in 500).
    const rides = new Map(label), rideAt = new Map([...reached].map(g => [g, cur[g]]));
    for (const g of [...reached]) {
      for (const [h, w] of net.walks[g]) {
        const arr = rideAt.get(g) + w;
        if (arr < best[h] && arr < bound) { cur[h] = arr; best[h] = arr; label.set(h, { type: 'walk', from: g, w }); reached.add(h); }
      }
    }
    rounds.push({ tau: cur, label, rides, rideAt });
    marked = reached;
  }
  // Pick the best arrival, charging a little for each change.
  let pick = null;
  rounds.forEach((r, k) => {
    if (!k) return;
    for (const [g, w] of destWalk) {
      if (!r.rideAt.has(g)) continue;
      const arr = r.rideAt.get(g) + w;
      const score = arr + changeCost * (k - 1);
      if (!pick || score < pick.score) pick = { k, g, arr, score };
    }
  });
  if (!pick) return null;
  // Walk back through the labels to list the legs.
  const legs = [];
  let g = pick.g, k = pick.k, end = true;
  while (k > 0) {
    let lab = end ? rounds[k].rides.get(g) : rounds[k].label.get(g);
    end = false;
    if (lab.type === 'walk') { legs.unshift({ mode: 'walk', from: lab.from, to: g, minutes: lab.w }); g = lab.from; lab = rounds[k].rides.get(g); }
    const p = rideOn(net.patterns[lab.pi], lab.b, lab.a);
    legs.unshift({ mode: p.mode, label: p.label, p, pi: lab.pi, i: lab.b, j: lab.a, from: p.s[lab.b], to: p.s[lab.a],
      dep: lab.start + p.o[lab.b], arr: lab.start + p.o[lab.a] });
    g = p.s[lab.b]; k--;
  }
  // Stay on the last ride to the best stop for the area (see bestStop).
  const last = legs[legs.length - 1];
  let arr = pick.arr;
  if (last.mode !== 'walk') {
    const p = net.patterns[last.pi], j = bestStop(net, p, last.j, to);
    if (j !== last.j) {
      const seen = rideOn(p, last.i, j);
      arr += p.o[j] - p.o[last.j];
      Object.assign(last, { p: seen, label: seen.label, j, to: p.s[j], arr: last.dep + p.o[j] - p.o[last.i] });
    }
  }
  const startLab = rounds[0].label.get(g);
  const rides = legs.filter(l => l.mode !== 'walk');
  return { legs, rides: rides.length, dep: rides[0].dep, arr, walkStart: startLab?.walk ?? 0, from: g };
}

// For "which platform": the nearest station from which a train reaches the destination.
export function platformFor(net, from, to, T, weekday) {
  const stations = net.stops.filter(s => s.mode === 'train' && km(s, from) < 6).sort((a, b) => km(a, from) - km(b, from));
  const destStations = to.stops.filter(x => net.stops[x.g].mode === 'train');
  if (!destStations.length) {
    for (const s of net.stops) if (s.mode === 'train' && km(s, to) < 1.5) destStations.push({ g: s.i, walk: Math.round(km(s, to) * 15) });
  }
  if (!destStations.length) return null;
  for (const s of stations.slice(0, 15)) {
    // Time to get to a station that isn't close by (about 4 minutes per km by bus or auto).
    const reach = km(s, from) > 0.8 ? Math.round(km(s, from) * 4) : 0;
    const opts = directOptions(net, { stops: [{ g: s.i, walk: reach }] }, { stops: destStations }, T, weekday, { mode: 'train' });
    if (opts.length) {
      const o = opts.sort((a, b) => a.dep - b.dep)[0];
      return { ...o, station: s.i, platform: o.p.p?.[o.i] || null, distKm: km(s, from) };
    }
  }
  return null;
}

// When the vehicle will be `stopsAway` stops before the one you board at (schedule based).
export function stopsAwayTime(p, i, dep, stopsAway) {
  const back = Math.max(0, i - stopsAway);
  return i - stopsAway >= 0 ? dep - (p.o[i] - p.o[back]) : dep - 2 * stopsAway;
}

export const metroFare = (net, a, b) => net.fares[`${a}-${b}`] ?? null;

// "Metro ticket price to Airport" asked somewhere with no metro station, or where the trip needs a
// change of line: price it from the nearest station. Returns null when the metro doesn't go there.
export function metroFareNear(net, A, B) {
  const metro = net.stops.filter(s => s.mode === 'metro');
  const byKm = pt => metro.map(s => ({ s, km: km(s, pt) })).sort((x, y) => x.km - y.km);
  const own = new Set(B.stops.map(x => x.g));
  const near = byKm(B);
  const to = near.find(x => own.has(x.s.i)) || (near[0]?.km <= 2 ? near[0] : null);
  if (!to) return null;
  const from = byKm(A).filter(x => x.s.i !== to.s.i && metroFare(net, x.s.i, to.s.i));
  if (!from.length || from[0].km > 15) return null;
  // Two stations about as far away: the cheaper ride is the one people would take.
  const pick = from.filter(x => x.km <= from[0].km + 0.5)
    .sort((x, y) => metroFare(net, x.s.i, to.s.i) - metroFare(net, y.s.i, to.s.i) || x.km - y.km)[0];
  return { from: pick.s.i, to: to.s.i, fare: metroFare(net, pick.s.i, to.s.i), distKm: pick.km };
}
export const headsign = (net, p, full = false) => stopLabel(net, p.s[p.s.length - 1], full);

export function clock(abs) {
  const m = ((Math.round(abs) % DAY) + DAY) % DAY;
  const h = Math.floor(m / 60), mm = m % 60;
  const ap = h < 12 ? 'am' : 'pm';
  return `${h % 12 || 12}:${String(mm).padStart(2, '0')} ${ap}`;
}
