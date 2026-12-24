// Tiny persistence for settings and recent trips. Falls back to memory if storage is blocked.
const KEY = 'transitvoice.v1';
const mem = {};

function read() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return mem; }
}
function write(obj) {
  try { localStorage.setItem(KEY, JSON.stringify(obj)); } catch { Object.assign(mem, obj); }
}

// voice: the language the mic listens for ('en' = English with Tamil words, 'ta' = Tamil).
// muted: answers stay on screen and are not read out (tapping "hear again" still speaks).
// recentsOpen: whether the Recent trips list on the home screen is expanded (remembered).
export const DEFAULT_PREFS = { textSize: 'large', rate: 'normal', voice: 'en', origin: null, recentsOpen: true, muted: false };

export const loadPrefs = () => ({ ...DEFAULT_PREFS, ...(read().prefs || {}) });
export const savePrefs = prefs => write({ ...read(), prefs });

// The guided trip in progress, so a reload or a dropped tab can pick it up again.
export const loadTrip = () => read().trip || null;
export const saveTrip = trip => write({ ...read(), trip: trip || null });

export const loadRecents = () => read().recents || [];
export function addRecent(trip) {
  if (!trip?.from || !trip?.to || trip.from === trip.to) return loadRecents();
  const key = `${trip.from}>${trip.to}`;
  const list = [trip, ...loadRecents().filter(t => `${t.from}>${t.to}` !== key)].slice(0, 3);
  write({ ...read(), recents: list });
  return list;
}
