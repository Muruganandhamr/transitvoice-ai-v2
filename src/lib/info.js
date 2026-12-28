// Travel questions that aren't "how do I get there": which stops, what hours, who rides free, and the
// ones this app has no facts for (lifts, crowding, delays). Those get a plain "I don't have that",
// never a route nobody asked for.
import { clock, headsign, stopLabel, stopFull, km, DAY } from './network.js';
import { lineId } from './reply.js';

const STOPS = /\b(all|list|which|what|show|every) (the |of the |its |are the )?(bus )?(stops|stations)\b|\b(stops|stations) (does|do|on|of|in|for)\b|\b(full|complete|whole|entire) route\b|\bwhere (does|do|will) .*\bgo(es)?\b|\broute (of|for|details)\b|\b(goes|go) through\b/;
const HOURS = /\b(opens?|closes?|closed|opening|closing|timings?|hours|stops? running|till what time|until what time|until when|24 hours|on (sundays?|saturdays?|weekends?|holidays?|public holidays?)|at night|late night|midnight|night (bus|service|time))\b/;
const FREE = /\b(free|ladies|women|woman|womens|pink bus|girls?)\b/;
const LOST = /\b(i am|i m|im|we are|we re) lost\b|\bwhere am i\b/;
const TIME = /\bwhat time is it\b|\bwhat is the time( now)?$|\btime now$/;
const NO_DATA = [
  [/\b(lifts?|elevators?|escalators?|wheel ?chairs?|ramps?|toilets?|restrooms?|parking)\b/, 'station facilities', 'நிலைய வசதிகள்'],
  [/\b(cycles?|bicycles?|luggage|bags? allowed|pets?|dogs?)\b/, 'what you can carry on board', 'என்ன எடுத்துச் செல்லலாம்'],
  [/\b(crowd|crowded|seats?|rush|empty|standing)\b/, 'how crowded it is', 'கூட்டம்'],
  [/\b(delay|delayed|delays|strike|cancelled|canceled|breakdown|on time|traffic)\b/, 'live delays or traffic', 'நேரடி தாமதங்கள்'],
  [/\b(ac|a c|air condition(ed|ing)?|electric bus(es)?|low floor)\b/, 'which buses are AC', 'ஏசி பேருந்துகள்'],
  [/\b(season ticket|monthly pass|bus pass|smart card|travel card|ncmc|same ticket|one ticket|common ticket|refund|lost (my|a)|lost and found|complaint)\b/, 'passes and ticket rules', 'பாஸ் மற்றும் டிக்கெட் விதிகள்']
];
const QUESTION = /^(is|are|does|do|did|can|could|may|will|would|why|who|whose|how many|how often|what|which)\b/;
const DAYS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
const runsOn = (net, p, k, d) => (net.services[p.svc ? p.svc[k] : p.svc0] >> d) & 1;

// First and last departure of a kind of transport on one day, and how many leave late at night.
const cache = new WeakMap();
export function serviceHours(net, mode, day) {
  const memo = cache.get(net) || cache.set(net, new Map()).get(net);
  const key = `${mode}${day}`;
  if (memo.has(key)) return memo.get(key);
  const at = [];
  for (const p of net.patterns) if (p.mode === mode) p.t.forEach((t, k) => { if (runsOn(net, p, k, day)) at.push(t); });
  // The day starts at 3 am: a 12:30 am bus is the end of the night before.
  const by = at.map(t => ((t % DAY) + DAY - 180) % DAY + 180).sort((a, b) => a - b);
  // A handful of buses run all night, so for buses "from 3 am to 2:55 am" is true and useless.
  // Leave out the first and last 1% to say when service really starts and ends.
  const cut = mode === 'bus' ? Math.floor(by.length / 100) : 0;
  const out = by.length ? { first: by[cut], last: by[by.length - 1 - cut] } : null;
  memo.set(key, out);
  return out;
}

function lineReply(net, mode, label, state, ctx) {
  let all = net.patterns.map((p, pi) => ({ p, pi })).filter(x => x.p.mode === mode && x.p.label === label);
  // "All stations on the Green Line" means the line itself, not the train that carries on to the Airport.
  if (all.some(x => x.p.alandur == null)) all = all.filter(x => x.p.alandur == null);
  if (!all.length) return null;
  const here = typeof state.slots.origin === 'string' ? ctx.resolve(net, state.slots.origin) : null;
  const trips = p => p.t.filter((_, k) => runsOn(net, p, k, ctx.weekday)).length;
  // Longest usual version of the route that also passes the person, if one does.
  const passes = p => (here ? p.s.some(g => km(net.stops[g], here) < 1.2) : false);
  const best = all.map(x => ({ ...x, score: (passes(x.p) ? 1000 : 0) + Math.min(trips(x.p), 40) + x.p.s.length })).sort((a, b) => b.score - a.score)[0];
  const { p, pi } = best;
  const at = all.flatMap(x => (x.p.s[0] === p.s[0] ? x.p.t.filter((_, k) => runsOn(net, x.p, k, ctx.weekday)) : [])).sort((a, b) => a - b);
  const name = mode === 'bus' ? `Bus ${label}` : `The ${label} Line`;
  const what = mode === 'bus' ? 'stops' : 'stations';
  return {
    speech: `${name} runs from ${stopLabel(net, p.s[0])} to ${headsign(net, p)}, with ${p.s.length} ${what}. They are listed on screen.`,
    ta: `${label}: ${stopLabel(net, p.s[0])} முதல் ${headsign(net, p)} வரை, ${p.s.length} நிறுத்தங்கள்.`,
    card: { kind: 'line', mode, id: lineId(net, p), from: stopFull(net, p.s[0]), to: headsign(net, p, true), count: p.s.length,
      first: at.length ? clock(at[0]) : null, last: at.length ? clock(at[at.length - 1]) : null, rides: [{ pi, i: 0, j: p.s.length - 1, dep: null }] }
  };
}

const plain = (speech, ta, more = {}) => ({ speech, ta, ...more });

export function answerInfo(t, p, state, ctx) {
  const { net } = ctx;
  const placed = p.matches.some(m => m.score >= 0.92);
  if (TIME.test(t)) return plain(`It is ${clock(ctx.nowMin)}.`, `இப்போது ${clock(ctx.nowMin)}.`);
  if (LOST.test(t)) return plain('Tap the place name at the top, then "Use my location". Then tell me where you want to go.', 'மேலே உள்ள இடத்தைத் தட்டி, "என் இருப்பிடம்" என்பதைத் தட்டுங்கள்.');
  if (STOPS.test(t) && !p.destination) {
    const line = t.match(/\b(blue|green|yellow) line\b/);
    if (p.route) return lineReply(net, 'bus', p.route, state, ctx);
    if (line) return lineReply(net, 'metro', line[1][0].toUpperCase() + line[1].slice(1), state, ctx);
    if (state.answer && !placed) return plain('All the stops are listed under the answer. Tap "All stops" to open the list.', 'பதிலுக்குக் கீழே எல்லா நிறுத்தங்களும் உள்ளன.');
  }
  // From here on, a question with a real place in it is about getting there.
  if (placed && !/^(is|are|does|do|can)\b/.test(t)) return null;
  if (p.destination && /\bto\b/.test(t)) return null;
  for (const [re, en, ta] of NO_DATA) if (re.test(t) && !/^(next|when)\b/.test(t)) return plain(`I don't have facts about ${en}. Please ask the staff; I can help with routes, times, stops and fares.`, `${ta} பற்றி என்னிடம் தகவல் இல்லை. ஊழியர்களிடம் கேளுங்கள்.`, { scope: 'noData' });
  if (placed) return null;
  if (FREE.test(t)) return plain('Women and transgender people travel free on ordinary, express and deluxe MTC buses, but not on AC buses. The metro and trains need a ticket.', 'பெண்களுக்கு சாதாரண, எக்ஸ்பிரஸ், டீலக்ஸ் பேருந்துகளில் இலவசம். ஏசி பேருந்து, மெட்ரோ, ரயிலுக்கு டிக்கெட் தேவை.');
  if (HOURS.test(t) && !p.route) {
    const mode = p.mode || 'bus';
    const day = /sunday|weekend/.test(t) ? 6 : /saturday/.test(t) ? 5 : ctx.weekday;
    const h = serviceHours(net, mode, day);
    if (!h) return null;
    const name = { bus: 'buses', train: 'suburban trains', metro: 'metro' }[mode];
    const verb = mode === 'metro' ? 'the metro runs' : `${name} run`;
    const holiday = /holiday/.test(t) ? ' Holiday times can differ, so please check.' : '';
    return plain(`On ${DAYS[day]}, ${mode === 'bus' ? 'most ' : ''}${verb} from about ${clock(h.first)} to ${clock(h.last)}${mode === 'bus' ? ', with very few overnight' : ''}.${holiday || ' Tell me where you are going and I can find the last one.'}`,
      `${clock(h.first)} முதல் ${clock(h.last)} வரை.`);
  }
  return null;
}

// A question, but not one about a trip: say so, instead of "I don't know a place called On Sunday".
// Runs last, after follow-ups like "why this bus?" have had their turn.
export function cannotAnswer(t, p) {
  if (!QUESTION.test(t) || p.matches.length || p.route || p.stops || p.offTopic || p.outside || p.intent !== 'next') return null;
  if (/\b(to|from|ku|kku|poga|poganum|about)\b/.test(t) || /^(what|which) (bus|train|metro|time)\b/.test(t)) return null;
  return plain("I can't answer that one. I can help with routes, times, stops and fares in Chennai.", 'அதற்கு என்னால் பதில் சொல்ல முடியாது. வழி, நேரம், நிறுத்தம், கட்டணம் கேளுங்கள்.', { scope: 'noData' });
}
