import React, { useRef, useState, useEffect, useCallback } from 'react';
import { respond, onSilence, initialState, CONFIDENCE_MIN } from './lib/dialog.js';
import { loadNetwork, minutesOf, weekdayOf, nearestStop, refName, clock } from './lib/network.js';
import { POPULAR, R } from './lib/reply.js';
import { TAMIL_LEXICON, norm, buildPlaceIndex } from './lib/parser.js';
import {
  listen, speak, stopListening, stopSpeaking, speechSupported, recognitionSupported,
  hasVoice, warmVoices, tone, buzz
} from './lib/speech.js';
import { loadPrefs, savePrefs, loadRecents, addRecent } from './lib/store.js';
import RouteBoard, { ModeTag } from './components/RouteBoard.jsx';
import { SettingsSheet, StopSheet, TypeSheet } from './components/Sheets.jsx';
import Presenter from './components/Presenter.jsx';

// Demo helpers: ?time=08:30 pretends it is 8:30 am, ?near=adyar sets where you are (an area or
// stop id), ?demo=1 makes reminders fire fast, ?present=1 opens the "How it understood you" panel.
const params = new URLSearchParams(window.location.search);
const parseTime = t => (t && /^\d{1,2}:\d{2}$/.test(t) ? t.split(':').map(Number) : null);
let demoTime = parseTime(params.get('time')); // [h, m] or null; the off-hours banner can set it too
const nowMinutes = () => (demoTime ? demoTime[0] * 60 + demoTime[1] + new Date().getSeconds() / 60 : minutesOf(new Date()));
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
  if (net.stopById.has(v)) return `s:${v}`;
  if (net.placeById.has(v)) return `p:${v}`;
  const area = net.placeById.get(v.split('-')[0]);
  return area ? area.ref : null;
}
const SECONDS_PER_MIN = params.has('demo') ? 4 : 60;
const CHENNAI_ONE_URL = import.meta.env.VITE_CHENNAI_ONE_URL || 'https://play.google.com/store/search?q=Chennai%20One%20CUMTA&c=apps';
const EXAMPLES = ['Next bus to T. Nagar', 'How do I go to Velachery?', 'Koyambedu bus eppo varum?'];

function decisionOf(reply) {
  if (reply.choices?.[0] === 'Yes') return 'Not sure of the place name, so it asked to confirm instead of guessing.';
  if (reply.choices) return 'Places in different parts of the city share this name, so it asked which one.';
  if (reply.unknown) return `"${reply.unknown}" isn't a place it knows, so it said so instead of guessing.`;
  if (reply.ask === 'origin') return 'Starting point missing, so it asked one short question.';
  if (reply.ask === 'destination') return 'Destination missing, so it asked where to go.';
  if (reply.reminder) return `Set an alert for when ${reply.reminder.id} is about ${reply.reminder.stopsAway} stops away, from the scheduled stop times.`;
  const c = reply.card, k = c?.kind;
  if (k === 'next') return c.switched ? `No direct ${c.switched}, so it offered the fastest other ride and said so.`
    : `Picked the earliest arrival of ${1 + (c.options?.length || 0)} direct routes.`;
  if (k === 'plan') return c.changes ? `No good direct ride, so it planned a trip with ${c.changes} change${c.changes > 1 ? 's' : ''}.` : 'Planned a direct trip.';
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
    fetch(`${import.meta.env.BASE_URL}data/network.json`)
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(json => { const n = loadNetwork(json); n.index = buildPlaceIndex(n); setNet(n); })
      .catch(() => setLoadError(true));
  }, []);
  if (!net) return <Loading failed={loadError} />;
  return <Main net={net} />;
}

// "Looking for: Metro · Chennai Central → Guindy · this evening · cheapest". Shows the whole question
// as the app understood it, so a misheard word is caught before anyone walks to the wrong stop.
function Understood({ u, heard, onEdit }) {
  const parts = [u.mode, u.when, u.pref].filter(Boolean);
  const said = [u.from || 'where you are', 'to', u.to || 'any direction', ...parts].join(' ');
  return (
    <button className="understood" onClick={onEdit} aria-label={`Looking for ${said}.${heard ? ` You said ${heard}.` : ''} Tap to edit`}>
      <span className="u-trip">
        {u.from ? u.from : <span className="u-missing">From?</span>}
        <span aria-hidden="true"> → </span>
        <b>{u.to || 'any direction'}</b>
      </span>
      {parts.map(x => <span key={x} className="u-tag">{x}</span>)}
      <span className="heard-fix">Edit</span>
    </button>
  );
}

function Loading({ failed }) {
  return (
    <div className="shell"><main className="app"><div className="stage">
      <section className="home loading" aria-live="polite">
        <h1>{failed ? 'Could not load bus times' : 'Loading Chennai bus, train and metro times…'}</h1>
        <p className="lede">{failed ? 'Check your internet connection and reload the page.' : 'About 400 KB, once. After that, answers come from this phone.'}</p>
        {failed && <button className="wide-btn primary" onClick={() => window.location.reload()}>Try again</button>}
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
  useEffect(() => { const t = setInterval(() => setNow(nowMinutes()), 5000); return () => clearInterval(t); }, []);
  useEffect(() => () => { stopListening(); stopSpeaking(); clearTimeout(reminderTimer.current); }, []);
  useEffect(() => {
    const onKey = e => { if (e.key.toLowerCase() === 'p' && e.target.tagName !== 'INPUT') setPresenter(v => !v); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const rate = prefs.rate === 'slow' ? 0.8 : 0.95;
  const say = useCallback((reply, onEnd) => {
    const useTamil = prefs.tamil && prefs.speakTamil && tamilVoice && reply.ta;
    speak(useTamil ? reply.ta : reply.speech, { lang: useTamil ? 'ta-IN' : 'en-IN', rate, onEnd });
  }, [prefs.tamil, prefs.speakTamil, tamilVoice, rate]);

  const scheduleReminder = useCallback(r => {
    clearTimeout(reminderTimer.current);
    const at = Date.now() + r.inMin * SECONDS_PER_MIN * 1000;
    setReminder({ ...r, at, fired: false });
    reminderTimer.current = setTimeout(() => {
      setReminder(x => x && { ...x, fired: true });
      tone('alert'); buzz([300, 150, 300]);
      const msg = r.stopsAway ? `${r.mode === 'bus' ? 'Bus' : ''} ${r.id} is about ${r.stopsAway} stops away. Get ready.`
        : `${r.mode === 'bus' ? 'Bus' : ''} ${r.id} leaves in about 2 minutes. Get ready.`;
      speak(msg, { rate });
      // If the page is in the background and notifications are allowed, show one too.
      try { if (document.hidden && window.Notification?.permission === 'granted') new Notification('TransitVoice', { body: msg.trim() }); } catch { /* ignore */ }
    }, Math.max(0, at - Date.now()));
    setTimeout(() => reminderRef.current?.focus(), 0);
  }, [rate]);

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
      const words = norm(meta.text).split(' ').filter(w => TAMIL_LEXICON[w]);
      setTrace({
        ...meta, intent: s.intent,
        from: typeof s.origin === 'string' ? refName(net, s.origin) : Array.isArray(s.origin) ? 'unclear' : null,
        fromGps: s.origin && s.origin === prefs.origin,
        to: typeof s.destination === 'string' ? refName(net, s.destination) : Array.isArray(s.destination) ? 'unclear' : null,
        mode: s.mode, tamil: words.map(w => `${w} = ${TAMIL_LEXICON[w]}`), decision: decisionOf(reply)
      });
    }
    if (!reply.speech) return setPhase('idle');
    setPhase('speaking');
    say(reply, () => (reply.listen && recognitionSupported() ? startListening() : setPhase('idle')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [say, scheduleReminder, prefs.origin]);

  const handle = useCallback((text, confidence = 1, source = 'voice') => {
    const t0 = performance.now();
    if (source !== 'action') setHeard({ text, source });
    setPartial('');
    const out = respond(dialog.current, { text, confidence }, ctx());
    dialog.current = out.state;
    const ms = Math.max(1, Math.round(performance.now() - t0));
    show(out.reply, { text, confidence, source, ms });
  }, [show]);

  function startListening() {
    if (!recognitionSupported()) { setSheet('type'); return; }
    stopSpeaking();
    tone('start'); buzz(30);
    setPartial('');
    setPhase('listening');
    listen({
      onPartial: setPartial,
      onResult: (text, conf) => { tone('end'); handle(text, conf, 'voice'); },
      onSilence: () => { setPartial(''); const out = onSilence(dialog.current); dialog.current = out.state; show(out.reply); },
      onError: err => {
        setPhase('idle'); setPartial('');
        if (err === 'not-allowed' || err === 'service-not-allowed') setMicBlocked(true);
        setView(v => ({
          ...v, chips: POPULAR,
          error: err === 'not-allowed' || err === 'service-not-allowed'
            ? 'The microphone is blocked. Allow it from the lock icon in the address bar, or type your question.'
            : err === 'network'
              ? 'Voice needs an internet connection. Type your question or tap a stop.'
              : 'The microphone did not start. Type your question or tap a stop.'
        }));
      }
    });
  }

  const micTap = () => {
    if (phase === 'listening') { stopListening(); setPhase('idle'); setPartial(''); return; }
    if (micBlocked && phase !== 'speaking') { setSheet('type'); return; }
    startListening();
  };
  const micLabel = phase === 'listening' ? 'Stop listening' : phase === 'speaking' ? 'Stop speaking and ask again'
    : micBlocked ? 'Microphone blocked. Type your question instead' : 'Tap and ask your question';
  const micHint = phase === 'listening' ? 'Tap to stop' : phase === 'speaking' ? 'Tap to interrupt'
    : micBlocked ? 'Mic blocked · tap to type' : 'Tap to speak';

  const startOver = () => {
    stopListening(); stopSpeaking();
    dialog.current = initialState(prefs.origin);
    last.current = { speech: '', ta: '' };
    setHeard(null); setPartial(''); setTrace(null); setPhase('idle');
    setView(v => ({ card: null, speech: '', ta: '', error: '', chips: null, choices: null, receivedAt: 0, ask: null, understood: null, seq: v.seq }));
  };
  const again = () => { if (last.current.speech) { setPhase('speaking'); say(last.current, () => setPhase('idle')); } };

  const pickOrigin = ref => { setPrefs(p => ({ ...p, origin: ref, originFromTalk: false })); setSheet(null); };
  const useDemoTime = () => { demoTime = [8, 30]; setDemo(clock(510)); setNow(nowMinutes()); startOver(); };
  const locate = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setLocating(false);
        const n = nearestStop(net, pos.coords.latitude, pos.coords.longitude);
        if (n && n.km < 1.5) pickOrigin(n.ref);
        else setView(v => ({ ...v, error: 'You seem to be outside Chennai, or far from a stop. Search for your area instead.' }));
      },
      () => { setLocating(false); setView(v => ({ ...v, error: 'Location is off. Search for your area or stop instead.' })); },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const cancelReminder = () => { clearTimeout(reminderTimer.current); setReminder(null); };
  const remindLeft = reminder && !reminder.fired ? Math.max(0, Math.ceil((reminder.at - Date.now()) / 1000 / SECONDS_PER_MIN)) : 0;

  const elapsed = Math.max(0, now - view.receivedAt);
  const card = view.card;
  const hasAnswer = Boolean(card || view.speech || heard);
  const caption = prefs.tamil ? view.ta : '';
  const rideCard = card && ['next', 'plan', 'platform', 'last'].includes(card.kind);

  return (
    <div className={`shell text-${prefs.textSize} ${presenter ? 'with-presenter' : ''}`}>
      <main className="app">
        <header className="top">
          <button className="origin-pill" onClick={() => setSheet('stop')} aria-label={`Starting from: ${prefs.origin ? refName(net, prefs.origin) : 'not set'}. Change`}>
            <span className={`dot ${prefs.origin ? 'set' : ''}`} aria-hidden="true" />
            <span className="clip">{prefs.origin ? <>From <b>{refName(net, prefs.origin)}</b></> : 'Set where you are'}</span>
            <svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 10l5 5 5-5z"/></svg>
          </button>
          <button className="icon-btn" onClick={() => setSheet('settings')} aria-label="Settings">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 7h10.2a3 3 0 0 1 5.6 0H21v2h-2.2a3 3 0 0 1-5.6 0H3V7zm13 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM3 15h2.2a3 3 0 0 1 5.6 0H21v2H10.8a3 3 0 0 1-5.6 0H3v-2zm5 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/></svg>
          </button>
        </header>

        {!demo && offHours() && (
          <div className="banner" role="status">
            <p>Few buses run now.</p>
            <button className="link" onClick={useDemoTime}>Try 8:30 am</button>
          </div>
        )}
        {reminder && (
          <div className={`reminder ${reminder.fired ? 'fired' : ''}`} role={reminder.fired ? 'alert' : 'status'}>
            <p ref={reminderRef} tabIndex={-1}>{reminder.fired
              ? <><b>{reminder.id} {reminder.stopsAway ? `is about ${reminder.stopsAway} stops away` : 'leaves in about 2 min'}.</b> Get ready.</>
              : <>I'll beep when <b>{reminder.id}</b> {reminder.stopsAway ? `is about ${reminder.stopsAway} stops away` : 'is about to leave'}, in about {Math.max(1, remindLeft)} min. <span className="dim">Keep this page open{window.Notification?.permission === 'granted' ? '' : ' (no phone notification)'}.</span></>}</p>
            <button onClick={cancelReminder}>{reminder.fired ? 'Done' : 'Cancel'}</button>
          </div>
        )}

        <div className="stage">
          {!hasAnswer && (
            <section className="home">
              <h1>Where do you want to go?</h1>
              <p className="lede">Tap the mic and ask, just like you'd ask the conductor.</p>
              <h2 className="examples-title">Or tap a question</h2>
              <div className="examples" role="group" aria-label="Or tap a question">
                {EXAMPLES.map(e => <button key={e} className="example" onClick={() => handle(e, 1, 'tap')}>“{e}”</button>)}
              </div>
              {recents.length > 0 && (
                <div className="recents">
                  <h2>Recent trips</h2>
                  {recents.map(r => (
                    <button key={`${r.from}>${r.to}`} className="recent" onClick={() => handle(`next bus to ${r.to} from ${r.from}`, 1, 'tap')}>
                      {r.from} <span aria-hidden="true">to</span> <b>{r.to}</b>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {hasAnswer && (
            <section className="convo">
              {/* One line, not two: once the question is understood, the readback replaces "You said". */}
              {heard && phase !== 'listening' && !view.understood && (
                <button className="heard" onClick={() => setSheet('type')} aria-label={`You said ${heard.text}. Tap to edit`}>
                  <span className="heard-label">You said</span>
                  <span className="heard-text">“{heard.text}”</span>
                  <span className="heard-fix">Edit</span>
                </button>
              )}

              {view.understood && phase !== 'listening' && <Understood u={view.understood} heard={heard?.text} onEdit={() => setSheet('type')} />}

              {!card && view.speech && (
                <p className="question" ref={questionRef} tabIndex={-1}>{view.speech}{caption && <span className="ta block" lang="ta">{caption}</span>}</p>
              )}

              {view.choices && (
                <div className="choices">
                  {view.choices.map(c => <button key={c} className="choice" onClick={() => handle(c, 1, 'tap')}>{c}</button>)}
                </div>
              )}

              <RouteBoard ref={answerRef} card={card} elapsed={elapsed} tamil={prefs.tamil} caption={card && card.kind !== 'help' ? caption : ''} onReplay={again} />

              {rideCard && (
                <>
                  <div className="actions">
                    {(card.kind === 'next' || card.kind === 'platform') && !reminder && (
                      <button className="btn" onClick={() => {
                        // Ask for notifications on this tap (a user gesture) so a backgrounded page can still alert.
                        try { if (window.Notification?.permission === 'default') Notification.requestPermission(); } catch { /* ignore */ }
                        handle('remind me when it is two stops away', 1, 'action');
                      }}>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 22a2.5 2.5 0 0 0 2.5-2.5h-5A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5.5-6.8V3h-3v1.2A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2z"/></svg>
                        Remind me
                      </button>
                    )}
                    <a className="btn ghost" href={CHENNAI_ONE_URL} target="_blank" rel="noreferrer" aria-label="Get tickets in the Chennai One app (opens in a new tab)">Buy ticket <span aria-hidden="true">↗</span></a>
                  </div>
                  {card.options?.length > 0 && (
                    <details className="others">
                      <summary>{card.options.length} other {card.options.length > 1 ? 'ways' : 'way'}</summary>
                      {card.options.map(o => (
                        <div className="other" key={o.id}>
                          <ModeTag mode={o.mode} />
                          <b>{o.id}</b>
                          <span>{o.at ? `at ${o.at}` : `in about ${Math.max(1, Math.round(o.wait - elapsed))} min`}</span>
                          <span className="dim clip" title={o.towards ? `towards ${o.towards}` : `from ${o.from}`}>{o.towards ? `towards ${o.towards}` : `from ${o.from}`}</span>
                        </div>
                      ))}
                    </details>
                  )}
                </>
              )}

              {view.error && <p className="error" role="alert">{view.error}</p>}

              {view.chips && (
                <div className="fallback">
                  <h2>{view.ask === 'origin' ? 'Or tap where you are now' : 'Or tap where you want to go'}</h2>
                  <div className="stop-grid">
                    {view.chips.map(c => (
                      <button key={c} className="chip" onClick={() => handle(view.ask === 'origin' ? `from ${c}` : `to ${c}`, 1, 'tap')}>{c}</button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {!hasAnswer && view.error && <p className="error" role="alert">{view.error}</p>}
        </div>

        <footer className="dock">
          {phase === 'listening' && (
            <p className="live" aria-live="polite">{partial ? `“${partial}”` : 'Listening… speak now'}</p>
          )}
          {phase === 'speaking' && <p className="live speaking">Speaking…</p>}
          <div className="dock-row">
            <button className="dock-side" onClick={() => setSheet('type')}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 6h18v12H3V6zm2 2v2h2V8H5zm3 0v2h2V8H8zm3 0v2h2V8h-2zm3 0v2h2V8h-2zm3 0v2h2V8h-2zM5 11v2h2v-2H5zm3 0v2h2v-2H8zm3 0v2h2v-2h-2zm3 0v2h2v-2h-2zm3 0v2h2v-2h-2zM7 14v2h10v-2H7z"/></svg>
              Type
            </button>
            <button className={`mic ${phase} ${micBlocked ? 'blocked' : ''}`} onClick={micTap}
              aria-label={micLabel} aria-pressed={phase === 'listening'}>
              {phase === 'listening'
                ? <span className="bars" aria-hidden="true"><i /><i /><i /><i /></span>
                : <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z" /></svg>}
            </button>
            <button className="dock-side" onClick={startOver} disabled={!hasAnswer}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/></svg>
              Start over
            </button>
          </div>
          <p className="mic-hint" aria-hidden="true">{micHint}</p>
        </footer>
      </main>

      {presenter && <Presenter trace={trace} onClose={() => setPresenter(false)} />}

      {sheet === 'settings' && (
        <SettingsSheet prefs={prefs} setPrefs={setPrefs} tamilVoice={tamilVoice} presenter={presenter}
          setPresenter={setPresenter} meta={net.meta} onClose={() => setSheet(null)} />
      )}
      {sheet === 'stop' && (
        <StopSheet index={net.index} current={prefs.origin} onPick={pickOrigin} onLocate={locate}
          locating={locating} onClose={() => setSheet(null)} />
      )}
      {sheet === 'type' && (
        <TypeSheet initial={heard?.source === 'voice' ? heard.text : ''} onClose={() => setSheet(null)}
          onSend={v => { setSheet(null); stopListening(); handle(v, 1, 'typed'); }} />
      )}
    </div>
  );
}

export { CONFIDENCE_MIN };
