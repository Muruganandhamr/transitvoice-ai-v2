import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { respond, onSilence, changeOrigin, initialState, CONFIDENCE_MIN, chooseWay, bestHearing } from './lib/dialog.js';
import { place } from './components/Vehicle.jsx';
import { OtherWays, AllStops } from './components/Compare.jsx';
import { loadNetwork, minutesOf, weekdayOf, nearestStop, refName, clock } from './lib/network.js';
import { POPULAR, R } from './lib/reply.js';
import { TAMIL_LEXICON, norm, buildPlaceIndex, parseUtterance, isYes, isNo } from './lib/parser.js';
import { hasTamil, fromTamil } from './lib/tamil.js';
import { strings, placeNamer } from './lib/i18n.jsx';
import {
  listen, speak, stopListening, stopSpeaking, speechSupported, recognitionSupported,
  hasVoice, warmVoices, tone, buzz
} from './lib/speech.js';
import { loadPrefs, savePrefs, loadRecents, addRecent } from './lib/store.js';
import { logError } from './lib/log.js';
import RouteBoard, { ModeTag, GONE } from './components/RouteBoard.jsx';
import { SettingsSheet, StopSheet, TypeSheet } from './components/Sheets.jsx';
import Presenter from './components/Presenter.jsx';
import Icon from './components/Icon.jsx';
import JourneyView from './components/JourneyView.jsx';
import { useJourney } from './lib/useJourney.js';
import { command, step, progress, tripClock } from './lib/journey.js';
import { navStrings, navSpeech } from './lib/navtext.js';
import { Sheet } from './components/Sheets.jsx';

// Demo helpers: ?time=08:30 pretends it is 8:30 am, ?near=adyar sets where you are (an area or
// stop id), ?demo=1 makes reminders fire fast, ?present=1 opens the "How it understood you" panel.
const params = new URLSearchParams(window.location.search);
const parseTime = t => (t && /^\d{1,2}:\d{2}$/.test(t) ? t.split(':').map(Number) : null);
let demoTime = parseTime(params.get('time')); // [h, m] or null; the off-hours banner can set it too
// ?sim=20: test a guided trip at a desk. A pretend rider follows the plan, 20 times faster than life.
const SIM = Math.min(60, Math.max(0, Number(params.get('sim')) || 0));
let simFrom = null; // { base, t }: set when a pretend trip starts
const nowMinutes = () => (simFrom ? simFrom.base + (Date.now() - simFrom.t) / 60000 * SIM : demoTime ? demoTime[0] * 60 + demoTime[1] + new Date().getSeconds() / 60 : minutesOf(new Date()));
// ?day=wed uses that day's timetable, so a rehearsed demo gives the same answers on any day.
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const demoDay = DAYS.indexOf((params.get('day') || '').slice(0, 3).toLowerCase());
const today = () => (demoDay >= 0 ? demoDay : weekdayOf(new Date()));
// Buses and trains mostly stop between about 11:30 pm and 4:30 am.
const offHours = () => { const m = minutesOf(new Date()); return m >= 23.5 * 60 || m < 4.5 * 60; };
// Saved stops from v1 were plain ids ("adyar-depot"); now they are refs ("s:adyar-depot", "p:adyar").
function toRef(net, v) {
  if (!v) return null;
  if (/^[psm]:/.test(v)) return refName(net, v) ? v : null;
  // The area before a stop of the same name: one "Anna Nagar" bus stop is a village 30 km away.
  if (net.placeById.has(v)) return `p:${v}`;
  if (net.stopById.has(v)) return `s:${v}`;
  const area = net.placeById.get(v.split('-')[0]);
  return area ? area.ref : null;
}
const SECONDS_PER_MIN = params.has('demo') ? 4 : 60;

function decisionOf(reply) {
  if (reply.choices?.[0] === 'Yes') return 'Not sure of the place name, so it asked to confirm instead of guessing.';
  if (reply.choices) return 'Places in different parts of the city share this name, so it asked which one.';
  if (reply.unknown) return `"${reply.unknown}" isn't a place it knows, so it said so instead of guessing.`;
  if (reply.understood?.then?.length && reply.card) return `Heard ${1 + reply.understood.then.length} stops in order, so it answered the first trip and kept the rest.`;
  if (reply.missed) return 'Recognised the first place but not the second, so it said so instead of dropping it.';
  if (reply.ask === 'origin') return 'Starting point missing, so it asked one short question.';
  if (reply.ask === 'destination') return 'Destination missing, so it asked where to go.';
  if (reply.reminder) return `Set an alert for when ${reply.reminder.id} is about ${reply.reminder.stopsAway} stops away, from the scheduled stop times.`;
  const c = reply.card, k = c?.kind;
  if (!c && reply.scope === 'noData') return 'Asked for something the timetable data does not hold, so it said so.';
  if (k === 'line') return 'Asked about a route, so it listed the stops instead of planning a trip.';
  if (k === 'next') return c.switched ? `No direct ${c.switched}, so it offered the fastest other ride and said so.`
    : `Picked the earliest arrival of ${1 + (c.options?.length || 0)} direct routes.`;
  if (k === 'plan') return c.changes ? `No good direct ride, so it planned a trip with ${c.changes} change${c.changes > 1 ? 's' : ''}.` : 'Planned a direct trip.';
  if (k === 'fare') return 'No direct metro from here, so it priced the ride from the nearest metro station.';
  if (k === 'platform') return 'Found the nearest station with a train there, and its platform.';
  if (k === 'last') return c.gone ? 'The last direct ride has left, so it said when.' : 'Found the last direct ride today.';
  if (k === 'night') return 'Nothing runs now, so it said when the first one comes.';
  if (k === 'none') return 'Nothing goes there soon, so it said so.';
  return 'Asked the person to try again.';
}

export default function App() {
  const [net, setNet] = useState(null);
  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    const get = () => fetch(`${import.meta.env.BASE_URL}data/network.json`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
    // One quiet retry: a weak signal often drops the first try.
    get().catch(() => new Promise(r => setTimeout(r, 1500)).then(get))
      .then(json => { const n = loadNetwork(json); n.index = buildPlaceIndex(n); setNet(n); })
      .catch(err => { logError('load timetable', err); setLoadError(true); });
  }, []);
  if (!net) return <Loading failed={loadError} />;
  return <Main net={net} />;
}

// "Looking for: Metro · Chennai Central → Guindy · this evening · cheapest". Shows the whole question
// as the app understood it, so a misheard word is caught before anyone walks to the wrong stop.
const TAG_TA = { bus: 'பேருந்து', train: 'ரயில்', metro: 'மெட்ரோ', cheapest: 'குறைந்த கட்டணம்', fastest: 'வேகமான', tomorrow: 'நாளை', now: 'இப்போது' };
function Understood({ u, heard, onEdit, t, pn, lang }) {
  const tag = x => (lang === 'ta' ? TAG_TA[String(x).toLowerCase()] || x : x);
  const parts = [u.mode, u.when, u.pref].filter(Boolean).map(tag);
  const from = u.from && place(pn, u.from), to = u.to && place(pn, u.to);
  const then = (u.then || []).map(x => place(pn, x));
  const arrow = <><span aria-hidden="true"> → </span><span className="sr-only"> {t.toWord} </span></>;
  return (
    <button className="understood" onClick={onEdit} >
      <span className="u-trip">
        {from ? from : <span className="u-missing">{t.fromMissing}</span>}
        {arrow}
        <b>{to || t.anyDirection}</b>
        {then.map((x, i) => <React.Fragment key={i}>{arrow}{x}</React.Fragment>)}
      </span>
      {!t.compact && parts.map(x => <span key={x} className="u-tag">{x}</span>)}
      <span className="heard-fix"><Icon name="edit" />{!t.compact && t.edit}</span>
      <span className="sr-only">{heard ? `${t.youSaid}: ${heard}. ` : ''}{t.tapToEdit}</span>
    </button>
  );
}

function Loading({ failed }) {
  const t = strings(loadPrefs().voice);
  return (
    <div className="shell"><main className="app"><div className="stage">
      <section className="home loading" aria-live="polite">
        <h1>{failed ? t.loadFail : t.loading}</h1>
        <p className="lede">{failed ? t.loadFailLede : t.loadLede}</p>
        {failed && <button className="wide-btn primary" onClick={() => window.location.reload()}>{t.tryAgain}</button>}
      </section>
    </div></main></div>
  );
}

function Main({ net }) {
  const canSpeak = speechSupported();
  const ctx = () => ({ net, index: net.index, nowMin: nowMinutes(), weekday: today() });
  const [prefs, setPrefs] = useState(() => {
    const p = loadPrefs();
    // A starting point picked in the "From" sheet is remembered; one only heard in a question is
    // shown for this visit but not reused next time (you are probably somewhere else by then).
    return { ...p, origin: toRef(net, params.get('near')) || (p.originFromTalk ? null : toRef(net, p.origin)), originFromTalk: false };
  });
  const [demo, setDemo] = useState(demoTime ? clock(demoTime[0] * 60 + demoTime[1]) : null);
  const dialog = useRef(initialState(prefs.origin));
  const last = useRef({ speech: '', ta: '' });
  const [phase, setPhase] = useState('idle'); // idle | listening | thinking | speaking
  const [partial, setPartial] = useState('');
  const [heard, setHeard] = useState(null); // { text, source }
  const [view, setView] = useState({ card: null, speech: '', ta: '', error: canSpeak ? '' : R.unsupported().error, chips: null, choices: null, reminder: null, receivedAt: 0, ask: null, understood: null, seq: 0 });
  const [micBlocked, setMicBlocked] = useState(false);
  const answerRef = useRef(null);
  const questionRef = useRef(null);
  const reminderRef = useRef(null);
  const [now, setNow] = useState(nowMinutes());
  const [reminder, setReminder] = useState(null); // { id, mode, stopsAway, at, fired }
  const [recents, setRecents] = useState(loadRecents);
  const [sheet, setSheet] = useState(null); // settings | stop | type
  const [presenter, setPresenter] = useState(params.has('present'));
  const [trace, setTrace] = useState(null);
  const [locating, setLocating] = useState(false);
  const [tamilVoice, setTamilVoice] = useState(hasVoice('ta-IN'));
  const reminderTimer = useRef(null);
  // Guided trip: the hook is set up lower down, so callbacks above it reach it through these.
  const tripRef = useRef(null), startRef = useRef(null), tripTalkRef = useRef(null), spoken = useRef('');
  const prefsRef = useRef(prefs), phaseRef = useRef(phase);
  prefsRef.current = prefs; phaseRef.current = phase;
  const [ending, setEnding] = useState(null); // asking "End this trip?"; { next } is the question waiting
  const [notice, setNotice] = useState('');
  const [lastSaid, setLastSaid] = useState('');
  // One language for everything: the screen, the spoken reply and what the mic listens for.
  const lang = prefs.voice === 'ta' ? 'ta' : 'en';
  const ta = lang === 'ta';
  const t = strings(lang);
  const pn = useMemo(() => placeNamer(net, lang), [net, lang]);
  // The page language drives the Tamil font and the Tamil type sizes in styles.css.
  useEffect(() => { document.documentElement.lang = lang === 'ta' ? 'ta' : 'en'; }, [lang]);

  useEffect(() => { savePrefs(prefs); }, [prefs]);
  useEffect(() => { dialog.current = { ...dialog.current, slots: { ...dialog.current.slots, origin: prefs.origin } }; }, [prefs.origin]);
  useEffect(() => { warmVoices(() => setTamilVoice(hasVoice('ta-IN'))); }, []);
  // If the person allows the microphone later, the mic works again without a reload.
  useEffect(() => {
    let status = null;
    navigator.permissions?.query({ name: 'microphone' }).then(st => {
      status = st;
      const sync = () => setMicBlocked(st.state === 'denied');
      sync(); st.onchange = sync;
    }).catch(() => {});
    return () => { if (status) status.onchange = null; };
  }, []);
  // A new answer moves focus to it, so keyboard and screen-reader users land on what changed
  // (and hear it once). Not while a sheet is open: the person is still typing there.
  useEffect(() => {
    if (!view.seq || sheet) return;
    const el = view.card ? answerRef.current : questionRef.current;
    el?.focus({ preventScroll: false });
  }, [view.seq]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setInterval(() => setNow(nowMinutes()), SIM ? 1000 : 5000); return () => clearInterval(t); }, []);
  useEffect(() => () => { stopListening(); stopSpeaking(); clearTimeout(reminderTimer.current); }, []);
  // Leaving the page or switching apps: stop talking and stop listening.
  useEffect(() => {
    const quiet = () => { if (document.hidden) { stopListening(); stopSpeaking(); setPartial(''); setPhase('idle'); } };
    const leave = () => { stopListening(); stopSpeaking(); };
    document.addEventListener('visibilitychange', quiet);
    window.addEventListener('pagehide', leave);
    return () => { document.removeEventListener('visibilitychange', quiet); window.removeEventListener('pagehide', leave); };
  }, []);
  useEffect(() => {
    const onKey = e => { if (e.key.toLowerCase() === 'p' && e.target.tagName !== 'INPUT') setPresenter(v => !v); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const rate = prefs.rate === 'slow' ? 0.8 : 0.95;
  // The voice speaks the screen's language. A Tamil screen with no Tamil voice on the phone stays
  // quiet rather than talking English over Tamil text (Settings says how to add a Tamil voice).
  const say = useCallback((reply, onEnd) => {
    if (lang === 'ta') return tamilVoice ? speak(reply.ta || reply.speech, { lang: 'ta-IN', rate, onEnd }) : onEnd?.();
    speak(reply.speech, { lang: 'en-IN', rate, onEnd });
  }, [lang, tamilVoice, rate]);

  const scheduleReminder = useCallback(r => {
    clearTimeout(reminderTimer.current);
    const at = Date.now() + r.inMin * SECONDS_PER_MIN * 1000;
    setReminder({ ...r, at, fired: false });
    reminderTimer.current = setTimeout(() => {
      setReminder(x => x && { ...x, fired: true });
      if (!prefsRef.current.muted) tone('alert'); buzz([300, 150, 300]);
      const msg = t.remindSay(r.mode === 'bus', r.id, r.stopsAway);
      if (!prefsRef.current.muted && (lang === 'en' || tamilVoice)) speak(msg, { rate, lang: lang === 'ta' ? 'ta-IN' : 'en-IN' });
      // If the page is in the background and notifications are allowed, show one too.
      try { if (document.hidden && window.Notification?.permission === 'granted') new Notification('TransitVoice', { body: msg.trim() }); } catch { /* ignore */ }
    }, Math.max(0, at - Date.now()));
    setTimeout(() => reminderRef.current?.focus(), 0);
  }, [rate, lang, tamilVoice, t]);

  const show = useCallback((reply, meta) => {
    if (reply.speech) last.current = { speech: reply.speech, ta: reply.ta, reply };
    const keepsCard = !reply.scope && !(reply.error || reply.listen ? reply.ask || reply.choices : false);
    setView(v => ({
      card: reply.card ?? (keepsCard ? v.card : null),
      speech: reply.speech, ta: reply.ta || '', error: reply.error || '',
      chips: reply.chips || null, choices: reply.choices || null, receivedAt: nowMinutes(),
      ask: reply.ask || null,
      understood: reply.understood ?? (reply.card === undefined && keepsCard && !reply.ask ? v.understood : null),
      seq: v.seq + 1
    }));
    // The starting point the conversation settled on is shown (and kept) in the "From" pill.
    const so = dialog.current.slots.origin;
    if (typeof so === 'string') setPrefs(p => (p.origin === so ? p : { ...p, origin: so, originFromTalk: true }));
    if (reply.card?.kind === 'next' || reply.card?.kind === 'plan') {
      const s = dialog.current.slots;
      if (typeof s.origin === 'string' && typeof s.destination === 'string')
        setRecents(addRecent({ from: refName(net, s.origin), to: refName(net, s.destination) }));
    }
    if (reply.reminder) scheduleReminder(reply.reminder);
    if (meta) {
      const s = dialog.current.slots;
      const read = hasTamil(meta.text) ? fromTamil(meta.text) : meta.text;
      const words = norm(read).split(' ').filter(w => TAMIL_LEXICON[w]);
      setTrace({
        ...meta, intent: s.intent,
        from: typeof s.origin === 'string' ? refName(net, s.origin) : Array.isArray(s.origin) ? 'unclear' : null,
        fromGps: s.origin && s.origin === prefs.origin,
        to: typeof s.destination === 'string' ? [refName(net, s.destination), ...(s.stops || []).slice(1).map(x => x.name)].join(', then ') : Array.isArray(s.destination) ? 'unclear' : null,
        mode: s.mode, tamil: [...(read !== meta.text ? [`read as: ${read}`] : []), ...words.map(w => `${w} = ${TAMIL_LEXICON[w]}`)], decision: decisionOf(reply)
      });
    }
    if (!reply.speech) return setPhase('idle');
    // Answers off: the reply is on screen. The mic waits for a tap, since nothing says "your turn".
    if (prefs.muted) return setPhase('idle');
    setPhase('speaking');
    say(reply, () => (reply.listen && recognitionSupported() ? startListening() : setPhase('idle')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [say, scheduleReminder, prefs.origin, prefs.muted]);

  const handle = useCallback((text, confidence = 1, source = 'voice') => {
    phaseRef.current = 'idle'; // the talking is over, so the trip guide may answer out loud
    if (tripRef.current?.ref.current) { setPartial(''); setPhase('idle'); return tripTalkRef.current(text); }
    const t0 = performance.now();
    if (source !== 'action') setHeard({ text, source });
    setPartial('');
    const out = respond(dialog.current, { text, confidence }, ctx());
    dialog.current = out.state;
    if (out.reply.start) { setPhase('idle'); return startRef.current(); }
    const ms = Math.max(1, Math.round(performance.now() - t0));
    show(out.reply, { text, confidence, source, ms });
  }, [show]);

  // Tapping one of the other ways makes it the answer.
  const pickWay = n => {
    const out = chooseWay(dialog.current, n, ctx());
    if (!out) return;
    dialog.current = out.state;
    show(out.reply);
  };

  function startListening() {
    if (!recognitionSupported()) { setSheet('type'); return; }
    stopSpeaking();
    if (!prefs.muted) tone('start'); buzz(30);
    setPartial('');
    setPhase('listening');
    listen({
      lang: prefs.voice === 'ta' ? 'ta-IN' : 'en-IN',
      onPartial: setPartial,
      onResult: (text, conf, all) => { if (!prefs.muted) tone('end'); handle(bestHearing(all || [text], net.index) || text, conf, 'voice'); },
      onSilence: () => { setPartial(''); setPhase('idle'); if (tripRef.current?.ref.current) return; const out = onSilence(dialog.current); dialog.current = out.state; show(out.reply); },
      onError: err => {
        logError('microphone', { name: err, message: err });
        setPhase('idle'); setPartial('');
        if (err === 'not-allowed' || err === 'service-not-allowed') setMicBlocked(true);
        if (tripRef.current?.ref.current) setNotice(err === 'network' ? t.errNetwork : err === 'not-allowed' || err === 'service-not-allowed' ? t.errBlocked : t.errMic);
        setView(v => ({
          ...v, chips: POPULAR,
          error: err === 'not-allowed' || err === 'service-not-allowed' ? t.errBlocked : err === 'network' ? t.errNetwork : t.errMic
        }));
      }
    });
  }

  const micTap = () => {
    if (phase === 'listening') { stopListening(); setPhase('idle'); setPartial(''); return; }
    if (micBlocked && phase !== 'speaking') { setSheet('type'); return; }
    startListening();
  };
  const micLabel = phase === 'listening' ? t.micStop : phase === 'speaking' ? t.micInterrupt : micBlocked ? t.micBlocked : t.micAsk;
  const micHint = phase === 'listening' ? t.hintStop : phase === 'speaking' ? t.hintInterrupt : micBlocked ? t.hintBlocked : t.hintSpeak;
  const setVoice = v => { stopSpeaking(); if (phase === 'speaking') setPhase('idle'); setPrefs(p => ({ ...p, voice: v })); };

  // The switch on the route card. Off silences the voice and the beeps at once, even in the middle of a
  // sentence, and is remembered for the next answer. On reads the card aloud. Vibration stays either way.
  const toggleAudio = replay => {
    const muted = !prefs.muted;
    prefsRef.current = { ...prefsRef.current, muted };
    setPrefs(p => ({ ...p, muted }));
    if (!muted) return replay();
    stopSpeaking(); if (phase === 'speaking') setPhase('idle');
  };
  const tripStatus = () => tellTrip({ type: 'status', tapped: true }, trip.j);
  const startOver = () => {
    stopListening(); stopSpeaking();
    dialog.current = initialState(prefs.origin);
    last.current = { speech: '', ta: '' };
    setHeard(null); setPartial(''); setTrace(null); setPhase('idle');
    setView(v => ({ card: null, speech: '', ta: '', error: '', chips: null, choices: null, receivedAt: 0, ask: null, understood: null, seq: v.seq }));
  };
  const again = () => { if (last.current.speech) { setPhase('speaking'); say(last.current, () => setPhase('idle')); } };

  // Changing the starting point while an answer is on screen answers the same question again from
  // the new place; before, the old answer stayed up under the new "From".
  const pickOrigin = ref => {
    setPrefs(p => ({ ...p, origin: ref, originFromTalk: false })); setSheet(null);
    const out = changeOrigin(dialog.current, ref, ctx());
    dialog.current = out.state;
    if (out.reply) { stopListening(); show(out.reply); }
  };
  const useDemoTime = () => { demoTime = [8, 30]; setDemo(clock(510)); setNow(nowMinutes()); startOver(); };
  const locate = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setLocating(false);
        const n = nearestStop(net, pos.coords.latitude, pos.coords.longitude);
        if (n && n.km < 1.5) pickOrigin(n.ref);
        else setView(v => ({ ...v, error: t.errFar }));
      },
      () => { setLocating(false); setView(v => ({ ...v, error: t.errLocation })); },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // ---------- the guided trip ----------
  const nav = navStrings(lang);
  const tellTrip = useCallback((ev, j) => {
    const urgent = ['getOff', 'next', 'due', 'ready', 'passed', 'offRoute'].includes(ev.type);
    if (['getOff', 'next', 'passed'].includes(ev.type)) { if (!prefsRef.current.muted) tone('alert'); buzz([400, 150, 400, 150, 400]); }
    else if (urgent || (!ev.tapped && ['atStop', 'boarded', 'late', 'arrived'].includes(ev.type))) { if (!prefsRef.current.muted) tone('alert'); buzz(200); }
    setNow(nowMinutes());
    setNotice(ev.type === 'noWay' ? nav.noWay : '');
    const text = navSpeech(net, j, ev, { lang, now: nowMinutes(), pn });
    spoken.current = text; setLastSaid(text);
    if (prefsRef.current.muted) return;
    // While the rider is talking only the get-down alerts may cut in; the rest is on screen.
    if (phaseRef.current === 'listening') { if (!urgent) return; stopListening(); setPartial(''); }
    if (lang === 'ta' && !tamilVoice) return setPhase('idle');
    setPhase('speaking');
    // "End this trip?" covers the mic, so a question asked by voice opens it for the answer.
    speak(text, { lang: lang === 'ta' ? 'ta-IN' : 'en-IN', rate, onEnd: () => (ev.type === 'confirmEnd' && recognitionSupported() && !micBlocked ? startListening() : setPhase('idle')) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [net, lang, pn, rate, tamilVoice, nav, micBlocked]);
  const trip = useJourney({ net, nowMinutes, today, onEvent: tellTrip, sim: SIM });
  tripRef.current = trip;
  const canStart = Boolean(dialog.current.trip) && typeof dialog.current.slots.origin === 'string' && typeof dialog.current.slots.destination === 'string';
  // "Try 8:30 am" is only for looking around at night: guiding a real rider by those times would be wrong.
  const startTrip = () => {
    const d = dialog.current;
    if (!d.trip) return;
    if (demoTime && !params.has('time')) return setView(v => ({ ...v, error: nav.notNowStart }));
    if (SIM) simFrom = { base: nowMinutes(), t: Date.now() };
    stopListening(); cancelReminder(); setNotice('');
    trip.begin(d.trip, d.slots.origin, d.slots.destination);
    window.scrollTo(0, 0);
  };
  startRef.current = startTrip;
  const keepGoing = useCallback(() => { stopListening(); stopSpeaking(); setPhase('idle'); setEnding(null); }, []);
  const endTrip = () => { stopListening(); stopSpeaking(); setPhase('idle'); trip.end(); simFrom = null; setEnding(null); setNotice(''); setNow(nowMinutes()); };
  // Back to the time now: from "Try 8:30 am", or from a link with a fixed time.
  const useRealTime = () => { demoTime = null; setDemo(null); setNow(nowMinutes()); startOver(); };
  // "Done" after arriving: back to the first screen, ready for a new question. The rider is now at the
  // place they went to, so that is the new "From" (for this visit only), not where the trip began.
  const finishTrip = () => {
    const place = trip.ref.current?.to.ref ?? null;
    endTrip(); startOver();
    dialog.current = initialState(place);
    setPrefs(p => ({ ...p, origin: place, originFromTalk: true }));
    window.scrollTo(0, 0);
  };
  // What the rider says during a trip. Anything about a new place asks before ending this one.
  function tripTalk(text) {
    const j = trip.ref.current, words = norm(hasTamil(text) ? fromTamil(text) : text), kind = step(j).type;
    const reply = type => tellTrip({ type, tapped: true }, j);
    if (ending) {
      if (isYes(words) || command(words, text) === 'end') { const next = ending.next; endTrip(); if (next) handle(next, 1, 'action'); return; }
      if (isNo(words)) { setEnding(null); return reply('status'); }
    }
    const cmd = command(words, text);
    if (cmd === 'end') { setEnding({}); return reply('confirmEnd'); }
    if (cmd === 'again') { if (!spoken.current) return reply('status'); setPhase('speaking'); return say({ speech: spoken.current, ta: spoken.current }, () => setPhase('idle')); }
    if (cmd === 'onNow') return kind === 'walk' ? (trip.act('next'), step(trip.ref.current).type === 'wait' && trip.act('board')) : kind === 'wait' ? trip.act('board') : reply('status');
    if (cmd === 'atStop') return kind === 'walk' ? trip.act('next') : reply('status');
    if (cmd === 'offNow') {
      if (kind !== 'ride') return reply('status');
      const g = progress(net, j, tripClock(j, nowMinutes()));
      return g.left <= 1 || !g.live ? trip.act('next') : reply('notYet');
    }
    if (cmd === 'missed') return kind === 'done' ? reply('status') : trip.findWay({ skip: kind === 'wait' });
    if (cmd) return reply(cmd);
    if (parseUtterance(words, net.index, nowMinutes(), { tamil: hasTamil(text) }).matches.length) { setEnding({ next: text }); return reply('confirmEnd'); }
    return reply('help');
  }
  tripTalkRef.current = tripTalk;

  const cancelReminder = () => { clearTimeout(reminderTimer.current); setReminder(null); };
  const remindLeft = reminder && !reminder.fired ? Math.max(0, Math.ceil((reminder.at - Date.now()) / 1000 / SECONDS_PER_MIN)) : 0;

  const elapsed = Math.max(0, now - view.receivedAt);
  const card = view.card;
  // The ride's time has passed: offer the next one instead of leaving a stale answer up.
  const rideGone = card && ['next', 'plan'].includes(card.kind) && !card.at && card.wait - elapsed < GONE;
  const age = net.meta?.feedDate ? Math.floor((Date.now() - new Date(net.meta.feedDate)) / (30.4 * 86400000)) : 0;
  const stale = age >= 6 ? age : 0;
  // After a mic problem: one tap to try again (not when the mic is blocked; that needs a setting).
  const retry = view.error && !micBlocked && recognitionSupported() && (
    <button className="wide-btn" onClick={startListening}><Icon name="mic" />{t.tryAgain}</button>
  );
  const hasAnswer = Boolean(card || view.speech || heard);
  const rideCard = card && ['next', 'plan', 'platform', 'last'].includes(card.kind);
  // Tap lists never offer the place already set for the other end ("from T. Nagar" when going to T. Nagar).
  const slots = dialog.current.slots;
  const otherEnd = view.ask === 'origin' ? slots.destination : slots.origin ?? prefs.origin;
  const otherName = typeof otherEnd === 'string' ? norm(refName(net, otherEnd)) : '';
  const chips = (view.chips || []).filter(c => !otherName || !(otherName === norm(c) || otherName.startsWith(`${norm(c)} `)));

  return (
    <div className={`shell text-${prefs.textSize} ${presenter ? 'with-presenter' : ''}`}>
      <main className="app">
        <header className="top">
          <span className="brand"><img src={`${import.meta.env.BASE_URL}favicon.svg`} width="32" height="32" alt="" /><span>TransitVoice</span></span>
          {/* Both languages side by side, each in its own script, with the one in use filled in. */}
          <div className="lang" role="group" aria-label={t.iSpeak}>
            {[['en', 'EN', 'EN, English'], ['ta', 'தமிழ்', 'தமிழ்']].map(([k, name, full]) => (
              <button key={k} lang={k} aria-label={full} className={lang === k ? 'on' : ''} aria-pressed={lang === k} onClick={() => lang !== k && setVoice(k)}>{name}</button>
            ))}
          </div>
          <button className="icon-btn" onClick={() => setSheet('settings')} aria-label={t.settings}>
            <Icon name="settings" />
          </button>
        </header>
          {!trip.j && <button className="origin-pill" onClick={() => setSheet('stop')} aria-label={t.fromLabel(prefs.origin && pn(refName(net, prefs.origin)))}>
            <Icon name="place" />
            <span className="clip">{prefs.origin ? t.from(pn(refName(net, prefs.origin))) : t.setWhere}</span>
            <Icon name="drop" className="chev" />
          </button>}

        {SIM > 0 ? (
          <div className="banner" role="status">
            <p>{nav.practice(SIM)}{demo ? ` ${nav.notNow(demo)}` : ''}</p>
            <button className="link" onClick={() => { trip.end(); window.location.assign(window.location.pathname); }}>{nav.practiceEnd}</button>
          </div>
        ) : demo && (
          <div className="banner" role="status">
            <p>{nav.notNow(demo)}</p>
            {!trip.j && <button className="link" onClick={useRealTime}>{nav.useNow}</button>}
          </div>
        )}
        {!trip.j && !demo && offHours() && (
          <div className="banner" role="status">
            <p>{t.fewBuses}</p>
            <button className="link" onClick={useDemoTime}>{t.try830}</button>
          </div>
        )}
        {reminder && (
          <div className={`reminder ${reminder.fired ? 'fired' : ''}`} role={reminder.fired ? 'alert' : 'status'}>
            <p ref={reminderRef} tabIndex={-1}>{reminder.fired
              ? t.remindFired(reminder.id, reminder.stopsAway)
              : t.remindSet(reminder.id, reminder.stopsAway, Math.max(1, remindLeft), window.Notification?.permission === 'granted')}</p>
            <button onClick={cancelReminder}>{reminder.fired ? t.done : t.cancel}</button>
          </div>
        )}

        <div className="stage">
          {trip.j && (
            <JourneyView audio={!prefs.muted} onAudio={() => toggleAudio(tripStatus)} net={net} j={trip.j} now={now} gps={trip.gps} lang={lang} pn={pn} notice={notice}
              onAct={trip.act} onReplan={trip.findWay} onEnd={finishTrip} onReplay={tripStatus}
              nextTrip={view.understood?.then?.length > 0 && { text: t.nextStop(pn(view.understood.to), pn(view.understood.then[0])), on: () => { endTrip(); handle('next stop', 1, 'action'); } }} />
          )}
          {/* With no voice to hear, a screen reader still gets each alert once. */}
          {trip.j && <p className="sr-only" aria-live="assertive">{prefs.muted || (ta && !tamilVoice) ? lastSaid : ''}</p>}
          {!trip.j && trip.saved && (
            <div className="resume">
              <p>{nav.resume(pn(trip.saved.to.name))}</p>
              <div className="actions">
                <button className="btn" onClick={trip.resume}><Icon name="navigation" />{nav.resumeYes}</button>
                <button className="btn ghost" onClick={trip.end}>{nav.end}</button>
              </div>
            </div>
          )}
          {!trip.j && !hasAnswer && (
            <section className="home">
              <h1>{t.homeTitle}</h1>
              <p className="lede">{t.homeLede}</p>
              <h2 className="examples-title">{t.orTapQuestion}</h2>
              <div className="examples" role="group" aria-label={t.orTapQuestion}>
                {t.examples.map(e => <button key={e} className="example" onClick={() => handle(e, 1, 'tap')}>“{e}”</button>)}
              </div>
              {recents.length > 0 && (
                <div className="recents">
                  {/* Collapsible, so a returning rider can hide the list and keep the home screen to the mic
                      and examples. The choice is remembered. A real button, so it works with a screen reader. */}
                  <h2>
                    <button className="recents-toggle" aria-expanded={prefs.recentsOpen} aria-controls="recent-list"
                      onClick={() => setPrefs(p => ({ ...p, recentsOpen: !p.recentsOpen }))}>
                      {t.recentCount(recents.length)}
                      <Icon name="drop" className="chev" />
                    </button>
                  </h2>
                  <div id="recent-list" hidden={!prefs.recentsOpen}>
                  {recents.map(r => (
                    <button key={`${r.from}>${r.to}`} className="recent" onClick={() => handle(`next bus to ${r.to} from ${r.from}`, 1, 'tap')}>
                      {pn(r.from)} <span aria-hidden="true">{t.to}</span> <b>{pn(r.to)}</b>
                    </button>
                  ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {!trip.j && hasAnswer && (
            <section className="convo">
              {/* One line, not two: once the question is understood, the readback replaces "You said". */}
              {heard && phase !== 'listening' && !view.understood && (
                <button className="heard" onClick={() => setSheet('type')} aria-label={`${t.youSaid}: ${heard.text}. ${t.tapToEdit}`}>
                  <span className="heard-label">{t.youSaid}</span>
                  <span className="heard-text">“{heard.text}”</span>
                  <span className="heard-fix">{t.edit}</span>
                </button>
              )}

              {view.understood && phase !== 'listening' && <Understood u={view.understood} heard={heard?.text} onEdit={() => setSheet('type')} t={t} pn={pn} lang={lang} />}

              {!card && view.speech && (
                <p className="question" ref={questionRef} tabIndex={-1}>{ta ? view.ta || view.speech : view.speech}</p>
              )}

              {view.choices && (
                <div className="choices">
                  {view.choices.map(c => <button key={c} className="choice" onClick={() => handle(c, 1, 'tap')}>{t.choice(pn(c))}</button>)}
                </div>
              )}

              <RouteBoard ref={answerRef} card={card} elapsed={elapsed} audio={!prefs.muted} onAudio={() => toggleAudio(again)} onReplay={again} stale={stale} t={t} pn={pn} />
              {rideGone && <button className="wide-btn primary" onClick={() => handle('the next one', 1, 'action')}>{t.showNext}</button>}

              {card && view.understood?.then?.length > 0 && (
                <button className="wide-btn next-stop" onClick={() => handle('next stop', 1, 'action')}>
                  <span>{t.nextStop(pn(view.understood.to), pn(view.understood.then[0]))}</span>
                </button>
              )}

              {rideCard && (
                <>
                  {canStart && !rideGone && (
                    <button className="wide-btn primary start-trip" onClick={startTrip}><Icon name="navigation" />{nav.start}</button>
                  )}
                  <div className="actions">
                    {(card.kind === 'next' || card.kind === 'platform') && !reminder && (
                      <button className="btn" onClick={() => {
                        // Ask for notifications on this tap (a user gesture) so a backgrounded page can still alert.
                        try { if (window.Notification?.permission === 'default') Notification.requestPermission(); } catch { /* ignore */ }
                        handle('remind me when it is two stops away', 1, 'action');
                      }}>
                        <Icon name="bell" />
                        {t.remindMe}
                      </button>
                    )}
                  </div>
                  {card.options?.length > 0 && <OtherWays options={card.options} elapsed={elapsed} onPick={pickWay} t={t} pn={pn} />}
                  {card.cost && <p className="fare-foot">{t.fareFoot((card.rides || []).some(r => net.patterns[r.pi].mode === 'bus') || card.options?.some(o => (o.legs || []).some(l => l.mode === 'bus')))}</p>}
                </>
              )}

              {card?.rides && <AllStops key={view.seq} net={net} rides={card.rides} t={t} pn={pn} />}

              {view.error && <p className="error" role="alert">{view.error}</p>}
              {retry}

              {chips.length > 0 && (
                <div className="fallback">
                  <h2>{view.ask === 'origin' ? t.orTapWhereNow : t.orTapWhereGo}</h2>
                  <div className="stop-grid">
                    {chips.map(c => (
                      <button key={c} className="chip" onClick={() => handle(view.ask === 'origin' ? `from ${c}` : `to ${c}`, 1, 'tap')}>{pn(c)}</button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {!trip.j && !hasAnswer && view.error && <><p className="error" role="alert">{view.error}</p>{retry}</>}
        </div>

        <footer className="dock">
          {phase === 'listening' && (
            <p className="live" aria-live="polite">{partial ? `“${partial}”` : t.listening}</p>
          )}
          {phase === 'speaking' && <p className="live speaking">{t.speaking}</p>}
          <div className="dock-row">
            <button className="dock-side" onClick={() => setSheet('type')}>
              <Icon name="keyboard" />
              {t.type}
            </button>
            <button className={`mic ${phase} ${micBlocked ? 'blocked' : ''}`} onClick={micTap}
              aria-label={micLabel} aria-pressed={phase === 'listening'}>
              {phase === 'listening'
                ? <span className="bars" aria-hidden="true"><i /><i /><i /><i /></span>
                : <Icon name="mic" />}
            </button>
            {trip.j ? (
              <button className="dock-side" onClick={() => (step(trip.j).type === 'done' ? finishTrip() : setEnding({}))}><Icon name="close" />{nav.end}</button>
            ) : (
              <button className="dock-side" onClick={startOver} disabled={!hasAnswer}>
                <Icon name="restart" />
                {t.startOver}
              </button>
            )}
          </div>
          <p className="mic-hint" aria-hidden="true">{micHint}</p>
        </footer>
      </main>

      {presenter && <Presenter trace={trace} onClose={() => setPresenter(false)} />}

      {ending && trip.j && (
        <Sheet title={nav.endAsk} onClose={keepGoing} t={t}>
          {ending.next && <p className="hint">“{ending.next}”</p>}
          <button className="wide-btn primary" onClick={keepGoing}>{nav.endNo}</button>
          <button className="wide-btn" onClick={() => { const next = ending.next; endTrip(); if (next) handle(next, 1, 'action'); }}>{nav.endYes}</button>
        </Sheet>
      )}
      {sheet === 'settings' && (
        <SettingsSheet t={t} prefs={prefs} setPrefs={setPrefs} tamilVoice={tamilVoice} presenter={presenter}
          setPresenter={setPresenter} meta={net.meta} onClose={() => setSheet(null)} />
      )}
      {sheet === 'stop' && (
        <StopSheet t={t} pn={pn} index={net.index} current={prefs.origin} onPick={pickOrigin} onLocate={locate}
          locating={locating} onClose={() => setSheet(null)} />
      )}
      {sheet === 'type' && (
        <TypeSheet t={t} initial={heard?.source === 'voice' ? heard.text : ''} onClose={() => setSheet(null)}
          onSend={v => { setSheet(null); stopListening(); handle(v, 1, 'typed'); }} />
      )}
    </div>
  );
}

export { CONFIDENCE_MIN };
