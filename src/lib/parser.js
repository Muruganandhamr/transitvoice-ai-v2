// Intent + place parsing. Pure functions, no browser APIs, easy to unit test.
import { toLatin } from './tamil.js';

export const norm = (s = '') =>
  s.toLowerCase().replace(/[.,!?'"’()]/g, ' ').replace(/\s+/g, ' ').trim();

// Tamil words we understand (romanised), mapped to what they mean.
export const TAMIL_LEXICON = {
  eppo: 'when', varum: 'will come', enga: 'where', entha: 'which',
  poga: 'to go', irundhu: 'from', aam: 'yes', ama: 'yes', sari: 'yes',
  illa: 'no', illai: 'no', venam: 'no', nyabagam: 'remind', nandri: 'thank you',
  eppadi: 'how', nadaimedai: 'platform', kadaisi: 'last'
};

const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, irandu: 2, moonu: 3 };
export const SKIP = new Set(['to', 'the', 'bus', 'next', 'when', 'from', 'for', 'at', 'in', 'near', 'train',
  'which', 'platform', 'how', 'do', 'go', 'get', 'me', 'remind', 'stops', 'stop', 'away', 'is', 'my', 'i', 'said',
  'eppo', 'varum', 'enga', 'entha', 'poga', 'yes', 'no', 'illa', 'sari', 'please', 'will', 'can', 'what', 'time',
  'metro', 'local', 'reach', 'take', 'should', 'there', 'going', 'want', 'need', 'help', 'thanks', 'nandri', 'eppadi',
  'last', 'first', 'a', 'an', 'of', 'and', 'it', 'its', 'when', 'leave', 'leaves', 'come', 'comes', 'coming', 'arrive',
  'irundhu', 'kadaisi', 'one', 'ok', 'okay', 'tell', 'show', 'today', 'tonight', 'now', 'this', 'that', 'way', 'route',
  'mean', 'meant', 'not', 'wrong', 'um', 'uh', 'hey', 'hi', 'hello', 'sir', 'madam', 'enna', 'number', 'timing', 'timings',
  'fare', 'ticket', 'price', 'cost', 'costs', 'much', 'evlo', 'evvalavu', 'kattanam', 'rate', 'charge', 'does', 'going', 'am',
  'get', 'reach', 'where', 'bus', 'buses', 'trains', 'about', 'like', 'just', 'still', 'running', 'run', 'runs', 'available',
  // time and preference words are read separately (detectWhen, detectPref); never part of a place name
  'morning', 'afternoon', 'evening', 'night', 'tomorrow', 'pm', 'o', 'clock', 'around', 'by', 'after', 'before', 'later',
  'cheapest', 'cheap', 'cheaper', 'low', 'lowest', 'budget', 'fastest', 'quickest', 'quick', 'fast', 'faster', 'shortest', 'best',
  'then', 'than', 'have', 'via', 'another', 'other', 'different', 'missed', 'miss', 'vera', 'iruka', 'irukka', 'irukku', 'aayiduchu', 'ayiduchu', 'but', '1st', 'done', 'afterwards', 'appuram', 'apram', 'aprom', 'poitu', 'poyitu', // joining words in "X first, then Y"
  'kammi', 'kammiya', 'seekiram', 'kaalaila', 'saayangalam', 'naalaikku', 'metros', 'locals']);
// Tamil particles that attach to a place ("Mylapore ku", "Adyar la irundhu"); never part of the name.
const PARTICLES = new Set(['ku', 'kku', 'poga', 'pogum', 'poganum', 'irundhu', 'lerndhu', 'la', 'le', 'ki']);
// Words that are never a place on their own ("nagar", "road").
const GENERIC = new Set(['nagar', 'road', 'main road', 'street', 'station', 'bus stand', 'bus stop', 'depot', 'terminus',
  'junction', 'signal', 'colony', 'school', 'college', 'temple', 'church', 'hospital', 'market', 'salai', 'puram', 'pet',
  'bus station', 'railway station', 'metro station', 'post office', 'police station', 'new', 'old', 'east', 'west', 'north', 'south',
  // The city itself is not a stop: "bus from Chennai to Bangalore" must not ask "which Chennai?".
  'chennai', 'madras', 'chennai city']);

// Places people ask about that are outside the network. Checked only on words that did not match
// a Chennai place, so "Pondy Bazaar" (T. Nagar) still works.
export const OUTSIDE = new Set(['bangalore', 'bengaluru', 'banglore', 'mumbai', 'bombay', 'delhi', 'new delhi', 'hyderabad',
  'kolkata', 'calcutta', 'madurai', 'coimbatore', 'kovai', 'trichy', 'tiruchirappalli', 'tiruchy', 'salem', 'vellore',
  'pondicherry', 'puducherry', 'kochi', 'cochin', 'mysore', 'mysuru', 'tirupati', 'tirupathi', 'thanjavur', 'tanjore',
  'tirunelveli', 'nellai', 'kanyakumari', 'ooty', 'kodaikanal', 'rameswaram', 'nagercoil', 'erode', 'tiruppur', 'hosur',
  'kerala', 'karnataka', 'andhra', 'goa', 'pune', 'trivandrum', 'thiruvananthapuram', 'nellore', 'vijayawada', 'kumbakonam',
  'velankanni', 'yercaud', 'karaikudi', 'dindigul', 'cuddalore', 'villupuram', 'krishnagiri', 'dharmapuri', 'karur']);
// Clearly not about getting somewhere. Kept narrow: a short unknown name still gets "I don't know that place".
const OFF_TOPIC = /\b(weather|rain(ing)?|temperature|news|cricket|ipl|score|match|movie|film|song|music|joke|recipe|cook|gold rate|petrol price|stock|share price|who are you|your name|who made you|what time is it|what is the time|date today|today s date|horoscope|love|marry|calculate|translate|homework|prime minister|chief minister|president)\b/;
const TRAVEL = /\b(bus|buses|train|trains|metro|local|station|stop|depot|terminus|go|goes|going|reach|route|platform|ticket|fare|travel|trip|ride|eppo|varum|poga|poganum|pogum|eppadi|enga|from|to|ku|kku|irundhu)\b/;

// Sound-alike key: Chennai place names are spelt many ways (Thiruvanmiyur / Tiruvanmiyur,
// Nungambakkam / Nungambakam, T. Nagar / Tnagar). Speech engines add their own spellings.
export function pkey(s = '') {
  return norm(s).replace(/&/g, 'and').replace(/[^a-z0-9]/g, '')
    .replace(/zh/g, 'l').replace(/([tdbpkg])h/g, '$1').replace(/sh/g, 's').replace(/ch/g, 'c')
    .replace(/w/g, 'v').replace(/ee|ie/g, 'i').replace(/oo|ou/g, 'u').replace(/aa/g, 'a').replace(/y/g, 'i')
    .replace(/q/g, 'k').replace(/z/g, 's')
    .replace(/(.)\1+/g, '$1');
}

// Looser sound key for speech that came in Tamil script. Tamil writes k/g, t/d, p/b and s/ch/j
// with one letter each, so கிண்டி arrives as "kindi" and has to find Guindy.
export function tkey(s = '') {
  const k = norm(s).replace(/&/g, 'and').replace(/[^a-z]/g, '')
    .replace(/zh/g, 'l').replace(/([tdbpkgcsj])h/g, '$1').replace(/ea/g, 'i')
    .replace(/[gk]/g, 'k').replace(/[dt]/g, 't').replace(/[bp]/g, 'p').replace(/[jcsz]/g, 's').replace(/f/g, 'p').replace(/q/g, 'k').replace(/x/g, 'ks')
    .replace(/w/g, 'v').replace(/ee|ie/g, 'i').replace(/oo|ou/g, 'u').replace(/aa/g, 'a').replace(/y/g, 'i')
    .replace(/(.)\1+/g, '$1');
  return k.length > 4 ? k.replace(/([^aeiou])u$/, '$1') : k; // spoken Tamil adds a final u: "Koyambedu"/"koyambed"
}

export function lev(a, b) {
  const m = a.length, n = b.length;
  if (!m || !n) return Math.max(m, n);
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
export const sim = (a, b) => 1 - lev(a, b) / Math.max(a.length, b.length, 1);

const km = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lng - b.lng) * 108.1);

// Search index over areas, landmarks and every stop group.
export function buildPlaceIndex(net) {
  const entries = [];
  // Areas also answer to their Tamil name, spelt out the way Tamil speech arrives (அடையாறு -> adaiyaaru).
  const taLatin = ta => (ta ? ta.split(/[\s.]+/).filter(Boolean).map(toLatin).join(' ') : null);
  for (const p of net.places) entries.push({ ref: p.ref, kind: p.kind, name: p.name, lat: p.lat, lng: p.lng, names: [p.name, ...p.aliases], taNames: [taLatin(p.ta)].filter(Boolean) });
  for (const s of net.stops) {
    // Short name first; the official name and each half of "X Or Y" names stay searchable.
    const names = [s.name, ...new Set([s.full, ...s.full.split(/\s+Or\s+/)])].filter((n, k, a) => a.indexOf(n) === k);
    if (s.mode === 'train') {
      names.push(`${s.name} station`, `${s.name} railway station`);
      if (/^chennai /i.test(s.name)) names.push(s.name.replace(/^chennai /i, ''), `${s.name.replace(/^chennai /i, '')} station`); // "Beach", "Egmore"
    }
    if (s.mode === 'metro') { const bare = s.name.replace(/\s*metro$/i, ''); names.push(`${bare} metro station`, bare); }
    entries.push({ ref: `s:${s.id}`, g: s.i, kind: 'stop', mode: s.mode, name: s.name, full: s.full, lat: s.lat, lng: s.lng, names });
  }
  // "Thambu Chetty" for Thambu Chetty Street: people drop the last word. Only when nothing else is called that.
  const taken = new Set(entries.flatMap(e => e.names.map(pkey)));
  for (const e of entries) {
    if (e.kind !== 'stop' || e.mode !== 'bus') continue;
    // "Ariyalur Bus Stop" is just "Ariyalur", and "stop" at the end of a question is dropped before matching.
    const bare = e.name.replace(/\s+(temp )?(bus )?stop$/i, '');
    if (bare !== e.name && pkey(bare).length >= 4 && !taken.has(pkey(bare))) { e.names.push(bare); continue; }
    const short = e.name.replace(/\s+(street|road|salai|main road|koil street|high road)$/i, '');
    if (short !== e.name && /\S\s+\S/.test(short) && pkey(short).length >= 8 && !taken.has(pkey(short))) e.names.push(short);
  }
  const exact = new Map();
  const byLen = new Map();
  for (const e of entries) {
    for (const n of e.names) {
      const k = pkey(n);
      if (norm(n).replace(/[^a-z0-9]/g, '').length < 3 || k.length < 2) continue;
      (exact.get(k) || exact.set(k, []).get(k)).push(e);
      (byLen.get(k.length) || byLen.set(k.length, []).get(k.length)).push([k, e]);
    }
  }
  // The same names under the looser Tamil sound key, plus the Tamil names of areas.
  const exactT = new Map();
  const byLenT = new Map();
  for (const e of entries) {
    for (const n of [...e.names, ...(e.taNames || [])]) {
      const k = tkey(n);
      if (norm(n).replace(/[^a-z0-9]/g, '').length < 3 || k.length < 2) continue;
      const list = exactT.get(k) || exactT.set(k, []).get(k);
      if (!list.includes(e)) list.push(e);
      (byLenT.get(k.length) || byLenT.set(k.length, []).get(k.length)).push([k, e]);
    }
  }
  const routeLabels = new Set(net.patterns.filter(p => p.mode === 'bus').map(p => p.label));
  return { entries, exact, byLen, exactT, byLenT, routeLabels };
}

// Turn the entries that matched one phrase into place refs. Areas and landmarks win over single
// stops. Same-named stops close together become one place; far-apart namesakes stay separate
// so the dialog can ask which one.
function toRefs(cands) {
  const places = cands.filter(c => c.kind !== 'stop');
  const seen = new Set();
  if (places.length) return places.filter(c => !seen.has(c.ref) && seen.add(c.ref)).map(c => ({ ref: c.ref, name: c.name, lat: c.lat, lng: c.lng }));
  const clusters = [];
  for (const c of cands) {
    if (seen.has(c.ref)) continue;
    seen.add(c.ref);
    const cl = clusters.find(x => km(x, c) < 2);
    if (cl) cl.items.push(c); else clusters.push({ lat: c.lat, lng: c.lng, items: [c] });
  }
  return clusters.map(cl => ({
    ref: cl.items.length === 1 ? cl.items[0].ref : `m:${cl.items.map(x => x.g).join(',')}`,
    name: cl.items[0].name, lat: cl.lat, lng: cl.lng
  }));
}

// Find places mentioned in an utterance. Longest phrases first; exact sound-alike matches
// first, then close spellings. Each match has a score: 1 = exact, lower = a guess to confirm.
export function findPlaces(text, index, { threshold = 0.8, mode = null, tamil = false } = {}) {
  // Initials are one name: "I.O.C" and "Y W C A" start or end with words that are skipped on their own.
  const tokens = norm(text).replace(/\b(?!i m\b)[a-z](?: [a-z]\b)+/g, x => x.replace(/ /g, '')).split(' ').filter(Boolean);
  const claimed = Array(tokens.length).fill(false);
  const found = [];
  for (let size = Math.min(5, tokens.length); size >= 1; size--) {
    for (let i = 0; i + size <= tokens.length; i++) {
      if (claimed.slice(i, i + size).some(Boolean)) continue;
      const words = tokens.slice(i, i + size);
      if (SKIP.has(words[0]) || SKIP.has(words[size - 1]) || PARTICLES.has(words[0]) || PARTICLES.has(words[size - 1])) continue;
      const phrase = words.join(' ');
      if (GENERIC.has(phrase)) continue;
      const k = pkey(phrase);
      if (phrase.replace(/[^a-z0-9]/g, '').length < 3 || k.length < 2) continue;
      let cands = index.exact.get(k), score = 1;
      // Speech in Tamil script: the same lookups with the looser Tamil sound key.
      const tk = tamil && index.exactT ? tkey(phrase) : null;
      if (!cands && tk) cands = index.exactT.get(tk);
      const fuzzy = (q, byLen) => {
        let best = 0, list = [];
        for (let L = q.length - 2; L <= q.length + 2; L++) {
          for (const [key, e] of byLen.get(L) || []) {
            if (key[0] !== q[0]) continue; // first sound almost always survives speech-to-text
            const s = sim(q, key);
            if (s > best + 0.03) { best = s; list = [e]; } else if (s >= best - 0.03 && s >= threshold) list.push(e);
          }
        }
        return best >= threshold ? { cands: list.filter((e, n, a) => a.indexOf(e) === n), score: best } : null;
      };
      if (!cands && size <= 4 && k.length >= 4) {
        const f = fuzzy(k, index.byLen) || (tk && tk.length >= 4 ? fuzzy(tk, index.byLenT) : null);
        if (f) ({ cands, score } = f);
      }
      if (!cands) continue;
      // "Next train to Beach": prefer the station over Marina Beach when a train or metro was asked for.
      if (mode && mode !== 'bus') { const same = cands.filter(c => c.mode === mode); if (same.length) cands = same; }
      for (let q = i; q < i + size; q++) claimed[q] = true;
      found.push({ start: i, end: i + size, phrase, score, refs: toRefs(cands) });
    }
  }
  return { tokens, matches: found.sort((a, b) => a.start - b.start) };
}

// Tamil says "near" after the place: "Egmore pakkam" is "near Egmore". But Pakkam is also a real
// village, so the word only means "near" straight after another place. "Bus to Pakkam", "Pakkam
// poganum" and "Egmore to Pakkam" still mean the village. In Tamil script it arrives as "near".
const NEAR_AFTER = new Set(['pakkam', 'pakam', 'pakkathula', 'pakkathla', 'pakkathil', 'pakkatula', 'pakathula']);
function dropNearAfter(text, index, opts) {
  const { tokens, matches } = findPlaces(text, index, opts);
  const near = i => NEAR_AFTER.has(tokens[i]) || (opts.tamil && tokens[i] === 'near');
  const drop = new Set(matches.filter(m => near(m.end) && !matches.some(x => x !== m && x.start <= m.end && x.end > m.end + 1)).map(m => m.end));
  // "Manali pakkam" half-sounds like Manapakkam. If the words before it are exactly a place, that wins.
  for (const m of matches) {
    if (m.score === 1 || m.end - m.start < 2 || !near(m.end - 1)) continue;
    const own = findPlaces(tokens.slice(m.start, m.end - 1).join(' '), index, opts).matches;
    if (own.length === 1 && own[0].score === 1 && own[0].end === m.end - 1 - m.start && !own[0].start) drop.add(m.end - 1);
  }
  return drop.size ? tokens.filter((_, i) => !drop.has(i)).join(' ') : text;
}
// "The hospital near Egmore": near describes where they are going, not where they are.
const LANDMARK = /^(hospital|temple|church|mosque|school|college|market|office|clinic|hotel|theatre|mall|park|shop|bank|kovil|house)$/;

const ORIGIN_BEFORE = new Set(['from', 'at', 'in', 'near']);
const DEST_BEFORE = new Set(['to', 'for', 'towards', 'till', 'until']);
const DEST_AFTER = new Set(['poga', 'pogum', 'poganum', 'kku', 'ku']);
const ORIGIN_AFTER = new Set(['irundhu', 'lerndhu', 'la']);

export const isYes = t => /^(yes|yeah|yep|yup|ya|aam|aama|ama|sari|ok|okay|correct|right|haan)\b/.test(t);
export const isNo = t => /^(no|nope|illa|illai|venam|wrong)\b/.test(t);

export function detectIntent(t) {
  if (/^(start over|cancel|reset|restart)\b/.test(t)) return 'reset';
  if (/^(thank you|thanks|thank u|nandri|super|ok thanks)\b/.test(t)) return 'thanks';
  if (/\b(what can (i|you) (say|ask|do)|help me|^help$|how does this work)\b/.test(t)) return 'help';
  if (/\b(remind|alert|stops? away|nyabagam)\b/.test(t)) return 'remind';
  if (/\b(platform|nadaimedai)\b/.test(t)) return 'platform';
  if (/\b(last|kadaisi|final)\b/.test(t)) return 'last';
  if (/\b(how much|fare|ticket price|ticket cost|cost|price|evlo|evvalavu|kattanam|charge)\b/.test(t)) return 'fare';
  if (/\b(how (do|can|to) i (go|get|reach)|how to (go|get|reach)|plan|route|eppadi)\b/.test(t)) return 'plan';
  return 'next'; // "when", "next", "eppo varum", "entha bus" all land here
}

export function parseStopsAway(t) {
  const m = t.match(/\b(\d|one|two|three|four|five|irandu|moonu)\b(?=.*\b(stop|stops)\b)/);
  if (!m) return 2;
  return Number(m[1]) || WORDS[m[1]] || 2;
}

// "cheapest" / "fastest". Fastest is the default answer anyway, so only cheapest changes the pick.
export function detectPref(t) {
  if (/\b(cheapest|cheap|cheaper|low cost|lowest (fare|price|cost)|less money|budget|kammi|kammiya)\b/.test(t)) return 'cheapest';
  if (/\b(fastest|quickest|quick|fast|faster|shortest|seekiram)\b/.test(t)) return 'fastest';
  return null;
}

// When the person wants to travel, if not now: "evening", "at 7 pm", "tomorrow morning", "8:30".
// Returns { min, label, tomorrow } or null for "now". `now` is minutes since midnight.
const PARTS = { morning: [8 * 60, 'this morning'], kaalaila: [8 * 60, 'this morning'], afternoon: [14 * 60, 'this afternoon'],
  evening: [18 * 60, 'this evening'], saayangalam: [18 * 60, 'this evening'], night: [20 * 60, 'tonight'], tonight: [20 * 60, 'tonight'] };
const clockLabel = m => { const h = Math.floor(m / 60) % 24, mm = m % 60; return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`; };
export function detectWhen(t, now) {
  const tomorrow = /\b(tomorrow|tmrw|naalaikku|nalaikku)\b/.test(t);
  // "First train to Beach": the start of service, not the next one.
  if (/\b(first|mudhal|muthal) (bus|train|metro|local)\b/.test(t) && !/\b(then|than|and)\b/.test(t)) return { min: 200, label: tomorrow || now > 200 ? 'tomorrow' : 'this morning', tomorrow: tomorrow || now > 200 };
  let min = null, label = null, explicit = false;
  const ap = t.match(/\b(\d{1,2})(?:[:. ](\d{2}))?\s*(am|pm|a m|p m)\b/);
  const at = !ap && t.match(/\b(?:at|by|around|after)\s+(\d{1,2})(?:[:. ](\d{2}))?(?!\s*(stops?|minutes?|mins?|km))\b/);
  const bare = !ap && !at && t.match(/\b(\d{1,2})[:.](\d{2})\b/);
  const m = ap || at || bare;
  if (m) {
    let h = Number(m[1]); const mm = Number(m[2] || 0);
    if (h > 23 || mm > 59) return null;
    const pm = ap && /p/.test(ap[3]);
    if (ap) h = (h % 12) + (pm ? 12 : 0);
    // "at 7" with no am/pm: the next 7 o'clock, unless "morning" was also said.
    else if (h < 12 && !/\b(morning|kaalaila)\b/.test(t) && (h < 7 || h * 60 + mm < now)) h += 12;
    min = h * 60 + mm; label = clockLabel(min); explicit = true;
  } else {
    const part = Object.keys(PARTS).find(w => new RegExp(`\\b${w}\\b`).test(t));
    if (part) [min, label] = PARTS[part];
  }
  if (min == null) return tomorrow ? { min: 8 * 60, label: 'tomorrow morning', tomorrow: true } : null;
  if (tomorrow) return { min, label: `tomorrow${explicit ? ` at ${label}` : ` ${label.replace(/^this /, '').replace('tonight', 'night')}`}`, tomorrow: true };
  // Already that part of the day: answer for now. Already past a clock time: tomorrow.
  if (!explicit && min <= now + 30 && now < min + 4 * 60) return null;
  if (min < now - 15) return { min, label: explicit ? `tomorrow at ${label}` : `tomorrow ${label.replace(/^this /, '').replace('tonight', 'night')}`, tomorrow: true };
  if (min - now <= 20) return null;
  return { min, label: explicit ? `at ${label}` : label, tomorrow: false };
}

// Which kind of vehicle the person asked for, if any ("next metro to Airport").
export function detectMode(t) {
  if (/\bmetro\b/.test(t)) return 'metro';
  if (/\b(train|local|railway|rail|electric train)\b/.test(t)) return 'train';
  if (/\bbus\b/.test(t)) return 'bus';
  return null;
}

// The words after "to" / "from" that didn't match any place, e.g. "Velacheri Nagar Extension".
function unknownAfter(tokens, matches, markers) {
  for (let i = 0; i < tokens.length; i++) {
    if (!markers.has(tokens[i])) continue;
    if (matches.some(m => m.start === i + 1)) continue;
    const words = [];
    for (let j = i + 1; j < tokens.length && !SKIP.has(tokens[j]) && !PARTICLES.has(tokens[j]) && words.length < 4; j++) words.push(tokens[j]);
    if (words.length && words.join(' ').length >= 3) return words.join(' ');
  }
  return null;
}

// A bus number in the question: "when does 21G come", "bus 19 to Guindy", "A47 eppo varum".
// Letters-and-digits labels count anywhere; a plain number only next to "bus", "route" or "number".
export function findRoute(t, labels) {
  for (const m of t.matchAll(/\b([a-z]{0,2}\d{1,3}[a-z]{0,3}\d{0,2})\b/g)) {
    const raw = m[1], up = raw.toUpperCase();
    if (!labels.has(up)) continue;
    const after = t.slice(m.index + raw.length);
    if (/^\s*(stops?|minutes?|mins?|am|pm|km|rupees?)\b/.test(after)) continue;
    const before = t.slice(0, m.index);
    if (/^\d+$/.test(raw) && !/\b(bus|route|number|no)\s*$/.test(before) && !/^\s*(bus|number)\b/.test(after)) continue;
    return { label: up, raw };
  }
  return null;
}

// "I want to go to Koyambedu first, then DLF": two trips, one after the other. Returns the stops in
// the order they will be visited, or null for an ordinary one-destination question. `places` are
// the matches that are not the starting point.
// "than" is how phones often write a spoken "then".
const THEN = /\b(then|than|after that|afterwards|appuram|apram|aprom|poitu|poyitu)\b/;
function inOrder(places, tokens) {
  if (places.length < 2) return null;
  const between = places.slice(1).map((m, i) => tokens.slice(places[i].end, m.start).join(' '));
  const [a, b] = places;
  // Said in the other order: "DLF, but first Koyambedu", "DLF via Koyambedu".
  if (places.length === 2 && /\b(but .*\b(first|1st)|before that|via)\b/.test(between[0])) return [b, a];
  const joined = between.some(w => THEN.test(w) || /^(first|1st)\b/.test(w) || /\bbefore\b/.test(w))
    || tokens[a.start - 1] === 'after'
    // The "then" was lost: "bus to Guindy metro to Airport".
    || (tokens[a.start - 1] === 'to' && between.every(w => /\b(bus|train|metro)\b.*\bto$/.test(w)))
    || (between.every(w => /^(and|and to)$/.test(w)) && tokens.slice(0, a.start).some(w => DEST_BEFORE.has(w)));
  return joined ? places : null;
}

// The words that belong to each stop, so "metro to Koyambedu, then bus to DLF at 6 pm" keeps the
// metro with Koyambedu, and the bus and 6 pm with DLF. Cut at the joining word between two stops.
const JOIN = /^(then|than|after|afterwards|appuram|apram|aprom|poitu|poyitu|and|but|via|before)$/;
function partFor(m, places, tokens) {
  const said = [...places].sort((a, b) => a.start - b.start);
  const cut = (a, b) => { const gap = tokens.slice(a.end, b.start); let j = gap.findIndex(w => JOIN.test(w)); if (j < 0) j = gap.findIndex(w => /^(bus|train|metro)$/.test(w)); return a.end + Math.max(j, 0); };
  const i = said.indexOf(m);
  return tokens.slice(i ? cut(said[i - 1], m) : 0, i < said.length - 1 ? cut(m, said[i + 1]) : tokens.length).join(' ');
}
// Any word here that could be a place we failed to recognise?
const hasUnknown = words => words.some(w => (w.length > 1 || /[b-hj-ln-rt-z]/.test(w)) && !SKIP.has(w) && !PARTICLES.has(w) && !DEST_AFTER.has(w));

// Full parse: intent + which place is the origin / destination (if marked).
export function parseUtterance(text, index, now = null, { tamil = false } = {}) {
  let t = norm(text);
  const route = index.routeLabels ? findRoute(t, index.routeLabels) : null;
  const mode0 = detectMode(t);
  const placeText = dropNearAfter(route ? t.replace(new RegExp(`\\b${route.raw}\\b`), ' ').replace(/\s+/g, ' ') : t, index, { mode: mode0, tamil });
  const { tokens, matches } = findPlaces(placeText, index, { mode: mode0, tamil });
  let intent = detectIntent(t);
  if (route && (intent === 'next' || intent === 'plan')) intent = 'route';
  // "bus number 999X": clearly a bus number, just not one we know.
  const badRoute = !route && t.match(/\b(?:bus|route|number|no)\s+([a-z]{0,2}\d{1,3}[a-z]{0,3}\d{0,2})\b(?!\s*(stops?|minutes?|mins?))/);
  const out = { text: t, intent, route: route?.label ?? null, routeUnknown: badRoute ? badRoute[1].toUpperCase() : null, mode: route ? 'bus' : mode0, origin: null, destination: null, unmarked: [], matches, unknown: null,
    stops: null, missed: false, missedFirst: false, pref: detectPref(t), when: now == null ? null : detectWhen(t, now), outside: null, offTopic: false };
  // Words that matched no Chennai place but name another city: "bus to Bangalore".
  const free = tokens.filter((_, i) => !matches.some(m => i >= m.start && i < m.end));
  const pairs = free.slice(1).map((w, i) => `${free[i]} ${w}`);
  out.outside = [...pairs, ...free].find(w => OUTSIDE.has(w)) ?? null;
  if (out.outside) out.outside = out.outside.replace(/\b[a-z]/g, c => c.toUpperCase());
  out.offTopic = intent === 'next' && !matches.length && !route && !badRoute && (OFF_TOPIC.test(t) || (!TRAVEL.test(t) && free.length > 4));
  for (const m of matches) {
    const before = tokens[m.start - 1], before2 = tokens[m.start - 2], after = tokens[m.end];
    const slot = before === 'near' && LANDMARK.test(before2 || '') ? 'destination' : ORIGIN_BEFORE.has(before) || ORIGIN_BEFORE.has(before2) && !DEST_BEFORE.has(before) || ORIGIN_AFTER.has(after) ? 'origin'
      : DEST_BEFORE.has(before) || DEST_BEFORE.has(before2) || DEST_AFTER.has(after) ? 'destination' : null;
    // "Koyambedu to DLF": the place before a lone "to" is where the trip starts.
    if (slot === 'destination' && out.destination && tokens.slice(out.destination.end, m.start).join(' ') === 'to' && !out.origin) out.origin = out.destination;
    if (slot) out[slot] = m; else out.unmarked.push(m);
  }
  // Several stops in one sentence. "...then from Koyambedu to DLF" repeats the first stop as a
  // starting point; that is the second trip's start, not where the person is now.
  const same = (a, b) => a && b && slotValue(a) === slotValue(b);
  let places = matches.filter(m => m !== out.origin);
  if (places.length && out.origin && places[0].start < out.origin.start && same(places[0], out.origin)) out.origin = null;
  places = places.filter((m, i) => !i || !same(m, places[i - 1]));
  out.stops = inOrder(places, tokens);
  if (out.stops) {
    const all = out.stops;
    const last = Math.max(...matches.map(m => m.end));
    const gaps = places.slice(1).map((m, i) => tokens.slice(places[i].end, m.start).join(' ').split(THEN));
    const after = tokens.slice(last).join(' ');
    // A place it didn't recognise in the middle or at the end ("...then back home").
    out.missed = (THEN.test(after) && hasUnknown(after.split(THEN).pop().split(' ')))
      || (!out.origin && gaps.some(g => g.length > 3 && hasUnknown(g.slice(2, -2).join(' ').split(' '))));
    out.stops = all.map(m => {
      const part = partFor(m, all, tokens), mode = detectMode(part);
      // "Metro to Koyambedu" means the metro station, but only for the stop the metro was said with.
      const own = findPlaces(m.phrase, index, { mode, tamil }).matches[0];
      return { ...m, refs: own?.refs ?? m.refs, part };
    });
    out.destination = out.stops[0]; out.unmarked = [];
    out.mode = route ? 'bus' : detectMode(out.stops[0].part);
    out.when = now == null ? null : detectWhen(out.stops[0].part, now);
  }
  // "Koyambedu first, then <something it didn't recognise>": never drop the second half silently.
  else if (places.length === 1) {
    const rest = tokens.slice(places[0].end).join(' ');
    out.missed = THEN.test(rest) && !matches.some(m => m.start > places[0].start)
      && hasUnknown(rest.split(THEN).pop().split(' '));
    // People pause after "Koyambedu first", and the phone stops listening there.
    if (/^(first|1st)$|^((first|1st) )?(and )?(then|than)( i)?( have to| want to| need to)?( go)?( to)?$/.test(rest)) out.missed = true;
    // A mode or time said after "then" belongs to the place we missed, not to this one.
    if (out.missed && THEN.test(rest)) {
      const part = tokens.slice(0, places[0].end).join(' ') + ' ' + rest.split(THEN)[0];
      out.mode = route ? 'bus' : detectMode(part);
      out.when = now == null ? null : detectWhen(part, now);
      const own = findPlaces(places[0].phrase, index, { mode: out.mode, tamil }).matches[0];
      if (own && out.destination === places[0]) out.destination = { ...places[0], refs: own.refs };
    }
    // The first place was garbled: "bus to Indy then metro to Airport".
    const start = tokens.slice(0, places[0].start);
    const j = start.findIndex(w => /^(then|than|after|afterwards|appuram)$/.test(w));
    out.missedFirst = j > 0 && !out.origin && Boolean(unknownAfter(start.slice(0, j), [], DEST_BEFORE));
  }
  for (const m of out.unmarked) {
    if (!out.destination) out.destination = m;
    else if (!out.origin) out.origin = m;
  }
  const unk = unknownAfter(tokens, matches, new Set([...DEST_BEFORE, 'from']));
  if (unk && !matches.some(m => unk.includes(m.phrase))) out.unknown = unk;
  if (!matches.length && !out.unknown) {
    // "Velachery poga" style, or a bare name we don't know.
    const words = tokens.filter(w => !SKIP.has(w) && !PARTICLES.has(w) && !DEST_AFTER.has(w) && !ORIGIN_AFTER.has(w));
    if (words.length && words.length <= 4 && words.join('').length >= 4 && out.intent === 'next') out.unknown = words.join(' ');
  }
  return out;
}

// A match becomes a slot value: one ref, or an array of refs when it's ambiguous.
export const slotValue = m => (m.refs.length === 1 ? m.refs[0].ref : m.refs.map(r => r.ref));
