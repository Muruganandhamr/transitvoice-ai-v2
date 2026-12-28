import React from 'react';
// Screen text in English and Tamil. The screen, the spoken reply and the mic all follow one choice
// (prefs.voice): pick தமிழ் and everything is Tamil. Place names: areas and landmarks have Tamil names
// (data/places.json); individual stops keep their English names, as on MTC and CMRL signboards.

const plural = (n, one, many) => (n === 1 ? one : many);

const en = {
  setWhere: 'Set where you are',
  from: name => <>From <b>{name}</b></>,
  fromLabel: name => `Starting from: ${name || 'not set'}. Change`,
  settings: 'Settings', audio: 'Audio', audioOn: 'Audio on', audioOff: 'Audio off', audioOffTrip: 'Audio is off. Watch this screen for when to get down.',
  fewBuses: 'Few buses run now.', try830: 'Try 8:30 am',
  homeTitle: 'Where do you want to go?',
  homeLede: "Tap the mic and ask, just like you'd ask the conductor.",
  orTapQuestion: 'Or tap a question',
  examples: ['Next bus to T. Nagar', 'How do I go to Velachery?', 'Koyambedu bus eppo varum?'],
  recent: 'Recent trips', recentCount: n => `Recent trips (${n})`, to: 'to',
  youSaid: 'You said', edit: 'Edit', tapToEdit: 'Tap to edit',
  lookingFor: s => `Looking for ${s}.`,
  fromMissing: 'From?', anyDirection: 'any direction', whereYouAre: 'where you are',
  remindMe: 'Remind me', nextStop: (at, next) => <>Done at {at}? <b>Next: {next}</b></>, then: 'then', toWord: 'to',
  otherWays: n => `${n} other ${plural(n, 'way', 'ways')}`,
  atTime: t => `at ${t}`, inAbout: m => `in about ${m} min`, towards: s => `towards ${s}`, fromStop: s => `from ${s}`,
  orTapWhereNow: 'Or tap where you are now', orTapWhereGo: 'Or tap where you want to go',
  listening: 'Listening… speak now', speaking: 'Speaking…',
  type: 'Type', startOver: 'Start over',
  micStop: 'Stop listening', micInterrupt: 'Stop speaking and ask again', micBlocked: 'Microphone blocked. Type your question instead', micAsk: 'Tap and ask your question',
  hintStop: 'Tap to stop', hintInterrupt: 'Tap to interrupt', hintBlocked: 'Mic blocked · tap to type', hintSpeak: 'Tap to speak',
  errBlocked: 'The microphone is blocked. Allow it from the lock icon in the address bar, or type your question.',
  errNetwork: 'Voice needs an internet connection. Type your question or tap a stop.',
  errMic: 'The microphone did not start. Type your question or tap a stop.',
  errFar: 'You seem to be outside Chennai, or far from a stop. Search for your area instead.',
  errLocation: 'Location is off. Search for your area or stop instead.',
  remindFired: (id, away) => <><b>{id} {away ? `is about ${away} stops away` : 'leaves in about 2 min'}.</b> Get ready.</>,
  remindSet: (id, away, m, notify) => <>By the timetable, <b>{id}</b> {away ? `is about ${away} stops away` : 'is about to leave'} in {m} min. I'll alert you then. <span className="dim">Keep this page open{notify ? '' : ' (no phone notification)'}.</span></>,
  remindSay: (bus, id, away) => `${bus ? 'Bus ' : ''}${id} ${away ? `is about ${away} stops away` : 'leaves in about 2 minutes'}. Get ready.`,
  done: 'Done', cancel: 'Cancel',
  loading: 'Loading Chennai bus, train and metro times…', loadFail: 'Could not load bus times',
  loadLede: 'About 400 KB, once. After that, answers come from this phone.', loadFailLede: 'Check your internet connection and reload the page.', tryAgain: 'Try again',
  choice: c => c,
  // Board
  mode: { bus: 'Bus', train: 'Train', metro: 'Metro', walk: 'Walk' },
  fromWord: 'From', toLabel: 'To', yourTrip: 'Your trip journey', yourRide: m => `Your ${{ bus: 'bus', train: 'train', metro: 'metro train' }[m]} journey`, stayOn: 'Direct train. Stay on at Alandur, no change.', nearPlace: p => `near ${p}`, walkFirst: m => `${m} min walk`,
  routeOf: m => ({ bus: 'Bus route', train: 'Train route', metro: 'Metro route' }[m]),
  lineName: id => `${id} Line`, takeB: x => <>Take {x}</>, changeB: x => <>Change to {x}</>,
  due: 'Due now', min: 'min', trainTo: x => `Train to ${x}`, sched: 'Timetable, not live. Traffic can change it.', schedAt: (d, a) => { // "8:35 · arrives 8:47 am": one am is enough, and it never wraps alone
    const nb = x => x.replace(' ', '\u00a0');
    return a ? `Scheduled ${d.slice(-2) === a.slice(-2) ? d.slice(0, -3) : nb(d)} · arrives ${nb(a)}` : `Scheduled ${nb(d)}`;
  },
  gone: 'Likely left', showNext: 'Show the next one', stale: n => `This timetable is ${n} months old, so check at the stop.`,
  crashed: 'Something went wrong', updated: d => `Timetable updated ${d}. Live tracking: not available.`, answer: 'Answer', hearAgain: 'Hear the answer again',
  toPlace: p => `to ${p}`,
  youCanAsk: 'You can ask',
  helpList: ['“When is the next bus to T. Nagar?”', '“How do I go to Velachery?”', '“Which platform for the train to Tambaram?”', '“Next metro to Airport”', '“When is the last bus to Avadi?”', '“How much is the bus to Guindy?”', '“Which stops does 47A go to?”', '“Koyambedu bus eppo varum?”'],
  helpHint: 'Say an area, a stop or a landmark anywhere in Chennai.',
  nothingTo: p => `Nothing goes to ${p} soon`, nothingTry: p => `Try a nearby area, or ask “how do I go to ${p}”.`,
  notRunning: 'Not running now', firstMode: (m, tomorrow) => `First ${m.toLowerCase()} ${tomorrow ? 'tomorrow' : 'this morning'}`,
  fromAt: s => `From ${s}`, noneBeforeMorning: 'No ride found before morning',
  lastToday: m => `Last ${m.toLowerCase()} today`, alreadyLeft: 'Already left', leavesIn: m => `Leaves in ${m} min`,
  changes: n => (n ? `${n} ${plural(n, 'change', 'changes')}` : 'Direct'), minTrip: 'min trip',
  leavesAt: t => `Leaves at ${t}`, leavesAbout: m => `Leaves in about ${m} min`,
  what: (mode, id) => (mode === 'bus' ? `bus ${id}` : mode === 'metro' ? `${id} Line metro` : `the ${id} train`),
  take: w => `Take ${w}`, changeTo: w => `Change to ${w}`, platform: p => `Platform ${p}`,
  walkTo: (m, s) => `Walk ${m} min to ${s}`, getOn: s => <>Get on at {s}</>, getOnB: s => <>Get on at <b>{s}</b></>, getOff: s => `Get off at ${s}`,
  walkMin: m => ` (${m} min walk)`,
  noDirect: m => `No direct ${m} · fastest other way`,
  fasterThan: (m, asked, n) => `${m} is faster · ${asked.toLowerCase()} takes ${n} min longer`,
  arrivesLater: n => `gets there ${n} min later`, platformMissing: 'Platform not listed, check the board',
  atStation: s => `At ${s}`, goingTowards: s => `Going towards ${s}`,
  nextAt: t => `Next one at ${t}`, nextIn: m => `Next one in ${m} min`, aboutFare: f => `About ₹${f}`,
  fareWord: 'one way', fareFrom: s => <>From <b>{s}</b></>, nearestMetro: k => `Your nearest metro station, about ${k} km away`, fareNote: 'From the CMRL fare table. It may have changed.',
  note: n => n,
  tag: { fastest: 'Fastest', cheapest: 'Cheapest' }, totalMin: m => `${m} min in all`, arrives: a => `arrives ${a}`,
  allStops: (n, mode) => `All ${n} ${mode === 'bus' ? 'stops' : 'stations'}`, stopCount: (n, mode) => `${n} ${mode === 'bus' ? 'stops' : 'stations'}`,
  trainNo: n => `Train ${n}`, stopOn: 'Get on', stopOff: 'Get off', firstLast: (a, b) => `First ${a} · last ${b}`,
  noStation: (m, to) => `${to} has no ${m.toLowerCase()} station`,
  fareFoot: bus => (bus ? 'Bus fares are estimates from the distance: ordinary to deluxe. Women ride free, except on AC buses.' : 'Fares may have changed. Check at the counter.'),
  // Sheets
  iSpeak: 'Language', textSize: 'Text size', large: 'Large', xl: 'Extra large', speed: 'Speaking speed', normal: 'Normal', slow: 'Slow',
  showHow: 'Show how it understood me', off: 'Off', on: 'On',
  credit: (url, lic, built) => <>Covers MTC buses, Chennai Metro and suburban trains across Chennai. Scheduled times, not live. Bus and train timetables: <a href={url} target="_blank" rel="noreferrer">ChennaiGTFS</a> by Ungal Soththu ({lic}). Metro: CMRL first and last train timings, from 24 Nov 2026. Built {built}.</>,
  close: 'Close', whereNow: 'Where are you now?', finding: 'Finding your nearest stop…', useLocation: 'Use my location',
  searchPh: 'Search an area, stop or landmark', noPlace: 'No place found. Try another spelling or a nearby area.',
  kind: { bus: 'Bus stop', train: 'Station', metro: 'Metro', area: 'Area', landmark: 'Landmark' },
  typeTitle: 'Type your question', typePh: 'Next bus to T. Nagar', yourQuestion: 'Your question', ask: 'Ask'
};

const MODE_TA = { bus: 'பேருந்து', train: 'ரயில்', metro: 'மெட்ரோ', walk: 'நடை' };
const LINE_TA = { Blue: 'நீல', Green: 'பச்சை', Yellow: 'மஞ்சள்' };
const NOTE_TA = { Cheapest: 'குறைந்த கட்டணம்', 'Usually cheapest': 'பொதுவாக குறைந்த கட்டணம்', 'No direct bus': 'நேரடி பேருந்து இல்லை', 'No metro station there': 'அங்கு மெட்ரோ நிலையம் இல்லை', 'No train station there': 'அங்கு ரயில் நிலையம் இல்லை',
  'No direct train': 'நேரடி ரயில் இல்லை', 'No direct metro': 'நேரடி மெட்ரோ இல்லை',
  'Faster than the train': 'ரயிலை விட வேகம்', 'Faster than the metro': 'மெட்ரோவை விட வேகம்' };

const ta = {
  setWhere: 'நீங்கள் எங்கே இருக்கிறீர்கள்?',
  from: name => <b>{name}</b>,
  fromLabel: name => `புறப்படும் இடம்: ${name || 'இல்லை'}. மாற்று`,
  settings: 'அமைப்புகள்', audio: 'ஒலி', audioOn: 'ஒலி உண்டு', audioOff: 'ஒலி இல்லை', audioOffTrip: 'ஒலி அணைந்துள்ளது. இறங்குமிடத்தைத் திரையில் பாருங்கள்.',
  fewBuses: 'இப்போது குறைவான பேருந்துகள்.', try830: 'காலை 8:30 முயற்சி',
  // Tamil runs longer than English, so the Tamil screen says less: short words, icons over labels.
  compact: true,
  homeTitle: 'எங்கே போகணும்?',
  homeLede: 'மைக்கைத் தட்டி கேளுங்கள்.',
  orTapQuestion: 'அல்லது தட்டுங்கள்',
  examples: ['கிண்டி பஸ் எப்போ?', 'தாம்பரம் எப்படி போகணும்?', 'கோயம்பேடு பஸ் எப்போ?'],
  recent: 'சமீபத்திய பயணங்கள்', recentCount: n => `சமீபத்திய பயணங்கள் (${n})`, to: '→',
  youSaid: 'நீங்கள் சொன்னது', edit: 'திருத்து', tapToEdit: 'திருத்த தட்டவும்',
  lookingFor: s => `${s} தேடுகிறது.`,
  fromMissing: 'எங்கிருந்து?', anyDirection: 'எந்த திசையும்', whereYouAre: 'நீங்கள் இருக்கும் இடம்',
  remindMe: 'நினைவூட்டு', nextStop: (at, next) => <>அடுத்து: <b>{next}</b></>, then: 'பிறகு', toWord: 'இலிருந்து',
  otherWays: n => `வேறு ${n} வழி${n > 1 ? 'கள்' : ''}`,
  atTime: t => `${t} மணிக்கு`, inAbout: m => `சுமார் ${m} நிமிடத்தில்`, towards: s => `${s} நோக்கி`, fromStop: s => `${s} இலிருந்து`,
  orTapWhereNow: 'அல்லது இடத்தைத் தட்டுங்கள்', orTapWhereGo: 'அல்லது இடத்தைத் தட்டுங்கள்',
  listening: 'பேசுங்கள்…', speaking: 'பேசுகிறேன்…',
  type: 'தட்டச்சு', startOver: 'புதிதாக',
  micStop: 'கேட்பதை நிறுத்து', micInterrupt: 'நிறுத்திவிட்டு மீண்டும் கேளுங்கள்', micBlocked: 'மைக் தடுக்கப்பட்டுள்ளது. கேள்வியைத் தட்டச்சு செய்யுங்கள்', micAsk: 'தட்டி உங்கள் கேள்வியைக் கேளுங்கள்',
  hintStop: 'நிறுத்த தட்டவும்', hintInterrupt: 'நிறுத்த தட்டவும்', hintBlocked: 'மைக் இல்லை · தட்டச்சு செய்யுங்கள்', hintSpeak: 'பேச தட்டவும்',
  errBlocked: 'மைக் தடுக்கப்பட்டுள்ளது. முகவரிப் பட்டியில் உள்ள பூட்டு ஐகானில் அனுமதியுங்கள், அல்லது கேள்வியைத் தட்டச்சு செய்யுங்கள்.',
  errNetwork: 'குரலுக்கு இணைய இணைப்பு தேவை. கேள்வியைத் தட்டச்சு செய்யுங்கள் அல்லது ஒரு நிறுத்தத்தைத் தட்டுங்கள்.',
  errMic: 'மைக் தொடங்கவில்லை. கேள்வியைத் தட்டச்சு செய்யுங்கள் அல்லது ஒரு நிறுத்தத்தைத் தட்டுங்கள்.',
  errFar: 'நீங்கள் சென்னைக்கு வெளியே அல்லது நிறுத்தத்திலிருந்து தொலைவில் இருப்பது போல் தெரிகிறது. உங்கள் பகுதியைத் தேடுங்கள்.',
  errLocation: 'இருப்பிடம் அணைக்கப்பட்டுள்ளது. உங்கள் பகுதி அல்லது நிறுத்தத்தைத் தேடுங்கள்.',
  remindFired: (id, away) => <><b>{id} {away ? `${away} நிறுத்தம் தொலைவில்` : '2 நிமிடத்தில்'}.</b> தயாராகுங்கள்.</>,
  remindSet: (id, away, m) => <><b>{id}</b>: {m} நிமிடத்தில் நினைவூட்டுவேன். <span className="dim">பக்கத்தைத் திறந்தே வையுங்கள்.</span></>,
  remindSay: (bus, id, away) => `${bus ? 'பேருந்து ' : ''}${id} ${away ? `சுமார் ${away} நிறுத்தங்கள் தொலைவில் உள்ளது` : 'சுமார் 2 நிமிடத்தில் கிளம்பும்'}. தயாராகுங்கள்.`,
  done: 'சரி', cancel: 'ரத்து',
  loading: 'சென்னை பேருந்து, ரயில், மெட்ரோ நேரங்கள் ஏற்றப்படுகின்றன…', loadFail: 'நேரங்களை ஏற்ற முடியவில்லை',
  loadLede: 'ஒரு முறை மட்டும் சுமார் 400 KB.', loadFailLede: 'இணைய இணைப்பைச் சரிபார்த்து பக்கத்தை மீண்டும் ஏற்றுங்கள்.', tryAgain: 'மீண்டும் முயற்சி',
  choice: c => ({ Yes: 'ஆம்', No: 'இல்லை' }[c] || c),
  mode: MODE_TA,
  fromWord: 'புறப்பாடு', toLabel: 'சேருமிடம்', yourTrip: 'உங்கள் பயணம்', yourRide: m => `உங்கள் ${m === 'metro' ? 'மெட்ரோ ரயில்' : MODE_TA[m]} பயணம்`, stayOn: 'நேரடி ரயில். ஆலந்தூரில் மாற வேண்டாம்.', nearPlace: p => `${p} அருகில்`, walkFirst: m => `${m} நிமி நடை`,
  routeOf: m => ({ bus: 'பேருந்து வழி', train: 'ரயில் வழி', metro: 'மெட்ரோ வழி' }[m]),
  lineName: id => `${LINE_TA[id] || id} வழித்தடம்`, takeB: x => x, changeB: x => <>{x} க்கு மாறவும்</>,
  due: 'வருகிறது', min: 'நிமி', trainTo: x => `${x} ரயில்`, sched: 'அட்டவணை நேரம், நேரடி அல்ல', schedAt: (d, a) => (a ? `${d} → ${a}` : d),
  gone: 'போயிருக்கலாம்', showNext: 'அடுத்ததைக் காட்டு', stale: n => `அட்டவணை ${n} மாதம் பழையது. நிறுத்தத்தில் பாருங்கள்.`,
  crashed: 'பிழை ஏற்பட்டது', updated: d => `அட்டவணை: ${d}. நேரடி கண்காணிப்பு இல்லை.`, answer: 'பதில்', hearAgain: 'பதிலை மீண்டும் கேளுங்கள்',
  toPlace: p => `→ ${p}`,
  youCanAsk: 'நீங்கள் கேட்கலாம்',
  helpList: ['“தி. நகருக்கு அடுத்த பஸ் எப்போ வரும்?”', '“வேளச்சேரிக்கு எப்படி போகணும்?”', '“தாம்பரம் ட்ரெயின் எந்த பிளாட்பார்ம்?”', '“விமான நிலையத்துக்கு அடுத்த மெட்ரோ”', '“ஆவடிக்கு கடைசி பஸ் எப்போ?”', '“கோயம்பேடு பஸ் எப்போ வரும்?”'],
  helpHint: 'ஒரு பகுதி அல்லது நிறுத்தத்தைச் சொல்லுங்கள்.',
  nothingTo: p => `${p} செல்ல விரைவில் எதுவும் இல்லை`, nothingTry: p => `அருகிலுள்ள பகுதியை முயற்சிக்கவும், அல்லது “${p} எப்படி போகணும்” என்று கேளுங்கள்.`,
  notRunning: 'இப்போது இயங்கவில்லை', firstMode: (m, tomorrow) => `${tomorrow ? 'நாளை' : 'இன்று காலை'} முதல் ${m}`,
  fromAt: s => `${s} இலிருந்து`, noneBeforeMorning: 'காலைக்கு முன் எதுவும் இல்லை',
  lastToday: m => `கடைசி ${m}`, alreadyLeft: 'கிளம்பிவிட்டது', leavesIn: m => `${m} நிமிடத்தில் கிளம்பும்`,
  changes: n => (n ? `${n} மாற்றம்` : 'நேரடி'), minTrip: 'நிமி',
  leavesAt: t => `${t} மணிக்கு கிளம்பும்`, leavesAbout: m => `${m} நிமிடத்தில் கிளம்பும்`,
  what: (mode, id) => (mode === 'bus' ? id : mode === 'metro' ? `${LINE_TA[id] || id} மெட்ரோ` : `${id} ரயில்`),
  take: w => w, changeTo: w => `${w} க்கு மாறவும்`, platform: p => `நடைமேடை ${p}`,
  walkTo: (m, s) => `${m} நிமி நடை → ${s}`, getOn: s => <>ஏறு: {s}</>, getOnB: s => <>ஏறு: <b>{s}</b></>, getOff: s => `இறங்கு: ${s}`,
  walkMin: m => ` · ${m} நிமி நடை`,
  noDirect: m => `நேரடி ${m} இல்லை · வேகமான வேறு வழி`,
  fasterThan: (m, asked, n) => `${m} வேகம் · ${asked} ${n} நிமி கூடுதல்`,
  arrivesLater: n => `${n} நிமி தாமதமாகச் சேரும்`, platformMissing: 'நடைமேடை தெரியவில்லை, பலகையைப் பாருங்கள்',
  atStation: s => s, goingTowards: s => `→ ${s}`,
  nextAt: t => `அடுத்தது ${t}`, nextIn: m => `அடுத்தது ${m} நிமி`, aboutFare: f => `₹${f}`,
  fareWord: 'சுமார்', fareFrom: s => <>இங்கிருந்து: <b>{s}</b></>, nearestMetro: k => `அருகிலுள்ள மெட்ரோ நிலையம், சுமார் ${k} கிமீ`, fareNote: 'CMRL கட்டணப் பட்டியல். மாறியிருக்கலாம்.',
  note: n => n.split(' · ').map(x => NOTE_TA[x] || x.replace(/^Estimated (\w+ )?times$/, 'மதிப்பீட்டு நேரங்கள்')).join(' · '),
  tag: { fastest: 'வேகமானது', cheapest: 'குறைந்த கட்டணம்' }, totalMin: m => `மொத்தம் ${m} நிமி`, arrives: a => `சேரும் ${a}`,
  allStops: (n, mode) => `எல்லா ${n} ${mode === 'bus' ? 'நிறுத்தங்கள்' : 'நிலையங்கள்'}`, stopCount: (n, mode) => `${n} ${mode === 'bus' ? 'நிறுத்தங்கள்' : 'நிலையங்கள்'}`,
  trainNo: n => `ரயில் ${n}`, stopOn: 'ஏறு', stopOff: 'இறங்கு', firstLast: (a, b) => `முதல் ${a} · கடைசி ${b}`,
  noStation: (m, to) => `${to}: ${m} நிலையம் இல்லை`,
  fareFoot: bus => (bus ? 'பேருந்து கட்டணம் மதிப்பீடு (சாதாரண – டீலக்ஸ்). ஏசி தவிர பெண்களுக்கு இலவசம்.' : 'கட்டணம் மாறியிருக்கலாம்.'),
  iSpeak: 'மொழி', textSize: 'எழுத்து', large: 'பெரிது', xl: 'மிகப்பெரிது', speed: 'வேகம்', normal: 'சாதாரணம்', slow: 'மெதுவாக',
  showHow: 'விளக்கம் காட்டு', off: 'வேண்டாம்', on: 'ஆம்',
  credit: (url, lic) => <>அட்டவணை நேரங்கள், நேரடி அல்ல. <a href={url} target="_blank" rel="noreferrer">ChennaiGTFS</a> ({lic}), CMRL.</>,
  close: 'மூடு', whereNow: 'இப்போது எங்கே?', finding: 'தேடுகிறது…', useLocation: 'என் இருப்பிடம்',
  searchPh: 'இடத்தைத் தேடுங்கள்', noPlace: 'இடம் கிடைக்கவில்லை.',
  kind: { bus: 'பேருந்து நிறுத்தம்', train: 'ரயில் நிலையம்', metro: 'மெட்ரோ', area: 'பகுதி', landmark: 'அடையாளம்' },
  typeTitle: 'கேள்வியைத் தட்டச்சு செய்யுங்கள்', typePh: 'கிண்டி பஸ் எப்போ?', yourQuestion: 'உங்கள் கேள்வி', ask: 'கேள்'
};

export const STRINGS = { en, ta };
export const strings = lang => (lang === 'ta' ? ta : en);

// Area and landmark names in Tamil, by English name ("T. Nagar" -> "தி. நகர்"); stops stay as they are.
export function placeNamer(net, lang) {
  if (lang !== 'ta') return n => n;
  const byName = new Map();
  for (const p of net.places || []) if (p.ta) for (const n of [p.name, ...(p.aliases || [])]) byName.set(n.toLowerCase(), p.ta);
  // "Tambaram station" -> "தாம்பரம் ரயில் நிலையம்", "T. Nagar Bus Stand" -> "தி. நகர் பேருந்து நிலையம்".
  const SUFFIX = [[/ station$/i, ' ரயில் நிலையம்'], [/ bus (stand|terminus)$/i, ' பேருந்து நிலையம்'], [/ metro( station)?$/i, ' மெட்ரோ']];
  return n => {
    if (!n) return n;
    const hit = byName.get(String(n).toLowerCase());
    if (hit) return hit;
    for (const [re, ta] of SUFFIX) {
      const base = byName.get(String(n).replace(re, '').toLowerCase());
      if (re.test(n) && base) return base + ta;
    }
    return n;
  };
}
