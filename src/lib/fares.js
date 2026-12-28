// What a ride costs. Three sources, three levels of certainty:
//   metro  CMRL's station-to-station fare table (in network.json): an exact figure, dated 2021
//   train  suburban second class, by distance slab
//   bus    MTC charges by "fare stage". Stages are not in the timetable data, so this counts one stage
//          per 2 km of route and gives a range, because the same route can run as an ordinary or a deluxe bus.
// Bus table: mtcbus.tn.gov.in/Home/fares (stages 1-30, G.O. (Ms.) No. 48, 28 Jan 2018). AC buses cost more.
import { km, metroFare } from './network.js';

const ORDINARY = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 15, 16, 16, 17, 17, 18, 18, 19, 19, 20, 20, 21, 21, 22, 22, 23, 23, 24, 24];
const DELUXE = [11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31, 31, 33, 33, 35, 35, 37, 37, 39, 39, 41, 41, 43, 43, 45, 45, 47, 47, 49, 49];
const TRAIN = [[20, 5], [45, 10], [70, 15], [Infinity, 20]];
export const KM_PER_STAGE = 2;

export function rideKm(net, p, i, j) {
  let d = 0;
  for (let k = i + 1; k <= j; k++) d += km(net.stops[p.s[k - 1]], net.stops[p.s[k]]);
  return d;
}

export function legFare(net, l) {
  if (l.p.mode === 'metro') { const f = metroFare(net, l.p.s[l.i], l.p.s[l.j]); return f ? { min: f, max: f } : null; }
  const d = rideKm(net, l.p, l.i, l.j);
  if (l.p.mode === 'train') { const f = TRAIN.find(([to]) => d <= to)[1]; return { min: f, max: f }; }
  const stage = Math.min(30, Math.max(1, Math.ceil(d / KM_PER_STAGE)));
  return { min: ORDINARY[stage - 1], max: DELUXE[stage - 1] };
}

// A whole trip. Changing metro line without leaving is one ticket. Null if any part is unknown:
// a total that quietly leaves out a ride is worse than none.
export function tripFare(net, legs) {
  let min = 0, max = 0;
  for (let k = 0; k < legs.length; k++) {
    if (legs[k].mode === 'walk') continue;
    let f;
    if (legs[k].p.mode === 'metro') {
      const first = legs[k];
      while (legs[k + 1]?.p?.mode === 'metro') k++;
      const v = metroFare(net, first.from, legs[k].to);
      f = v ? { min: v, max: v } : null;
    } else f = legFare(net, legs[k]);
    if (!f) return null;
    min += f.min; max += f.max;
  }
  return { min, max };
}

export const fareText = f => (f.min === f.max ? `₹${f.min}` : `₹${f.min}–${f.max}`);
export const fareSaid = f => (f.min === f.max ? `₹${f.min}` : `₹${f.min} to ₹${f.max}`);
