// Checks on the timetable file: run by the build (which refuses to write a bad file), by
// `npm run data:check`, and by the tests.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const km = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lng - b.lng) * 108.1);
const MAX_KMH = 70; // no city bus averages this between two stops, even allowing a minute of rounding
const tooFast = (a, b) => { const d = km(a, b); return d > 2 && d / (Math.max(1, b.t - a.t) + 1) * 60 > MAX_KMH; };

// Remove a stop when getting there AND leaving it are both impossibly fast and it is a big detour.
export function dropMisplacedStops(calls) {
  return calls.filter((c, i) => {
    const a = calls[i - 1], b = calls[i + 1];
    return !(a && b && tooFast(a, c) && tooFast(c, b) && km(a, c) + km(c, b) - km(a, b) > 2.5);
  });
}

export function checkNetwork(n) {
  const out = [];
  const stop = g => ({ lat: n.stops[g][2], lng: n.stops[g][3] });
  n.stops.forEach((s, g) => { if (!(s[2] > 12.4 && s[2] < 13.7 && s[3] > 79.5 && s[3] < 80.45)) out.push(`stop ${s[1]} (${g}) is outside greater Chennai`); });
  n.patterns.forEach((p, i) => {
    const [label, mode] = n.routes[p.r] || [];
    const name = `${mode} ${label} (pattern ${i})`;
    if (!label) return out.push(`pattern ${i} has no route`);
    if (p.s.length < 2) out.push(`${name} has fewer than two stops`);
    if (p.s.length !== p.o.length) out.push(`${name}: stops and times don't match`);
    if (p.s.some(g => !n.stops[g])) return out.push(`${name} uses a stop that doesn't exist`);
    if (!p.t.length) out.push(`${name} never runs`);
    if (p.o.some((o, k) => k && o < p.o[k - 1])) out.push(`${name} goes back in time`);
    if (p.t.some((t, k) => k && t < p.t[k - 1])) out.push(`${name}: departures are out of order`);
    if ([].concat(p.v).some(v => !n.services[v])) out.push(`${name} has an unknown service day`);
    if (mode === 'bus') {
      const calls = p.s.map((g, k) => ({ g, t: p.o[k], ...stop(g) }));
      if (dropMisplacedStops(calls).length < calls.length) out.push(`${name} jumps to a stop kilometres away`);
    }
  });
  const LONG_ROADS = ['OMR', 'ECR']; // whole roads, not one spot
  for (const pl of n.places) {
    if (!pl.stops.length) out.push(`${pl.name} has no stops`);
    if (!LONG_ROADS.includes(pl.name) && pl.stops.some(g => !n.stops[g] || km(stop(g), pl) > 3)) out.push(`${pl.name} lists a stop more than 3 km away`);
  }
  if (!/^\d{4}-\d\d-\d\d$/.test(n.meta?.feedDate || '')) out.push('no timetable date in the metadata');
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const n = JSON.parse(readFileSync(new URL('../public/data/network.json', import.meta.url)));
  const problems = checkNetwork(n);
  console.log(problems.length ? problems.join('\n') : `OK: ${n.stops.length} stops, ${n.patterns.length} trip patterns, timetable dated ${n.meta.feedDate}`);
  process.exitCode = problems.length ? 1 : 0;
}
