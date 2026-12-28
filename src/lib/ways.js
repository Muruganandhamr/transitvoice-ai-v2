// Different ways to make the same trip, so the person can compare time, fare and changes and pick one.
import { directOptions, planTrip } from './network.js';
import { tripFare } from './fares.js';

export const ridesOf = w => (w.legs ? w.legs.filter(l => l.mode !== 'walk') : [{ ...w, mode: w.p.mode, label: w.p.label }]);
const keyOf = w => ridesOf(w).map(l => `${l.p.mode}:${l.p.label}`).join('>');
const kindOf = w => ridesOf(w).map(l => l.p.mode).join('>');
export const costOf = (net, w) => tripFare(net, ridesOf(w).length > 1 ? w.legs : ridesOf(w));

// The longest time spent waiting between two rides. "290 minutes to DLF" at 11:45 pm was a last bus
// to Poonamallee and then four hours standing there until the first morning bus.
export function longestWait(trip) {
  let at = null, worst = 0;
  for (const l of trip.legs || []) {
    if (l.mode === 'walk') { if (at != null) at += l.minutes; continue; }
    if (at != null) worst = Math.max(worst, l.dep - at);
    at = l.arr;
  }
  return worst;
}
export const MAX_WAIT = 45; // longer than this between rides is not a trip anyone would take

// main: the answer already chosen. direct: other direct rides already found. Best arrival first.
export function otherWays(net, A, B, T, weekday, main, direct = [], { avoid = null, max = 3 } = {}) {
  const [first] = ridesOf(main);
  const last = ridesOf(main).at(-1);
  const without = l => [...(avoid || []), `${l.p.mode}:${l.p.label}`];
  const horizon = Math.min(180, main.arr - T + 61); // anything later is dropped below, so don't search for it
  const found = [...direct.slice(0, 2)];
  if (!direct.length && main.legs) found.push(...directOptions(net, A, B, T, weekday, { avoid, horizon: 90 }).slice(0, 2));
  const plan = o => { const t = planTrip(net, A, B, T, weekday, { horizon, ...o }); if (t && t.rides) found.push(t); };
  plan({ avoid, mode: ['metro', 'train'] });       // all rail: metro, then a suburban train
  plan({ avoid: without(first) });                 // a different start
  if (last !== first) plan({ avoid: without(last) }); // a different last ride
  if (kindOf(main) !== 'bus') plan({ avoid, mode: 'bus' });
  const seen = new Set([keyOf(main)]);
  const good = found.filter(w => w.dep - T <= 90 && longestWait(w) <= MAX_WAIT && w.arr - main.arr <= 60)
    .sort((a, b) => a.arr - b.arr)
    .filter(w => !seen.has(keyOf(w)) && seen.add(keyOf(w)));
  // One of each kind first ("metro, then train" next to "bus, then bus"), then whatever is quickest.
  const kinds = new Set([kindOf(main)]);
  const fresh = good.filter(w => !kinds.has(kindOf(w)) && kinds.add(kindOf(w)));
  return [...fresh, ...good.filter(w => !fresh.includes(w))].slice(0, max).sort((a, b) => a.arr - b.arr);
}
