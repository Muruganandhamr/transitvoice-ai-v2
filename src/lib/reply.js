// Reply builder: turns trip results into
//   speech -> one or two short English sentences (spoken first)
//   ta     -> the same message in simple Tamil (caption, and spoken if a Tamil voice exists)
//   card   -> structured data the UI draws as a big route board
// Rule: every spoken reply is at most two sentences. No timetables.
import { fareSaid } from './fares.js';
import { km, stopLabel, stopFull, headsign, clock, metroFare, DAY } from './network.js';

export const roundMin = m => Math.max(1, Math.round(m));
const mins = m => `${roundMin(m)} ${roundMin(m) === 1 ? 'minute' : 'minutes'}`;
const MODE_WORD = { bus: 'bus', train: 'train', metro: 'metro' };
const MODE_PLURAL = { bus: 'buses', train: 'trains', metro: 'metro trains' };
const taMode = m => ({ bus: 'பேருந்து', train: 'ரயில்', metro: 'மெட்ரோ' }[m] || '');
const title = s => s.replace(/\b[a-z]/g, c => c.toUpperCase());

// How people say a vehicle: "Bus 19", "The Tambaram train", "The Blue Line metro".
export function vehicle(net, p, dest = null) {
  if (p.mode === 'bus') return `Bus ${p.label}`;
  const end = headsign(net, p).replace(/ station$/, '');
  const same = dest && (dest.includes(end) || end.includes(dest));
  if (p.mode === 'train') return same ? 'The train' : `The ${end} train`;
  return p.label.includes('–') ? `The metro to ${headsign(net, p).replace(/ Metro$/, '')}` : `The ${p.label} Line metro`;
}
const vehicleLower = (net, p) => vehicle(net, p).replace(/^The /, 'the ');
const shortVehicle = (net, p) => (p.mode === 'bus' ? `bus ${p.label}` : vehicleLower(net, p));
const taPlace = place => place.ta || place.name;
// What the big board shows. Buses and metro lines go by number or colour; a suburban train's code
// ("CGL", "TBM") means nothing to riders, who read where it is going, so show that instead.
// What is written on the vehicle and where its route starts and ends, for the badges on screen.
const bare = s => s.replace(/ (Metro|station)$/, '');
export const who = (net, p) => ({ num: p.num || null, start: bare(stopLabel(net, p.s[0])), end: bare(headsign(net, p)) });
export const lineId = (net, p) => (p.mode === 'train' ? headsign(net, p).replace(/ station$/, '') : p.label);

export const POPULAR = ['T. Nagar', 'Guindy', 'Tambaram', 'Koyambedu', 'Chennai Central', 'Velachery', 'Anna Nagar', 'Adyar'];

// "in about 9 minutes" for now, "at 6:05 pm" when the person asked about a later time.
const whenText = (dep, now, opt) => (opt?.when ? `at ${clock(dep)}` : `in about ${mins(dep - now)}`);
const capFirst = s => s.charAt(0).toUpperCase() + s.slice(1);
const lead = opt => (opt?.when ? `${capFirst(opt.when.label)}, ` : '');
const lowerThe = v => v.replace(/^The /, 'the ').replace(/^Bus /, 'bus ');
const DAY_NAME = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const estNote = (opt, mode) => (opt?.estimated?.(mode)
  ? `Estimated ${DAY_NAME[opt.weekday] || ''} times`.replace('  ', ' ') : null);

// Cards show official names (the screen cuts long ones with "…"); speech uses the short names.
const onScreen = B => B.fullName || B.name;
// `later`: how much later than the main answer this one gets there, so "Other ways" explains
// why it wasn't the pick when it leaves at the same time.
export const option = (net, o, now, best = null) => ({ mode: o.p.mode, id: lineId(net, o.p), ...who(net, o.p), wait: o.dep - now, ride: o.arr - o.dep, from: stopFull(net, o.from),
  later: best ? Math.round(o.arr - best.arr) : 0 });

// "No direct metro right now" suggests there might be one later. If the place has no station, say so.
const noDirect = (asked, B, opt) => (opt.noStation
  ? `${B.name} has no ${opt.noStation.mode === 'metro' ? 'metro' : 'train'} station. The nearest is ${opt.noStation.name}, about ${opt.noStation.km < 0.95 ? `${Math.max(1, Math.round(opt.noStation.km * 10)) * 100} metres` : `${Math.round(opt.noStation.km)} km`} away.`
  : `No direct ${MODE_WORD[asked]} ${opt.when ? opt.when.label : 'right now'}.`);

// Two-stop trips have more to say, so they drop the "next one" sentence.
const short = s => s.replace(/ The next one is .*$/, '');
const shortTa = (s = '') => s.replace(/ அடுத்தது .*$/, '');

const vehicleOf = a => (a.mode === 'bus' ? `Bus ${a.id}` : a.mode === 'metro' ? `The ${a.id} Line metro` : `The ${a.id} train`);

const fareLine = (mode, B, c) => (mode === 'bus'
  ? `The bus to ${B.name} costs about ₹${c.min} on an ordinary bus, or ₹${c.max} on a deluxe.`
  : `The ${MODE_WORD[mode]} to ${B.name} costs about ₹${c.min}${mode === 'train' ? ', second class' : ''}.`);

// "Metro to Kasimedu" ends at Tondiarpet, 600 m from Kasimedu. Say which station it really is.
const endsAway = (net, g, B) => {
  const s = net.stops[g];
  if (s.mode === 'bus' || B.kind !== 'area') return null;
  const name = stopLabel(net, g).replace(/ (Metro|station)$/, ''), d = km(s, B), plainName = x => x.toLowerCase().replace(/[^a-z]/g, '');
  if (d < 0.5 || plainName(name).includes(plainName(B.name)) || plainName(B.name).includes(plainName(name))) return null;
  return { name, text: d < 0.95 ? `${Math.round(d * 10) * 100} metres` : `${Math.round(d)} km`, mode: s.mode };
};

export const R = {
  // ---------- follow-ups about the trip on screen ----------
  lead: (reply, kind) => ({ ...reply,
    speech: `${kind === 'other' ? 'Another way.' : 'Okay, the one after that.'} ${reply.speech}`,
    ta: `${kind === 'other' ? 'வேறு வழி:' : 'சரி, அடுத்தது:'} ${reply.ta}` }),
  noOther: a => ({ speech: `I couldn't find another way soon. ${vehicleOf(a)} is still the one to take.`, ta: `வேறு வழி இல்லை. ${a.id} சிறந்தது.` }),
  notLive: () => ({
    speech: "No, these are timetable times. I can't see where the bus or train is right now, so it may come earlier or later.",
    ta: 'இது அட்டவணை நேரம் மட்டுமே. வண்டி இப்போது எங்கே இருக்கிறது என்று எனக்குத் தெரியாது.' }),
  howLong: a => ({ speech: `About ${mins(a.arr - a.dep)}. ${vehicleOf(a)} leaves at ${clock(a.dep)} and you reach ${a.to} at about ${clock(a.arr)}, by the timetable.`,
    ta: `சுமார் ${roundMin(a.arr - a.dep)} நிமிடம். ${clock(a.arr)} மணிக்குச் சேரும்.` }),
  getOnAt: a => ({ speech: `Get on at ${a.from}. ${vehicleOf(a)} leaves there at ${clock(a.dep)}, by the timetable.`, ta: `${a.from} இல் ஏறுங்கள். ${clock(a.dep)} மணிக்கு.` }),
  why: a => ({
    speech: a.cheapest ? 'You asked for the cheapest, and this has the lowest fare. Bus fares are my estimate from the distance.'
      : a.changes ? `There is no good direct ride, and this trip gets you there soonest, with ${a.changes} change${a.changes > 1 ? 's' : ''}.`
      : a.others ? `${vehicleOf(a)} goes there directly and gets you there first, by the timetable. You can see the other ways below.`
      : `${vehicleOf(a)} is the only direct ride I found soon.`,
    ta: a.cheapest ? 'பொதுவாக ரயில் கட்டணம் மிகக் குறைவு.' : a.changes ? 'நேரடி வண்டி இல்லை. இதுவே விரைவான வழி.' : 'இது நேரடியாகவும் சீக்கிரமாகவும் செல்லும்.' }),

  // "Koyambedu first, then DLF": name both ends of the first trip out loud, so a wrong starting
  // point is caught by ear, then say how to get the second trip.
  firstOf: (reply, A, B, next, missed) => ({
    ...reply,
    speech: `${missed ? "I didn't catch one of the places, so check the list on screen. " : ''}First, ${A.name} to ${B.name}. ${short(reply.speech)} When you're done there, say "next stop" for ${next}.`,
    ta: `${missed ? 'ஒரு இடம் புரியவில்லை, திரையில் பாருங்கள். ' : ''}முதலில் ${taPlace(B)}. ${shortTa(reply.ta)} பிறகு ${next} செல்ல "அடுத்த ஸ்டாப்" என்று சொல்லுங்கள்.`
  }),
  missedFirst: next => ({
    speech: `I got ${next}, but not the place before it. Where are you going first?`,
    ta: `${next} புரிந்தது. முதலில் எங்கே போக வேண்டும்?`, listen: true, ask: 'destination', chips: POPULAR
  }),
  missedNext: (reply, B) => ({
    ...reply,
    speech: `I got ${B.name}, but not the place after it. ${short(reply.speech)} To add it, say "then" and the place.`,
    ta: `${taPlace(B)} புரிந்தது, அடுத்த இடம் புரியவில்லை. ${shortTa(reply.ta)}`, missed: true
  }),

  welcome: () => ({ speech: '', card: null }),
  askOrigin: () => ({
    speech: 'Where are you now? Say an area, a stop or a landmark.',
    ta: 'நீங்கள் இப்போது எங்கே இருக்கிறீர்கள்?', listen: true, ask: 'origin', chips: POPULAR
  }),
  askDestination: () => ({
    speech: 'Where do you want to go?',
    ta: 'எங்கே போக வேண்டும்?', listen: true, ask: 'destination', chips: POPULAR
  }),
  disambiguate: options => ({
    speech: `Do you mean ${options.map(o => o.label).join(', or ')}?`,
    ta: `${options.map(o => o.label).join(' அல்லது ')}?`,
    listen: true, choices: options.map(o => o.label)
  }),
  confirm: name => ({
    speech: `Did you mean ${name}? Say yes or no.`,
    ta: `${name} என்று சொன்னீர்களா? ஆம் அல்லது இல்லை.`,
    listen: true, choices: ['Yes', 'No']
  }),
  retry: () => ({ speech: 'Okay. Please say it again.', ta: 'சரி. மீண்டும் சொல்லுங்கள்.', listen: true }),
  notUnderstood: () => ({
    speech: "Sorry, I didn't catch where you want to go. Please say it again.",
    ta: 'மன்னிக்கவும், புரியவில்லை. மீண்டும் சொல்லுங்கள்.', listen: true
  }),
  // We heard the name fine; it just isn't in our data. Say so, so people don't repeat it louder.
  unknownPlace: phrase => ({
    speech: `I don't know a place called ${title(phrase)} yet. Try a nearby area or landmark, or tap one below.`,
    ta: `${title(phrase)} என்ற இடம் தெரியவில்லை. அருகிலுள்ள பகுதியைச் சொல்லுங்கள்.`,
    chips: POPULAR, unknown: phrase
  }),
  samePlace: () => ({
    speech: "That's where you are now. Where do you want to go?",
    ta: 'நீங்கள் ஏற்கனவே அங்கே இருக்கிறீர்கள். எங்கே போக வேண்டும்?', listen: true, ask: 'destination'
  }),
  silence: () => ({
    speech: "I couldn't hear you. Please speak a little closer, or tap a place below.",
    ta: 'கேட்கவில்லை. மைக் அருகில் பேசுங்கள்.'
  }),
  unsupported: () => ({
    speech: '', error: 'Voice is not available in this browser. Type your question or tap a place. For voice, open this page in Chrome.'
  }),
  needRideFirst: () => ({
    speech: 'Ask me about a bus or train first, then I can alert you.',
    ta: 'முதலில் ஒரு பேருந்தைப் பற்றிக் கேளுங்கள்.'
  }),
  thanks: () => ({ speech: 'You are welcome. Safe journey!', ta: 'நன்றி. பாதுகாப்பான பயணம்!' }),
  help: () => ({
    speech: 'Ask me things like: when is the next bus to T. Nagar, or how do I go to Tambaram.',
    ta: '"தி. நகர் பஸ் எப்போ வரும்?" என்று கேளுங்கள்.',
    card: { kind: 'help' }
  }),

  // Next direct ride. `asked` is the mode the person asked for; if we answer with another mode, say so.
  next(net, best, others, A, B, now, asked, opt = {}) {
    const p = best.p;
    const switched = asked && asked !== p.mode;
    const at = stopLabel(net, best.from);
    const where = best.walk ? `${at}, a ${best.walk} minute walk,` : at;
    const sameStop = A.kind === 'stop' && A.name === at;
    const v0 = vehicle(net, p, B.name);
    const v = opt.when ? lowerThe(v0) : v0;
    // Times come from the timetable, not live tracking: say so once, in the first sentence.
    const by = opt.when ? '' : ', by the timetable';
    const first = sameStop
      ? `${lead(opt)}${v} to ${B.name} arrives ${whenText(best.dep, now, opt)}${by}.`
      : `${lead(opt)}${v} to ${B.name} leaves ${where} ${whenText(best.dep, now, opt)}${by}.`;
    const away = endsAway(net, best.to, B);
    const speech = away && !switched ? `${first} Get off at ${away.name}, about ${away.text} from ${B.name}.`
      : switched && opt.slowerBy
      ? `The ${MODE_WORD[p.mode]} is faster here: the ${MODE_WORD[asked]} needs a change and takes about ${mins(opt.slowerBy)} longer. ${first}`
      : switched
      ? `${noDirect(asked, B, opt)} ${first}`
      : `${first}${best.next != null ? ` The next one is ${opt.when ? `at ${clock(best.next)}` : `in ${mins(best.next - now)}`}.` : ''}`;
    const fare = p.mode === 'metro' ? metroFare(net, best.from, best.to) : null;
    return {
      speech,
      ta: `${taPlace(B)} செல்ல ${p.label} ${taMode(p.mode)} ${roundMin(best.dep - now)} நிமிடத்தில் ${at} வரும்.` +
        (best.next != null && !switched ? ` அடுத்தது ${roundMin(best.next - now)} நிமிடத்தில்.` : ''),
      card: {
        kind: 'next', mode: p.mode, id: lineId(net, p), ...who(net, p), wait: best.dep - now, next: best.next != null ? best.next - now : null,
        ride: best.arr - best.dep, to: onScreen(B), off: stopFull(net, best.to), from: stopFull(net, best.from), walk: best.walk, towards: headsign(net, p, true), fare,
        platform: p.p?.[best.i] || null, switched: switched ? asked : null, noStation: Boolean(switched && opt.noStation), faster: switched && opt.slowerBy ? roundMin(opt.slowerBy) : null,
        depAt: clock(best.dep), arriveAt: clock(best.arr),
        at: opt.when ? clock(best.dep) : null, whenLabel: opt.when?.label ?? null, nextAt: opt.when && best.next != null ? clock(best.next) : null,
        note: [away ? `Get off at ${away.name}, ${away.text} away` : null, estNote(opt, p.mode)].filter(Boolean).join(' · ') || null,
        options: others.slice(0, 2).map(o => ({ ...option(net, o, now, best), at: opt.when ? clock(o.dep) : null }))
      }
    };
  },

  // "Cheapest way to X", by fare.
  cheapest(net, best, cost, A, B, now, opt = {}) {
    const base = R.next(net, best, [], A, B, now, null, opt);
    const firstSentence = base.speech.split(/(?<=\.)\s/)[0];
    const s1 = cost
      ? `The cheapest direct way is the ${MODE_WORD[best.p.mode]}, ${best.p.mode === 'bus' ? 'from ' : ''}about ₹${cost.min}.`
      : `The ${MODE_WORD[best.p.mode]} is usually the cheapest way to ${B.name}.`;
    return {
      ...base,
      speech: `${s1} ${firstSentence}`,
      ta: `${taPlace(B)} செல்ல குறைந்த செலவு: ${best.p.label} ${taMode(best.p.mode)}. ${base.ta}`,
      card: { ...base.card, pref: 'cheapest',
        note: [cost ? 'Cheapest' : 'Usually cheapest', base.card.note].filter(Boolean).join(' · ') }
    };
  },

  // Asked about a place outside the network ("bus to Bangalore").
  outside: city => ({
    speech: `I only cover Chennai. For ${city}, use an intercity bus or train app.`,
    ta: `நான் சென்னைக்குள் மட்டுமே உதவ முடியும். ${city} பயணத்துக்கு வெளியூர் பேருந்து அல்லது ரயில் முன்பதிவு செயலியைப் பாருங்கள்.`,
    scope: 'outside'
  }),
  // Not a travel question at all ("what's the weather").
  offTopic: () => ({
    speech: 'I only help with buses, trains and metro in Chennai.',
    ta: 'சென்னை பேருந்து, ரயில், மெட்ரோ பற்றி மட்டுமே உதவ முடியும்.',
    chips: POPULAR, ask: 'destination', scope: 'offTopic'
  }),

  plan(net, trip, B, now, asked, opt = {}) {
    const rides = trip.legs.filter(l => l.mode !== 'walk');
    const endAt = (l, n) => {
      const stop = stopLabel(net, l.to);
      if (n < rides.length - 1 || stop.toLowerCase().includes(B.name.toLowerCase())) return stop;
      const away = endsAway(net, l.to, B);
      return away ? `${stop}, about ${away.text} from ${B.name}` : `${stop}, ${B.kind === 'landmark' ? 'near' : 'in'} ${B.name}`;
    };
    const parts = rides.map((l, n) => (n === 0
      ? `Take ${shortVehicle(net, l.p)} from ${stopLabel(net, l.from)} to ${endAt(l, n)}`
      : `then ${shortVehicle(net, l.p)} to ${endAt(l, n)}`));
    const away = asked && rides[rides.length - 1].mode === asked && endsAway(net, rides[rides.length - 1].to, B);
    const note = away ? `${B.name} has no ${MODE_WORD[asked]} station. The nearest is ${away.name}, about ${away.text} away. `
      : asked && opt.slowerBy && !rides.some(l => l.mode === asked) ? `This is faster than the ${MODE_WORD[asked]}, which takes about ${mins(opt.slowerBy)} longer. `
      : asked && !rides.some(l => l.mode === asked) ? `${noDirect(asked, B, opt)} `
      : asked && opt.noStation ? `${noDirect(asked, B, opt)} `
      : asked && rides.length > 1 && !rides.every(l => l.mode === asked) ? `No direct ${MODE_WORD[asked]}, but you can change${rides.length > 2 ? '' : ' once'}. `
      : asked && rides.length > 1 && rides.every(l => l.mode === asked) ? `No direct ${MODE_WORD[asked]}, but you can change once. ` : '';
    // By ear, two steps is the limit. Longer plans: say the first step, the rest is on screen.
    const full = `${parts.join(', ')}.`;
    const more = rides.length - 1;
    const said = rides.length <= 2 && full.length <= 150 ? full
      : `${parts[0]}. Then ${more} more ${more === 1 ? 'step' : 'steps'}, shown on screen.`;
    const speech = `${note}${opt.when ? `${capFirst(opt.when.label)}: ` : ''}${said} It leaves ${opt.when ? `at ${clock(trip.dep)}` : `in about ${mins(trip.dep - now)}, by the timetable`}.`;
    const fare = rides.every(l => l.mode === 'metro') ? rides.reduce((s, l) => s + (metroFare(net, l.from, l.to) || 0), 0) || null : null;
    return {
      speech,
      ta: `${rides.map(l => `${l.label} ${taMode(l.mode)}`).join(', பிறகு ')} மூலம் ${taPlace(B)} செல்லுங்கள். ${roundMin(trip.dep - now)} நிமிடத்தில் புறப்படும்.`,
      card: {
        kind: 'plan', total: trip.arr - now, wait: trip.dep - now, to: onScreen(B), fare, changes: rides.length - 1,
        depAt: clock(trip.dep), arriveAt: clock(trip.arr),
        at: opt.when ? clock(trip.dep) : null, whenLabel: opt.when?.label ?? null,
        note: [note ? (opt.slowerBy ? `Faster than the ${MODE_WORD[asked]}` : opt.noStation || away ? `No ${MODE_WORD[asked]} station there` : `No direct ${MODE_WORD[asked]}`) : null, ...new Set(rides.map(l => estNote(opt, l.mode)))].filter(Boolean).join(' · ') || null,
        legs: trip.legs.map(l => (l.mode === 'walk'
          ? { mode: 'walk', minutes: l.minutes, to: stopFull(net, l.to) }
          : { mode: l.mode, id: lineId(net, l.p), ...who(net, l.p), from: stopFull(net, l.from), to: stopFull(net, l.to), at: clock(l.dep), platform: l.p.p?.[l.i] || null }))
      }
    };
  },

  platform(net, hit, B, now) {
    const station = stopLabel(net, hit.station);
    const v = vehicle(net, hit.p);
    const lead = hit.distKm > 1.5 ? `The nearest station with this train is ${station}, about ${Math.round(hit.distKm)} km away. `
      : hit.distKm > 0.4 ? `The nearest station is ${station}. ` : '';
    const when = hit.distKm > 1.5 ? `at ${clock(hit.dep)}` : `in ${mins(hit.dep - now)}`;
    const speech = hit.platform
      ? `${lead}Platform ${hit.platform} for ${vehicleLower(net, hit.p)}, ${when}.`
      : `${lead}${v} leaves ${when}. The platform isn't listed, so check the board.`;
    return {
      speech,
      ta: hit.platform
        ? `${taPlace(B)} ரயில்: நடைமேடை ${hit.platform}, ${roundMin(hit.dep - now)} நிமிடத்தில்.`
        : `${taPlace(B)} ரயில் ${roundMin(hit.dep - now)} நிமிடத்தில். நடைமேடையை பலகையில் பாருங்கள்.`,
      card: {
        kind: 'platform', mode: 'train', id: lineId(net, hit.p), ...who(net, hit.p), platform: hit.platform, wait: hit.dep - now, depAt: clock(hit.dep),
        to: onScreen(B), station: stopFull(net, hit.station), towards: headsign(net, hit.p, true), next: hit.next != null ? hit.next - now : null
      }
    };
  },

  // A bus number with no destination: say when it comes, in each direction.
  routeHere(net, list, A, now) {
    const [a, b] = list;
    const at = stopLabel(net, a.from);
    const where = a.walk > 2 ? `${at}, a ${a.walk} minute walk,` : at;
    const s1 = `Bus ${a.p.label} towards ${headsign(net, a.p)} leaves ${where} in ${mins(a.dep - now)}.`;
    const s2 = b ? ` Towards ${headsign(net, b.p)}, in ${mins(b.dep - now)}.` : '';
    return {
      speech: s1 + s2,
      ta: `${a.p.label} பேருந்து ${roundMin(a.dep - now)} நிமிடத்தில் ${at} வரும்.`,
      card: { kind: 'next', mode: 'bus', id: a.p.label, wait: a.dep - now, next: null, ride: null, depAt: clock(a.dep), to: headsign(net, a.p, true),
        from: stopFull(net, a.from), walk: a.walk, towards: null, options: list.slice(1, 3).map(o => ({ mode: 'bus', id: o.p.label, towards: headsign(net, o.p, true), wait: o.dep - now, ride: 0, from: stopFull(net, o.from) })) }
    };
  },
  routeNotHere: (label, A, near, net) => ({
    speech: near && near.d < 15
      ? `Bus ${label} doesn't stop near ${A.name}. Its closest stop is ${stopLabel(net, near.g)}, about ${Math.max(1, Math.round(near.d))} km away.`
      : `Bus ${label} doesn't stop near ${A.name} in the next few hours. Ask "next bus to" a place and I'll find one.`,
    ta: `${label} பேருந்து ${A.ta || A.name} அருகில் இல்லை.`, card: null
  }),
  routeUnknown: label => ({
    speech: `I don't know a bus numbered ${label}. Try saying where you want to go instead.`,
    ta: `${label} என்ற பேருந்து தெரியவில்லை.`, chips: POPULAR
  }),
  routeNotThere(net, label, B, alt, now) {
    const s2 = alt ? ` ${vehicle(net, alt.p, B.name)} does, in ${mins(alt.dep - now)}.` : '';
    return { speech: `Bus ${label} doesn't go to ${B.name} from here.${s2}`, ta: `${label} ${taPlace(B)} போகாது.`, card: null, listen: false };
  },

  // "How much is it?": the fare first, then when it leaves. See lib/fares.js for where each number comes from.
  fare(net, best, cost, B, now, asked = null) {
    const p = best.p, next = R.next(net, best, [], { kind: 'area' }, B, now, null);
    const leaves = p.mode === 'metro' ? `${vehicle(net, p, B.name)} leaves in ${mins(best.dep - now)}.` : `${vehicle(net, p, B.name)} leaves ${stopLabel(net, best.from)} in ${mins(best.dep - now)}.`;
    const missing = asked === 'metro' && p.mode !== 'metro' ? "I don't have a metro fare for that trip. " : '';
    if (!cost) return { speech: `${missing || `I don't have a ${MODE_WORD[p.mode]} fare for that trip. `}${leaves}`, ta: `${taMode(asked || p.mode)} கட்டணம் என்னிடம் இல்லை. ${next.ta}`, card: next.card };
    return { speech: `${missing}${fareLine(p.mode, B, cost)} ${leaves}`, ta: `${taPlace(B)} ${taMode(p.mode)} கட்டணம் சுமார் ${fareSaid(cost).replace(' to ', ' முதல் ')}. ${next.ta}`, card: next.card };
  },
  farePlan(net, trip, cost, B, now, opt) {
    const base = R.plan(net, trip, B, now, null, opt), n = trip.rides - 1;
    if (!cost) return { ...base, speech: `I don't have the fare for part of that trip. ${base.speech}` };
    return { ...base, speech: `The trip to ${B.name} costs about ${fareSaid(cost)} in all${n ? `, with ${n} change${n > 1 ? 's' : ''}` : ''}. The steps are on screen.`, ta: `${taPlace(B)} பயணக் கட்டணம் மொத்தம் சுமார் ${fareSaid(cost).replace(' to ', ' முதல் ')}.` };
  },
  // Nothing is running at this hour, but a fare is the same at any hour.
  fareOnly(net, w, cost, B) {
    const rides = w.legs ? w.legs.filter(l => l.mode !== 'walk') : [w];
    if (!cost) return { speech: `I don't have the fare to ${B.name}. Please ask at the counter.`, ta: `${taPlace(B)} கட்டணம் என்னிடம் இல்லை.` };
    const one = rides.length === 1, mode = rides[0].p.mode;
    return { speech: `${one ? fareLine(mode, B, cost) : `The trip to ${B.name} costs about ${fareSaid(cost)} in all, with ${rides.length - 1} change${rides.length > 2 ? 's' : ''}.`} Nothing is running there right now.`,
      ta: `${taPlace(B)} கட்டணம் சுமார் ${fareSaid(cost).replace(' to ', ' முதல் ')}.`,
      card: { kind: 'fare', mode, cost, to: onScreen(B), from: stopFull(net, rides[0].from), changes: rides.length - 1 } };
  },

  // Metro fare from the nearest station, for a place that has no direct metro of its own.
  fareNear(net, { from, to, fare, distKm }, B) {
    const dest = stopLabel(net, to).replace(/ Metro$/, ''), at = stopLabel(net, from).replace(/ Metro$/, '');
    const away = distKm < 0.95 ? '' : `, about ${Math.round(distKm)} km away`;
    return {
      speech: `The metro to ${dest} costs about ₹${fare}. That is from ${at}, the nearest metro station${away}.`,
      ta: `${at} மெட்ரோ நிலையத்திலிருந்து ${taPlace(B)} மெட்ரோ கட்டணம் சுமார் ₹${fare}.`,
      card: { kind: 'fare', mode: 'metro', fare, cost: { min: fare, max: fare }, to: stopFull(net, to), from: stopFull(net, from), km: Math.max(1, Math.round(distKm)) }
    };
  },

  noTrain: B => ({
    speech: `I couldn't find a train that goes to ${B.name}. Ask "next bus to ${B.name}" instead.`,
    ta: `${taPlace(B)} செல்ல ரயில் இல்லை. பேருந்து கேளுங்கள்.`,
    card: { kind: 'none', to: onScreen(B) }
  }),

  last(net, hit, A, B, now) {
    const at = stopLabel(net, hit.from);
    const gone = hit.dep < now;
    const v = hit.p.mode === 'bus' ? `bus ${hit.p.label}` : vehicleLower(net, hit.p);
    const speech = gone
      ? `The last direct ${MODE_WORD[hit.p.mode]} to ${B.name} today, ${v}, left ${at} at ${clock(hit.dep)}. Ask "how do I go to ${B.name}" to find another way.`
      : `The last ${v} to ${B.name} leaves ${at} at ${clock(hit.dep)}${hit.dep - now <= 90 ? `, in ${mins(hit.dep - now)}` : ''}.`;
    return {
      speech,
      ta: `${taPlace(B)} செல்ல கடைசி ${hit.p.label} ${taMode(hit.p.mode)} ${clock(hit.dep)} மணிக்கு.`,
      card: { kind: 'last', mode: hit.p.mode, id: lineId(net, hit.p), ...who(net, hit.p), at: clock(hit.dep), wait: hit.dep - now, gone, to: onScreen(B), from: stopFull(net, hit.from) }
    };
  },

  // Nothing running now: say when the last one went and when the first one comes.
  night(net, last, first, B, now, asked, opt = {}) {
    const kind = MODE_PLURAL[asked] || 'buses or trains';
    const s1 = `No more ${kind} to ${B.name} tonight.`;
    const s2 = first
      ? `The first one ${first.dep >= DAY ? 'tomorrow ' : ''}is ${shortVehicle(net, first.p)} at ${clock(first.dep)} from ${stopLabel(net, first.from)}${first.changes ? `, with ${first.changes} change${first.changes > 1 ? 's' : ''}` : ''}.`
      : last ? `The last one left at ${clock(last.dep)}.` : '';
    return {
      speech: `${s1} ${s2}`.trim(),
      ta: `இன்று இரவு ${taPlace(B)} செல்ல ${taMode(asked) || 'வாகனம்'} இல்லை.` + (first ? ` ${first.dep >= DAY ? 'நாளை ' : ''}முதல் ${first.p.label} ${clock(first.dep)} மணிக்கு.` : ''),
      card: {
        kind: 'night', to: onScreen(B), last: last ? clock(last.dep) : null,
        first: first ? { mode: first.p.mode, id: lineId(net, first.p), ...who(net, first.p), at: clock(first.dep), from: stopFull(net, first.from), tomorrow: first.dep >= DAY } : null
      }
    };
  },

  notFound: (B, asked) => ({
    speech: `I couldn't find a ${MODE_WORD[asked] || 'bus or train'} to ${B.name} in the next few hours.`,
    ta: `${taPlace(B)} செல்ல இப்போது ${taMode(asked) || 'வாகனம்'} இல்லை.`,
    card: { kind: 'none', to: onScreen(B) }
  }),

  reminder(net, last, stopsAway, inMin, startsHere) {
    const v = shortVehicle(net, last.p);
    if (startsHere) {
      const lead = Math.max(0.2, inMin);
      return {
        speech: `${title(v)} starts close to here, so I'll alert you about 2 minutes before it leaves, in about ${mins(lead)}.`,
        ta: `${last.p.label} புறப்படுவதற்கு 2 நிமிடம் முன் நினைவூட்டுகிறேன்.`,
        reminder: { id: last.p.label, mode: last.p.mode, stopsAway: 0, inMin: lead }
      };
    }
    if (inMin <= 0.5) {
      return {
        speech: `${title(v)} is already about ${stopsAway} stops away or closer. Get ready now.`,
        ta: `${last.p.label} அருகில் வந்துவிட்டது. தயாராகுங்கள்.`
      };
    }
    return {
      speech: `Okay. I'll alert you when ${v} is about ${stopsAway} stops away, in about ${mins(inMin)}.`,
      ta: `${last.p.label} சுமார் ${stopsAway} நிறுத்தம் தொலைவில் வரும்போது நினைவூட்டுகிறேன்.`,
      reminder: { id: last.p.label, mode: last.p.mode, stopsAway, inMin }
    };
  }
};
