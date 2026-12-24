// Runs a guided trip in the browser: GPS (or the pretend rider), a tick every few seconds, the
// screen lock, and saving the trip so a reload doesn't lose it. The rules live in journey.js.
import { useCallback, useEffect, useRef, useState } from 'react';
import { update, act, replan, startJourney, usable, step, legNow } from './journey.js';
import { watchPosition, keepAwake, simulate } from './location.js';
import { loadTrip, saveTrip } from './store.js';

export function useJourney({ net, nowMinutes, today, onEvent, sim = 0 }) {
  const [j, setJ] = useState(null);
  const [gps, setGps] = useState('wait'); // wait | on | denied | none
  const [saved, setSaved] = useState(() => { const s = loadTrip(); return usable(net, s, nowMinutes()) ? s : null; });
  const ref = useRef(null), say = useRef(onEvent), simAt = useRef(null);
  say.current = onEvent;

  const put = useCallback((next, events = []) => {
    if (next !== ref.current) { ref.current = next; setJ(next); saveTrip(next && step(next).type !== 'done' ? next : null); }
    // Several things at once (rare): speak only the last, most urgent one.
    if (events.length) say.current(events.at(-1), next);
  }, []);

  const tick = useCallback(pos => {
    if (!ref.current) return;
    const out = update(net, ref.current, { now: nowMinutes(), pos });
    put(out.j, out.events);
  }, [net, nowMinutes, put]);

  const running = Boolean(j);
  useEffect(() => {
    if (!running) return;
    setGps('wait');
    const awake = keepAwake();
    let stop, last = nowMinutes();
    if (sim) {
      const id = setInterval(() => {
        const now = nowMinutes(), cur = ref.current;
        if (!cur) return;
        simAt.current = simulate(net, cur, now, simAt.current, now - last); last = now;
        setGps('on'); tick(simAt.current);
      }, 1000);
      stop = () => clearInterval(id);
    } else stop = watchPosition(tick, setGps);
    const id = setInterval(() => tick(null), 5000); // no GPS: the timetable count moves on
    const back = () => { if (!document.hidden) tick(null); };
    document.addEventListener('visibilitychange', back);
    return () => { awake(); stop(); clearInterval(id); document.removeEventListener('visibilitychange', back); };
  }, [running, sim, net, tick, nowMinutes]);

  const begin = (trip, fromRef, toRef) => {
    const n = startJourney(net, trip, fromRef, toRef, nowMinutes(), today());
    const a = net.stops[n.legs[0].from];
    simAt.current = { lat: a.lat + 0.003, lng: a.lng }; // the pretend rider starts about 330 m away
    if (sim) n.at = 0;
    setSaved(null); put(n, [{ type: 'start' }]);
  };
  const resume = () => { const s = saved; setSaved(null); simAt.current = s.fix || net.stops[s.legs[0].from]; put(s, [{ type: 'status' }]); };
  const end = () => { setSaved(null); saveTrip(null); put(null); };
  const doAct = (action, arg) => { const out = act(net, ref.current, action, nowMinutes(), arg); put(out.j, out.events); };
  // skip: "it didn't come", so leave out this departure and look for another way.
  const findWay = ({ skip = false } = {}) => {
    const cur = ref.current, l = legNow(cur);
    const n = replan(net, cur, nowMinutes(), { after: skip && l ? l.dep + 1 : null });
    if (n) put(n, [{ type: 'replanned' }]); else say.current({ type: 'noWay' }, cur);
  };
  return { j, ref, gps, saved, begin, resume, end, act: doAct, findWay };
}
