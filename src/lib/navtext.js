// Words for the trip guide, on screen and spoken, in English and Tamil.
// Two rules. (1) Never tell anyone to get down while it is moving: "when it stops".
// (2) When the count comes from the timetable and not GPS, say so and ask them to check the stop name.
import { rideOn, clock, headsign, stopLabel } from './network.js';
import { vehicle } from './reply.js';
import { step, legNow, progress, walkInfo, ridesHere, tripClock } from './journey.js';

const s1 = n => (n === 1 ? '' : 's');
// "350 m", "1.2 km". Rounded, because GPS and straight-line distance are both rough.
export const dist = m => (m < 1000 ? `${Math.max(50, Math.round(m / 50) * 50)} m` : `${(m / 1000).toFixed(1)} km`);
const sayDist = m => (m < 1000 ? `${Math.max(50, Math.round(m / 50) * 50)} metres` : `${(m / 1000).toFixed(1)} kilometres`);
const taDist = m => (m < 1000 ? `${Math.max(50, Math.round(m / 50) * 50)} மீட்டர்` : `${(m / 1000).toFixed(1)} கிலோமீட்டர்`);

const en = {
  start: 'Start trip', guideTo: p => `Trip to ${p}`, reach: t => `Reach about ${t}`, stepOf: (a, b) => `Step ${a} of ${b}`,
  walk: 'Walk', wait: 'Wait here', ride: 'On the way', done: 'You have arrived',
  walkTo: p => `Walk to ${p}`, away: 'away', takeAt: (v, t) => `Then ${v}, ${t} by the timetable`,
  waitFor: 'Get on', towards: p => `going towards ${p}`, dueAt: t => `Due ${t} by the timetable`, dueNow: 'Due now', inMin: 'min', platform: p => `Platform ${p}`, checkSide: 'Check it says this on the front. If not, try the other side of the road.',
  checkBoard: 'Check the board on the platform before you get on.',
  getDownAt: 'Get down at', stopsLeft: n => `stop${s1(n)} left`, nextStop: p => `Next: ${p}`, yourStop: 'Your stop is next', here: 'Your stop is here', whenStops: 'Get down when it stops',
  atStop: "I'm at the stop", atStation: "I'm at the station", onBus: id => `I'm on ${id}`, onTrain: "I'm on the train", onMetro: "I'm on the metro", gotDown: 'I got down', imHere: "I'm there",
  alsoGoes: 'These go there too. Tap the one you get on.', map: 'Walking map', find: 'Find the way from here', fromHere: 'Start from where I am', notCome: "It didn't come", back: 'Back one step',
  stops: n => `All ${n} stops`, tapStop: 'Wrong count? Tap the stop you are at.', youAre: 'You are here', yours: 'Get down',
  gpsOn: 'Following you by GPS', gpsWait: 'Finding where you are…', gpsLost: 'No GPS here. Counting by the timetable, so check the stop name.', gpsOff: 'Location is off. Tap the buttons as you go.',
  keepOpen: 'Keep this screen open. Alerts pause if the phone is locked.',
  end: 'End trip', endAsk: 'End this trip?', endYes: 'End trip', endNo: 'Keep going', resume: p => `Continue your trip to ${p}?`, resumeYes: 'Continue', finish: 'Done',
  passed: 'You may have passed your stop', passedSub: 'Get down at the next stop.', lost: 'This may be the wrong way', lostSub: 'Ask the conductor if this goes to your stop.',
  far: d => `You are ${d} from this stop`, none: 'No more of these soon', noWay: "I couldn't find a way from here. Ask someone nearby, or start a new question.",
  privacy: 'Your location stays on this phone.',
  practice: x => `Practice trip. It moves by itself, ${x} times faster.`, practiceEnd: 'Use the real app',
  notNow: t => `Showing ${t} times, not the time now.`, useNow: 'Use time now', notNowStart: 'A trip can only start with the time now. Tap “Use time now” first.'
};
const ta = {
  start: 'பயணம் தொடங்கு', guideTo: p => `→ ${p}`, reach: t => `சுமார் ${t} சேரும்`, stepOf: (a, b) => `படி ${a} / ${b}`,
  walk: 'நடக்கவும்', wait: 'இங்கே காத்திருங்கள்', ride: 'பயணத்தில்', done: 'வந்து சேர்ந்தீர்கள்',
  walkTo: p => `${p} வரை நடங்கள்`, away: 'தூரம்', takeAt: (v, t) => `பிறகு ${v}, ${t} (அட்டவணை)`,
  waitFor: 'ஏறுங்கள்', towards: p => `${p} நோக்கி`, dueAt: t => `அட்டவணை நேரம் ${t}`, dueNow: 'வருகிறது', inMin: 'நிமி', platform: p => `நடைமேடை ${p}`, checkSide: 'பலகையில் இந்தப் பெயர் இருக்கிறதா பாருங்கள். இல்லையென்றால் எதிர்ப்பக்கம் பாருங்கள்.',
  checkBoard: 'ஏறும் முன் நடைமேடைப் பலகையைப் பாருங்கள்.',
  getDownAt: 'இறங்குமிடம்', stopsLeft: () => 'நிறுத்தம்', nextStop: p => `அடுத்து: ${p}`, yourStop: 'அடுத்தது உங்கள் நிறுத்தம்', here: 'உங்கள் நிறுத்தம் வந்துவிட்டது', whenStops: 'வண்டி நின்றதும் இறங்குங்கள்',
  atStop: 'நிறுத்தத்தில் இருக்கிறேன்', atStation: 'நிலையத்தில் இருக்கிறேன்', onBus: id => `${id} இல் ஏறிவிட்டேன்`, onTrain: 'ரயிலில் ஏறிவிட்டேன்', onMetro: 'மெட்ரோவில் ஏறிவிட்டேன்', gotDown: 'இறங்கிவிட்டேன்', imHere: 'வந்துவிட்டேன்',
  alsoGoes: 'இவையும் அங்கே போகும். ஏறியதைத் தட்டுங்கள்.', map: 'நடை வழி', find: 'இங்கிருந்து வழி காட்டு', fromHere: 'இங்கிருந்து தொடங்கு', notCome: 'வரவில்லை', back: 'முந்தைய படி',
  stops: n => `எல்லா ${n} நிறுத்தங்கள்`, tapStop: 'தவறா? இப்போது இருக்கும் நிறுத்தத்தைத் தட்டுங்கள்.', youAre: 'இங்கே இருக்கிறீர்கள்', yours: 'இறங்கவும்',
  gpsOn: 'GPS மூலம் பின்தொடர்கிறது', gpsWait: 'உங்கள் இடத்தைத் தேடுகிறது…', gpsLost: 'GPS இல்லை. அட்டவணைப்படி எண்ணுகிறது, நிறுத்தத்தின் பெயரைப் பாருங்கள்.', gpsOff: 'இருப்பிடம் அணைந்துள்ளது. பொத்தான்களைத் தட்டுங்கள்.',
  keepOpen: 'இந்தத் திரையைத் திறந்தே வையுங்கள். கைபேசி பூட்டினால் அறிவிப்பு வராது.',
  end: 'முடி', endAsk: 'பயணத்தை முடிக்கவா?', endYes: 'பயணத்தை முடி', endNo: 'தொடரவும்', resume: p => `${p} பயணத்தைத் தொடரவா?`, resumeYes: 'தொடரவும்', finish: 'சரி',
  passed: 'உங்கள் நிறுத்தம் கடந்திருக்கலாம்', passedSub: 'அடுத்த நிறுத்தத்தில் இறங்குங்கள்.', lost: 'இது வேறு வழியாக இருக்கலாம்', lostSub: 'நடத்துநரிடம் கேளுங்கள்.',
  far: d => `இந்த நிறுத்தம் ${d} தொலைவில்`, none: 'விரைவில் வேறு வண்டி இல்லை', noWay: 'இங்கிருந்து வழி கிடைக்கவில்லை. அருகில் இருப்பவரிடம் கேளுங்கள்.',
  privacy: 'உங்கள் இருப்பிடம் இந்தக் கைபேசியிலேயே இருக்கும்.',
  practice: x => `பயிற்சிப் பயணம். தானாக நகரும், ${x} மடங்கு வேகம்.`, practiceEnd: 'உண்மையான ஆப்',
  notNow: t => `இது ${t} நேரம், இப்போதைய நேரம் அல்ல.`, useNow: 'இப்போதைய நேரம்', notNowStart: 'முதலில் “இப்போதைய நேரம்” தட்டுங்கள்.'
};
export const navStrings = lang => (lang === 'ta' ? ta : en);

const LINE_TA = { Blue: 'நீல', Green: 'பச்சை', Yellow: 'மஞ்சள்' };
export function vehicleName(net, l, lang, pn = x => x) {
  const p = l.j == null ? net.patterns[l.pi] : rideOn(net.patterns[l.pi], l.i, l.j);
  if (lang !== 'ta') return vehicle(net, p);
  const end = pn(headsign(net, p).replace(/ station$/, ''));
  return p.mode === 'bus' ? `${p.label} பேருந்து` : p.mode === 'train' ? `${end} ரயில்` : `${LINE_TA[p.label] ? `${LINE_TA[p.label]} வழித்தட` : end} மெட்ரோ`;
}
const lower = v => v.replace(/^The /, 'the ').replace(/^Bus /, 'bus ');

// What to say for an event (from update/act) or a question asked during the trip.
export function navSpeech(net, j, ev, { lang = 'en', now, pn = x => x } = {}) {
  const T = lang === 'ta', t = tripClock(j, now), s = step(j), l = legNow(j);
  const name = g => pn(stopLabel(net, g));
  const v = l && vehicleName(net, l, lang, pn);
  const end = l && name(l.to);
  const nextLeg = () => j.legs[j.steps.slice(j.at).find(x => x.leg != null)?.leg];

  const walking = () => {
    const w = walkInfo(net, j, t), to = s.place ? pn(j.to.name) : name(s.g), n = s.place ? null : nextLeg();
    const far = w.m != null && w.m > 90;
    if (T) return `${to} வரை நடங்கள்.${far ? ` சுமார் ${taDist(w.m)}.` : ''}${n ? ` ${vehicleName(net, n, 'ta', pn)}, ${clock(n.dep)}, அட்டவணைப்படி.` : ''}`;
    return `Walk to ${to}${far ? `, about ${sayDist(w.m)} away` : ''}.${n ? ` ${vehicleName(net, n, 'en')} leaves at ${clock(n.dep)}, by the timetable.` : ''}`;
  };
  const waiting = () => {
    const p = net.patterns[l.pi], plat = p.p?.[l.i], to = pn(headsign(net, p));
    const alt = l.mode === 'bus' ? ridesHere(net, j, t).filter(o => o.p.label !== l.label)[0] : null;
    if (T) return `${name(l.from)} இல் காத்திருங்கள்.${plat ? ` நடைமேடை ${plat}.` : ''} ${v}${l.mode === 'train' ? '' : `, ${to} நோக்கி`}. நேரம் ${clock(l.dep)}, அட்டவணைப்படி.${alt ? ` ${alt.p.label} பேருந்தும் போகும்.` : ''}`;
    return `Wait at ${name(l.from)}${plat ? `, platform ${plat}` : ''}. Take ${lower(v)}${l.mode === 'train' ? '' : `, going towards ${to}`}. It is due at ${clock(l.dep)}, by the timetable.${alt ? ` Bus ${alt.p.label} goes there too.` : ''}`;
  };
  const riding = () => {
    const g = progress(net, j, t), m = Math.max(1, Math.round(g.mins));
    if (T) return `${end} இல் இறங்குங்கள். ${g.live ? '' : 'அட்டவணைப்படி '}இன்னும் ${g.left} நிறுத்தம், சுமார் ${m} நிமிடம்.`;
    return `Get down at ${end}. ${g.live ? '' : 'By the timetable, '}${g.left} stop${s1(g.left)} to go, about ${m} minute${s1(m)}.`;
  };
  const now_ = () => (s.type === 'walk' ? walking() : s.type === 'wait' ? waiting() : s.type === 'ride' ? riding()
    : T ? `${pn(j.to.name)} வந்துவிட்டது.` : `You have reached ${j.to.name}.`);

  switch (ev.type) {
    case 'start': return T ? `சரி, போகலாம். ${now_()}` : `Okay, let's go. ${now_()}`;
    case 'step': case 'status': case 'atStop': return now_();
    case 'getOffAt': {
      const n = l || nextLeg();
      return s.type === 'ride' || !n ? now_() : T ? `${name(n.to)} இல் இறங்குங்கள்.` : `Get down at ${name(n.to)}. I'll tell you before it comes.`;
    }
    case 'boarded': {
      const g = progress(net, j, t);
      const p1 = ev.auto ? (T ? 'நீங்கள் ஏறிவிட்டீர்கள் போல.' : `It looks like you're on ${lower(v)}.`) : (T ? 'சரி.' : 'Good.');
      if (g.left <= 1) return T ? `${p1} அடுத்த நிறுத்தம் ${end}. அங்கே இறங்குங்கள்.` : `${p1} Get down at the next stop, ${end}.`;
      return T ? `${p1} ${g.left} நிறுத்தம் கழித்து ${end} இல் இறங்க வேண்டும். முன்பே சொல்கிறேன்.` : `${p1} ${g.left} stops to ${end}. I'll tell you before you get down.`;
    }
    case 'ready':
      return T ? `${ev.live ? '' : 'அட்டவணைப்படி, '}இன்னும் இரண்டு நிறுத்தம். ${end}. தயாராகுங்கள்.` : `${ev.live ? 'T' : 'By the timetable, t'}wo more stops to ${end}. Get ready.`;
    case 'next':
      return ev.live ? (T ? `அடுத்த நிறுத்தம் உங்களுடையது: ${end}. தயாராகுங்கள்.` : `The next stop is yours: ${end}. Get ready to get down.`)
        : (T ? `அட்டவணைப்படி அடுத்த நிறுத்தம் ${end}. பெயரைப் பாருங்கள்.` : `By the timetable, the next stop should be ${end}. Check the stop name.`);
    case 'due':
      return T ? `அட்டவணைப்படி ${end} வந்திருக்க வேண்டும். இறங்கும் முன் பெயரைப் பாருங்கள்.` : `By the timetable, you should be near ${end} now. Check the stop name before you get down.`;
    case 'getOff': return T ? `${end} வந்துவிட்டது. வண்டி நின்றதும் இறங்குங்கள்.` : `Your stop is here: ${end}. Get down when it stops.`;
    case 'arrived': return T ? `${pn(j.to.name)} வந்துவிட்டது. பாதுகாப்பாகச் செல்லுங்கள்!` : `You have reached ${j.to.name}. Take care!`;
    case 'passed': return T ? `${name(ev.g)} கடந்திருக்கலாம். அடுத்த நிறுத்தத்தில் இறங்குங்கள்.` : `You may have passed ${name(ev.g)}. Get down at the next stop, then tap "Find the way from here".`;
    case 'offRoute': return T ? `இது ${end} செல்லும் வழி போலத் தெரியவில்லை. நடத்துநரிடம் கேளுங்கள்.` : `This doesn't look like the way to ${end}. Please ask the conductor.`;
    case 'far': return T ? `${name(s.g)} சுமார் ${taDist(ev.m)} தொலைவில் உள்ளது. "இங்கிருந்து தொடங்கு" தட்டுங்கள்.` : `You're about ${sayDist(ev.m)} from ${name(s.g)}. Tap "Start from where I am" for a new plan.`;
    case 'late': {
      const o = vehicleName(net, ev.old, lang, pn);
      if (ev.none) return T ? `${o} போயிருக்கலாம். விரைவில் வேறு இல்லை. "இங்கிருந்து வழி காட்டு" தட்டுங்கள்.` : `${o} may have gone, and there are no more soon. Tap "Find the way from here".`;
      return T ? `${o} தாமதம் அல்லது போயிருக்கலாம். அடுத்தது ${v}, ${clock(l.dep)}.` : `${o} is late, or has gone. The next one is ${lower(v)}, at ${clock(l.dep)}.`;
    }
    case 'notYet': { const g = progress(net, j, t); return T ? `${end} இன்னும் ${g.left} நிறுத்தம். வேறு இடத்தில் இறங்கினால் "இங்கிருந்து வழி காட்டு" தட்டுங்கள்.` : `${end} is still ${g.left} stops away. If you got down early, tap "Find the way from here".`; }
    case 'replanned': return T ? `புதிய வழி. ${now_()}` : `Here's a new way. ${now_()}`;
    case 'noWay': return navStrings(lang).noWay;
    case 'confirmEnd': return navStrings(lang).endAsk;
    default: return T ? 'நீங்கள் கேட்கலாம்: எங்கே இறங்கணும்? எத்தனை ஸ்டாப்?' : 'You can ask: where do I get down, or how many stops. Say "end trip" to stop.';
  }
}
