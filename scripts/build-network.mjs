// Builds public/data/network.json from the ChennaiGTFS unified feed.
//
//   npm run data:fetch   downloads and unpacks the feed into .gtfs/
//   npm run data:build   runs this script
//
// The output is small enough for the browser (no server needed) because every GTFS route
// pattern (same stops, same timing between stops) is stored once, with only its start times.
// Data: ChennaiGTFS by Ungal Soththu (github.com/ungalsoththu/ChennaiGTFS), ODbL/PDDL.
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { checkNetwork, dropMisplacedStops } from './check-network.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FEED = process.argv[2] || join(ROOT, '.gtfs');
const OUT = join(ROOT, 'public', 'data', 'network.json');
if (!existsSync(join(FEED, 'stops.txt'))) {
  console.error(`No GTFS feed in ${FEED}. Run "npm run data:fetch" first.`);
  process.exit(1);
}

// ---------- CSV (RFC 4180, quoted fields allowed) ----------
function* csv(file) {
  const text = readFileSync(join(FEED, file), 'utf8').replace(/^﻿/, '');
  let i = 0, header = null;
  const n = text.length;
  while (i < n) {
    const row = [];
    let field = '', q = false;
    for (; i < n; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
        else field += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; i++; break; }
      else field += c;
    }
    row.push(field);
    if (row.length === 1 && row[0] === '') continue;
    if (!header) { header = row.map(h => h.trim()); continue; }
    const o = {};
    header.forEach((h, k) => { o[h] = (row[k] ?? '').trim(); });
    yield o;
  }
}

const toMin = t => { const [h, m, s] = t.split(':').map(Number); return h * 60 + m + (s || 0) / 60; };
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lng - b.lng) * 108.1);
const key = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// "GUINDY" -> "Guindy", "CHENNAI BEACH JN." -> "Chennai Beach Jn.", but keep "Mgr", "T. Nagar" as they are.
function tidy(name) {
  let s = name.replace(/\s+/g, ' ').trim().replace(/\s*\((depot|bus stand|terminus|bus terminus)\)/i, ' $1');
  s = s.replace(/PURATCHI THALAIVAR DR\.?\s*M\.?\s*G\.?\s*RAMACHANDRAN/i, 'MGR')
       .replace(/PURATCHI THALAIVI DR\.?\s*J\.?\s*JAYALALITHAA/i, '');
  if (s === s.toUpperCase()) s = s.toLowerCase().replace(/(^|[\s.(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
  s = s.replace(/\bMgr\b/g, 'MGR').replace(/\bCmbt\b/g, 'CMBT').replace(/\bIit\b/g, 'IIT').replace(/\s+/g, ' ').trim();
  return s;
}

// Short, everyday names for the screen and for speech. The full official name stays searchable.
const SHORT = {
  'thiyagarayanagar terminus': 'T. Nagar Bus Stand', 'island ground terminus': 'Island Grounds',
  'thirusoolam national airport': 'Tirusulam Airport', 'meeanambakkam international airport': 'Airport',
  'chennai park town': 'Park Town', 'arignar anna alandur metro': 'Alandur Metro', 'mgr central metro': 'Central Metro',
  'st thomas mount metro': 'St. Thomas Mount Metro', 'anna square bus terminus one': 'Anna Square',
  'all india radio light house': 'Light House', 'wimco nagar depot station metro': 'Wimco Nagar Depot Metro', 'mangalapuram near perambur': 'Mangalapuram'
};
const TYPO = [[/Perungalatgur/g, 'Perungalathur'], [/Saiadapet/g, 'Saidapet'], [/Vellacherry/g, 'Velachery'], [/Pearmbur/g, 'Perambur'], [/Aynavaram/g, 'Ayanavaram']];
function shortName(full) {
  let s = full;
  for (const [re, to] of TYPO) s = s.replace(re, to);
  const k = s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (SHORT[k]) return SHORT[k];
  s = s.split(/\s+Or\s+|\s*\/\s*/)[0];                         // "Concorde Or Chellammal College" -> "Concorde"
  s = s.replace(/^M\.?\s?G\.?\s?R\.?\s*(?=Koyambedu|Central)/i, '') // "M.G.R.Koyambedu" -> "Koyambedu"
       .replace(/^MGR\s+(?=Central)/, '')
       .replace(/\s+(Bus\s+Terminus|B\.\s?T\.?|Terminus)(\s+one)?$/i, ' Bus Stand')
       .replace(/\s+Railway Station$/i, ' Station')
       .replace(/\s+-\s+.*$/, '')
       .replace(/\s*\([^)]*\)\s*/g, ' ')                          // "2nd Main Road (Kaliyappa Hospital)"
       .replace(/'S\b/g, "'s")
       .replace(/\b([b-df-hj-np-tv-z]{2,4})\b/gi, w => w.toUpperCase()) // Bsnl, Mmda, Kk -> BSNL, MMDA, KK
       .replace(/\bKK Nagar\b/, 'K.K. Nagar').replace(/\bSt\.?\s*Thomas/i, 'St. Thomas')
       .replace(/\s+/g, ' ').trim();
  return s || full;
}

// ---------- read feed ----------
const stopsRaw = new Map();
for (const s of csv('stops.txt')) stopsRaw.set(s.stop_id, s);
const routesRaw = new Map();
for (const r of csv('routes.txt')) routesRaw.set(r.route_id, r);
const trips = new Map();
for (const t of csv('trips.txt')) trips.set(t.trip_id, t);
const calendar = new Map();
for (const c of csv('calendar.txt')) {
  const mask = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
    .map((d, i) => (c[d] === '1' ? 1 << i : 0)).reduce((a, b) => a | b, 0);
  calendar.set(c.service_id, mask);
}

const modeOf = r => (r.route_id.startsWith('CMRL') ? 'metro' : r.route_id.startsWith('SRR') ? 'train' : 'bus');

// ---------- stop groups ----------
// Rail: one group per station (platform stops share a parent). Bus: same name within 500 m
// (one stop on each side of the road) becomes one group.
const stationOf = id => {
  const s = stopsRaw.get(id);
  if (!s) return id;
  return s.parent_station && stopsRaw.has(s.parent_station) ? s.parent_station : id;
};
const usedStops = new Set();
const tripStops = new Map();
// The feed's metro timetable is from 2021. Its trips are only read for the minutes between
// stations; the service itself comes from data/metro.json (CMRL's current timings sheet).
const oldMetro = new Map();
console.log('Reading stop_times.txt…');
for (const st of csv('stop_times.txt')) {
  const t = st.departure_time || st.arrival_time;
  if (!t || !trips.has(st.trip_id)) continue;
  if (trips.get(st.trip_id).route_id.startsWith('CMRL')) {
    (oldMetro.get(st.trip_id) || oldMetro.set(st.trip_id, []).get(st.trip_id)).push([Number(st.stop_sequence), stationOf(st.stop_id), toMin(t)]);
    continue;
  }
  usedStops.add(st.stop_id);
  let list = tripStops.get(st.trip_id);
  if (!list) tripStops.set(st.trip_id, (list = []));
  list.push([Number(st.stop_sequence), st.stop_id, toMin(t)]);
}

// ---------- metro from CMRL's timings sheet ----------
const metroCfg = JSON.parse(readFileSync(join(ROOT, 'data', 'metro.json'), 'utf8'));
const metroStation = new Map();
for (const [id, s] of stopsRaw) if (id.startsWith('CMRL') && !s.parent_station) metroStation.set(key(s.stop_name), id);
const stationId = st => {
  if (typeof st !== 'string') {
    stopsRaw.set(st.id, { stop_id: st.id, stop_name: st.name, stop_lat: String(st.lat), stop_lon: String(st.lng) });
    return st.id;
  }
  const id = metroStation.get(key(st));
  if (!id) throw new Error(`data/metro.json: no CMRL station called "${st}" in the feed`);
  return id;
};
// Minutes between two stations: the median the old timetable shows, either direction.
const hops = new Map();
for (const list of oldMetro.values()) {
  list.sort((a, b) => a[0] - b[0]);
  for (let k = 1; k < list.length; k++) {
    const hk = `${list[k - 1][1]}>${list[k][1]}`;
    (hops.get(hk) || hops.set(hk, []).get(hk)).push(list[k][2] - list[k - 1][2]);
  }
}
const median = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const pos = id => ({ lat: +stopsRaw.get(id).stop_lat, lng: +stopsRaw.get(id).stop_lon });
const hopMin = (a, b) => {
  const h = hops.get(`${a}>${b}`) || hops.get(`${b}>${a}`);
  return h ? median(h) : Math.max(1.5, 0.6 + km(pos(a), pos(b)) * 1.6); // ~37 km/h plus a short stop
};
const lines = {};
for (const [name, l] of Object.entries(metroCfg.lines)) {
  const ids = l.stations.map(stationId);
  const off = [0];
  for (let k = 1; k < ids.length; k++) off.push(off[k - 1] + hopMin(ids[k - 1], ids[k]));
  const back = ids.slice().reverse();
  const offB = [0];
  for (let k = 1; k < back.length; k++) offB.push(offB[k - 1] + hopMin(back[k - 1], back[k]));
  // Whole minutes, so every trip of a line shares one stop pattern.
  lines[name] = { label: l.label, dirs: [{ ids, off: off.map(Math.round) }, { ids: back, off: offB.map(Math.round) }] };
}
const hm = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
// One train every N minutes (N from the band the time falls in), first train to last train.
function departures(first, last, bands) {
  const b = bands.map(([f, t, n]) => [hm(f), hm(t), n]);
  const gap = t => (b.find(([f, e]) => t >= f && t < e) || (t < b[0][0] ? b[0] : b[b.length - 1]))[2];
  const out = [];
  for (let t = hm(first); t <= hm(last); t += gap(t)) out.push(t);
  if (out[out.length - 1] !== hm(last)) {
    if (hm(last) - out[out.length - 1] < 3) out.pop(); // don't run two trains a minute apart
    out.push(hm(last));
  }
  return out;
}
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
let metroTrips = 0;
const addMetroTrip = (line, dir, svc, dep) => {
  const L = lines[line], D = L.dirs[dir];
  const tripId = `${svc}-${line}-${dir}-${dep}`;
  const routeId = `CMRL-${line}-${dir}`;
  if (!routesRaw.has(routeId)) routesRaw.set(routeId, { route_id: routeId, label: L.label });
  trips.set(tripId, { trip_id: tripId, route_id: routeId, service_id: svc });
  tripStops.set(tripId, D.ids.map((id, k) => [k + 1, id, dep + D.off[k]]));
  for (const id of D.ids) usedStops.add(id);
  metroTrips++;
};
for (const [dayKey, day] of Object.entries(metroCfg.days)) {
  const svc = `CMRL-${dayKey}`;
  calendar.set(svc, day.days.reduce((m, d) => m | (1 << DAYS.indexOf(d)), 0));
  const made = {};
  for (const s of day.service) {
    if (s.fill) continue;
    made[s.line] = [0, 1].map(dir => departures(s.first[dir], s.last[dir], s.bands));
    made[s.line].forEach((deps, dir) => deps.forEach(dep => addMetroTrip(s.line, dir, svc, dep)));
  }
  // A short loop runs halfway between the main line's trains, inside the hours given.
  for (const s of day.service.filter(x => x.fill)) {
    const main = lines[s.fill], loop = lines[s.line];
    const inHours = t => s.between.some(([f, e]) => t >= hm(f) && t < hm(e));
    [0, 1].forEach(dir => {
      const at = main.dirs[dir].ids.indexOf(loop.dirs[dir].ids[0]);
      for (const dep of made[s.fill][dir]) {
        const t = dep + main.dirs[dir].off[at];
        if (inHours(t)) addMetroTrip(s.line, dir, svc, t + 3);
      }
    });
  }
}
console.log(`Metro: ${metroTrips} trips from ${metroCfg.source}`);

const groups = []; // {name, lat, lng, mode, members:Set}
const groupOfStop = new Map();
const byName = new Map(); // bus name key -> [group]
const stationGroup = new Map();
for (const id of usedStops) {
  const s = stopsRaw.get(id);
  if (!s) continue;
  const mode = id.startsWith('CMRL') ? 'metro' : id.startsWith('SRR') ? 'train' : 'bus';
  if (mode !== 'bus') {
    const st = stationOf(id);
    let g = stationGroup.get(st);
    if (!g) {
      const p = stopsRaw.get(st);
      g = { full: tidy(p.stop_name), lat: +p.stop_lat, lng: +p.stop_lon, mode, members: [] };
      stationGroup.set(st, g); groups.push(g);
    }
    g.members.push(id); groupOfStop.set(id, g);
    continue;
  }
  const pt = { lat: +s.stop_lat, lng: +s.stop_lon };
  const k = key(s.stop_name);
  const list = byName.get(k) || [];
  let g = list.find(x => km(x, pt) < 0.5);
  if (!g) {
    g = { full: tidy(s.stop_name), lat: pt.lat, lng: pt.lng, mode, members: [] };
    list.push(g); byName.set(k, list); groups.push(g);
  } else {
    const n = g.members.length;
    g.lat = (g.lat * n + pt.lat) / (n + 1); g.lng = (g.lng * n + pt.lng) / (n + 1);
  }
  g.members.push(id); groupOfStop.set(id, g);
}
// Rail and metro names: add what people say ("Guindy" station vs "Guindy" bus stop stay separate groups).
for (const g of groups) {
  if (g.mode === 'metro' && !/metro/i.test(g.full)) g.full = `${g.full} Metro`;
  if (g.mode === 'train') g.full = g.full.replace(/\s+Jn\.?$/i, '').replace(/\s+Suburban$/i, '');
  for (const [re, to] of TYPO) g.full = g.full.replace(re, to);
  g.full = g.full.replace(/\bKk Nagar\b/, 'K.K. Nagar').replace(/'S\b/g, "'s");
  g.name = shortName(g.full).replace(/^D\.L\.F\.$/, 'DLF'); // spoken "D L F", and no double full stop at the end of a sentence
}
groups.sort((a, b) => a.name.localeCompare(b.name) || a.lat - b.lat);
const ids = new Map();
groups.forEach((g, i) => {
  g.i = i;
  let id = slug(g.name) + (g.mode === 'train' ? '-station' : '');
  if (ids.has(id)) { let n = 2; while (ids.has(`${id}-${n}`)) n++; id = `${id}-${n}`; }
  ids.set(id, true); g.id = id;
});

// ---------- route labels ----------
// Bus: the number on the board ("21G"). Train: the destination code station boards show ("TBM").
// Metro: the line colour, worked out from the stations it serves.
const BLUE = ['wimco', 'tollgate', 'tondiarpet', 'washermenpet', 'mannadi', 'high court', 'government estate', 'lic',
  'thousand lights', 'dms', 'teynampet', 'nandanam', 'little mount', 'nanganallur', 'meenambakkam', 'airport', 'thiruvotriyur', 'kaladipet'];
const GREEN = ['egmore', 'nehru park', 'kilpauk', 'pachaiyappa', 'shenoy', 'anna nagar', 'thirumangalam', 'koyambedu',
  'cmbt', 'arumbakkam', 'vadapalani', 'ashok nagar', 'ekkattuthangal', 'st thomas'];
function routeLabel(r, gs) {
  if (r.label) return r.label; // metro lines from data/metro.json name themselves
  const mode = modeOf(r);
  // Variant codes after the number ("47A R", "570 CT2") aren't on the bus board, so drop them.
  if (mode === 'bus') return (r.route_short_name || r.route_long_name || '?').trim().replace(/\s+(r|re|ct|cut|c)\d*$/i, '').toUpperCase();
  if (mode === 'train') return ((r.route_long_name || '').split('-').pop() || r.route_short_name).trim().toUpperCase();
  const names = gs.map(i => key(groups[i].full));
  const blue = names.some(n => BLUE.some(b => n.includes(b))), green = names.some(n => GREEN.some(g => n.includes(g)));
  return blue && green ? 'Green–Blue' : blue ? 'Blue' : 'Green';
}

// ---------- route patterns ----------
const routeList = [];
const routeIdx = new Map();
const serviceList = [];
const serviceIdx = new Map();
const patterns = new Map();
let droppedCalls = 0;
const spot = g => ({ lat: g.lat, lng: g.lng });
for (const [tripId, list] of tripStops) {
  const t = trips.get(tripId);
  const r = routesRaw.get(t.route_id);
  const mask = calendar.get(t.service_id);
  if (!r || !mask) continue; // unknown or never-running service (e.g. test rows) is skipped
  list.sort((a, b) => a[0] - b[0]);
  // Some trips roll past midnight as "00:05" instead of "24:05": keep times increasing.
  for (let k = 1, add = 0; k < list.length; k++) {
    if (list[k][2] + add < list[k - 1][2] - 600) add += 1440;
    list[k][2] += add;
  }
  if (list.some(x => !groupOfStop.has(x[1]))) continue;
  // The feed gives some Anna Nagar routes a stop that is really 10 km away, near Island Grounds.
  // No bus covers that in 3 minutes, so the call is left out and the rest of the trip is kept.
  if (modeOf(r) === 'bus') {
    const kept = dropMisplacedStops(list.map(x => ({ x, t: x[2], ...spot(groupOfStop.get(x[1])) })));
    if (kept.length < list.length) { droppedCalls += list.length - kept.length; list.splice(0, list.length, ...kept.map(k => k.x)); }
  }
  if (new Set(list.map(x => groupOfStop.get(x[1]))).size < 2) continue; // one-stop trips go nowhere
  const gs = list.map(x => groupOfStop.get(x[1]).i);
  const start = list[0][2];
  const offs = list.map(x => Math.round(x[2] - start));
  const plats = list.map(x => stopsRaw.get(x[1])?.platform_code || '');
  const pk = `${t.route_id}|${gs.join(',')}|${offs.join(',')}|${plats.join(',')}`;
  if (!routeIdx.has(t.route_id) || modeOf(r) === 'metro') {
    const label = routeLabel(r, gs);
    const rk = `${t.route_id}|${label}`;
    if (routeIdx.has(rk)) { routeIdx.set(t.route_id, routeIdx.get(rk)); } else {
    routeIdx.set(rk, routeList.length);
    routeIdx.set(t.route_id, routeList.length);
    // Suburban trains also carry their number ("40001"), which station boards and NTES show.
    routeList.push(modeOf(r) === 'train' && r.route_short_name ? [label, 'train', r.route_short_name] : [label, modeOf(r)]);
  } }
  if (!serviceIdx.has(mask)) { serviceIdx.set(mask, serviceList.length); serviceList.push(mask); }
  let p = patterns.get(pk);
  if (!p) patterns.set(pk, (p = { r: routeIdx.get(t.route_id), s: gs, o: offs, p: plats, t: [] }));
  p.t.push([Math.round(start), serviceIdx.get(mask)]);
}
const patOut = [];
for (const p of patterns.values()) {
  p.t.sort((a, b) => a[0] - b[0]);
  const one = p.t.every(x => x[1] === p.t[0][1]);
  const out = { r: p.r, s: p.s, o: p.o, t: p.t.map(x => x[0]) };
  out.v = one ? p.t[0][1] : p.t.map(x => x[1]);
  if (p.p.some(Boolean)) out.p = p.p;
  patOut.push(out);
}

// ---------- footpaths (walk between nearby groups, e.g. bus stop <-> station) ----------
const cell = g => `${Math.floor(g.lat / 0.005)},${Math.floor(g.lng / 0.005)}`;
const grid = new Map();
for (const g of groups) { const c = cell(g); (grid.get(c) || grid.set(c, []).get(c)).push(g); }
const walks = groups.map(g => {
  const [a, b] = cell(g).split(',').map(Number);
  const near = [], rail = [];
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    for (const h of grid.get(`${a + i},${b + j}`) || []) {
      if (h === g) continue;
      const d = km(g, h);
      const walk = [h.i, Math.max(1, Math.round(d * 1.3 / 4.5 * 60))];
      // Station to station, people walk further, and a crowd of bus stops must not push the station off
      // the list. Central Metro / Park to Park Town (500 m) is the change for Thirumayilai.
      if (g.mode !== 'bus' && h.mode !== 'bus') { if (d <= 0.65) rail.push(walk); }
      else if (d <= 0.45) near.push(walk);
    }
  }
  return [...rail, ...near.sort((x, y) => x[1] - y[1]).slice(0, 8)].sort((x, y) => x[1] - y[1]).flat();
});

// ---------- metro fares (zone based) ----------
const fareAmt = new Map();
for (const f of csv('fare_attributes.txt')) fareAmt.set(f.fare_id, Number(f.price));
const zoneGroup = new Map();
for (const [id, s] of stopsRaw) if (s.zone_id && groupOfStop.has(id)) zoneGroup.set(s.zone_id, groupOfStop.get(id).i);
for (const [id, s] of stopsRaw) {
  if (!s.zone_id || zoneGroup.has(s.zone_id)) continue;
  const child = [...groupOfStop.keys()].find(k => stationOf(k) === id || stopsRaw.get(k)?.parent_station === id);
  if (child) zoneGroup.set(s.zone_id, groupOfStop.get(child).i);
}
const fares = {};
for (const f of csv('fare_rules.txt')) {
  const a = zoneGroup.get(f.origin_id), b = zoneGroup.get(f.destination_id);
  if (a == null || b == null || !fareAmt.has(f.fare_id)) continue;
  fares[`${a}-${b}`] = fareAmt.get(f.fare_id);
}

// ---------- areas and landmarks ----------
const placesSrc = JSON.parse(readFileSync(join(ROOT, 'data', 'places.json'), 'utf8')).places;
const places = [];
const warnings = [];
for (const pl of placesSrc) {
  const pats = pl.anchors.map(a => key(a));
  // A whole-word match, or the same letters anywhere in the name with spaces removed ("tnagar").
  // Metro stations only match from the start of a word: "Avadi" must not pick up Kumananchavadi
  // or Karayanchavadi metro, 15 km away.
  const startsAtWord = (full, p) => { const w = key(full).split(' '), q = p.replace(/ /g, ''); return w.some((_, i) => w.slice(i).join('').startsWith(q)); };
  const inside = (g, p) => (g.mode === 'metro' ? startsAtWord(g.full, p) : key(g.full).replace(/ /g, '').includes(p.replace(/ /g, '')));
  const hits = groups.filter(g => pats.some(p => (` ${key(g.full)} `).includes(` ${p} `) || inside(g, p)));
  if (!hits.length) { warnings.push(`No stops found for ${pl.kind} "${pl.name}" (anchors: ${pl.anchors.join(', ')})`); continue; }
  // Middle of the anchor stops, ignoring far-away namesakes (median, then drop outliers).
  const med = arr => arr.slice().sort((a, b) => a - b)[Math.floor(arr.length / 2)];
  let c = { lat: med(hits.map(h => h.lat)), lng: med(hits.map(h => h.lng)) };
  let core = hits.filter(h => km(h, c) < 3);
  if (!core.length) { warnings.push(`Stops for "${pl.name}" are far apart; using the first one`); core = [hits[0]]; }
  c = { lat: core.reduce((s, h) => s + h.lat, 0) / core.length, lng: core.reduce((s, h) => s + h.lng, 0) / core.length };
  // Sharing the name isn't enough for a bus stop: Adyar Gate is 2.4 km from Adyar, so nobody "in
  // Adyar" should be sent there. Stations keep their name (Velachery station is 1.8 km out).
  const near = g => km(g, c) <= (g.mode === 'bus' ? 1.8 : 2.5);
  // A corridor (OMR, ECR) is every stop along it, not a circle around its middle.
  const members = pl.corridor ? hits.map(g => g.i) : groups.filter(g => km(g, c) <= pl.radius || (core.includes(g) && near(g))).map(g => g.i);
  places.push({
    id: slug(pl.name), name: pl.name, ta: pl.ta, kind: pl.kind, aliases: pl.aliases,
    lat: +c.lat.toFixed(5), lng: +c.lng.toFixed(5), stops: members
  });
}

// ---------- write ----------
const network = {
  meta: {
    city: 'Chennai',
    source: 'ChennaiGTFS v0.2.0 by Ungal Soththu (MTC, Southern Railway suburban); metro from ' + metroCfg.source,
    sourceUrl: 'https://github.com/ungalsoththu/ChennaiGTFS',
    license: 'ODbL / PDDL',
    built: new Date().toISOString().slice(0, 10),
    // When the timetable feed itself was last changed (the date on its files), shown to riders.
    feedDate: statSync(join(FEED, 'stop_times.txt')).mtime.toISOString().slice(0, 10),
    live: false
  },
  services: serviceList,
  routes: routeList,
  stops: groups.map(g => {
    const row = [g.id, g.name, +g.lat.toFixed(5), +g.lng.toFixed(5), g.mode];
    if (g.full !== g.name) row.push(g.full);
    return row;
  }),
  patterns: patOut,
  walks,
  fares,
  places
};
// Refuse to ship a timetable with impossible trips in it.
const problems = checkNetwork(network);
if (problems.length) { console.error(`Not written: ${problems.length} problems.\n  ` + problems.slice(0, 20).join('\n  ')); process.exit(1); }
if (droppedCalls) warnings.push(`Left out ${droppedCalls} calls at stops placed kilometres off the route`);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(network));
const size = (readFileSync(OUT).length / 1e6).toFixed(2);
console.log(`Wrote ${OUT} (${size} MB): ${groups.length} stops, ${routeList.length} routes, ${patOut.length} patterns, ` +
  `${patOut.reduce((s, p) => s + p.t.length, 0)} trips, ${places.length} areas and landmarks, ${Object.keys(fares).length} metro fares.`);
for (const w of warnings) console.warn('  ! ' + w);
