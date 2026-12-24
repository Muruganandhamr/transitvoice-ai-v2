// The phone's position, its screen lock, and a pretend rider for testing at a desk.
import { metres, step, legNow } from './journey.js';

// Watches GPS. onFix({lat,lng,acc,speed}); onState('on' | 'denied' | 'none'). Returns a stop function.
// Nothing is sent anywhere: the position is only compared with the timetable file on this phone.
export function watchPosition(onFix, onState) {
  const geo = navigator.geolocation;
  if (!geo) { onState('none'); return () => {}; }
  let last = 0;
  const good = p => {
    last = Date.now(); onState('on');
    onFix({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, speed: p.coords.speed != null && p.coords.speed >= 0 ? p.coords.speed : null });
  };
  const bad = e => onState(e.code === 1 ? 'denied' : 'none');
  const opts = { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 };
  const id = geo.watchPosition(good, bad, opts);
  // Some phones go quiet while the bus stands in traffic. Ask again so that isn't read as "no GPS".
  const nudge = setInterval(() => { if (!document.hidden && Date.now() - last > 30000) geo.getCurrentPosition(good, bad, opts); }, 30000);
  const back = () => { if (!document.hidden) geo.getCurrentPosition(good, bad, { ...opts, maximumAge: 0 }); };
  document.addEventListener('visibilitychange', back);
  return () => { geo.clearWatch(id); clearInterval(nudge); document.removeEventListener('visibilitychange', back); };
}

// Keeps the screen on during a trip. A web page can't follow GPS once the phone is locked.
// The browser drops the lock when the page is hidden, so it is asked for again on return.
export function keepAwake() {
  let lock = null, off = false;
  const get = async () => {
    if (off || document.hidden) return;
    try { const l = await navigator.wakeLock?.request('screen'); if (off) l?.release(); else lock = l; } catch { /* low battery or not supported */ }
  };
  get();
  document.addEventListener('visibilitychange', get);
  return () => { off = true; document.removeEventListener('visibilitychange', get); lock?.release().catch(() => {}); };
}

// ?sim=20: a pretend rider who walks, waits and rides by the timetable, 20 times faster than real life.
// `at` is the last position, `mins` the pretend minutes since then.
export function simulate(net, j, now, at, mins) {
  const s = step(j), l = legNow(j);
  const towards = (t, mPerMin) => {
    const d = metres(at, t), f = d ? Math.min(1, mPerMin * mins / d) : 1;
    return { lat: at.lat + (t.lat - at.lat) * f, lng: at.lng + (t.lng - at.lng) * f, acc: 15, speed: null };
  };
  if (s.type === 'done') return { ...at, acc: 15, speed: 0 };
  if (s.type === 'walk') return towards(s.place ? j.to : net.stops[s.g], 80);
  const p = net.patterns[l.pi];
  if (s.type === 'wait' && now < l.dep) return { ...towards(net.stops[l.from], 80), speed: 0 };
  const off = Math.min(p.o[l.j], p.o[l.i] + Math.max(0, now - l.dep));
  let k = l.i; while (k < l.j - 1 && p.o[k + 1] <= off) k++;
  const a = net.stops[p.s[k]], b = net.stops[p.s[k + 1]], span = p.o[k + 1] - p.o[k];
  const f = span ? Math.min(1, (off - p.o[k]) / span) : 1;
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f, acc: 15, speed: off >= p.o[l.j] ? 0 : 7 };
}
