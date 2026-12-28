// Thin wrapper around the browser Web Speech API (recognition + synthesis),
// plus short "earcon" tones so people know exactly when to start talking.
// Swapping in another speech provider later only touches this file.

const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;

export const recognitionSupported = () => Boolean(SR);
export const speechSupported = () => Boolean(SR) && Boolean(synth);

let rec = null;
let silenceTimer = null;

export function stopListening() {
  clearTimeout(silenceTimer);
  if (rec) {
    rec.onresult = rec.onend = rec.onerror = null;
    try { rec.abort(); } catch { /* ignore */ }
    rec = null;
  }
}

// onPartial(text) fires while the person is still talking (live captions).
// onResult(text, confidence, allGuesses) fires once at the end; onSilence() after `silenceMs` of nothing.
// lang: 'en-IN' (English with Tamil words mixed in, written in Latin letters) or 'ta-IN'
// (Tamil, which the browser writes in Tamil script; lib/tamil.js reads that).
export function listen({ onPartial, onResult, onSilence, onError, silenceMs = 6000, lang = 'en-IN' }) {
  stopListening();
  rec = new SR();
  rec.lang = lang;
  rec.interimResults = true;
  rec.maxAlternatives = 5;
  let done = false;
  let heardSomething = false;
  const finish = fn => (...a) => { if (done) return; done = true; clearTimeout(silenceTimer); fn?.(...a); };

  rec.onresult = e => {
    const res = e.results[e.results.length - 1];
    if (!res.isFinal) {
      heardSomething = true;
      clearTimeout(silenceTimer); // they are talking, don't cut them off
      onPartial?.(Array.from(e.results).map(r => r[0].transcript).join(' '));
      return;
    }
    const guesses = Array.from(res).sort((a, b) => b.confidence - a.confidence);
    const best = guesses[0];
    // The other guesses go along too: the right place name is often the second one (see bestHearing).
    finish(onResult)(best.transcript, best.confidence || 0.9, guesses.map(g => g.transcript)); // some browsers report 0
  };
  rec.onerror = e => {
    if (e.error === 'no-speech' || e.error === 'aborted') return finish(onSilence)();
    finish(onError)(e.error); // 'not-allowed', 'network', 'audio-capture'
  };
  rec.onend = () => finish(onSilence)();
  silenceTimer = setTimeout(() => { if (!heardSomething) { finish(onSilence)(); stopListening(); } }, silenceMs);
  try { rec.start(); } catch { finish(onError)('start-failed'); }
}

const voiceFor = lang => synth?.getVoices().find(v => v.lang.replace('_', '-') === lang);
export const hasVoice = lang => Boolean(voiceFor(lang));
// Chrome loads voices late; call once on start-up.
export const warmVoices = cb => { if (!synth) return; synth.getVoices(); synth.onvoiceschanged = () => cb?.(); };

// Only the newest reply may report that it ended. Without this, interrupting a question ("Where are
// you now?") made the cancelled voice open the mic a second time.
let speaking = 0;
export function speak(text, { lang = 'en-IN', rate = 0.95, onEnd } = {}) {
  if (!synth) return onEnd?.();
  const id = ++speaking;
  synth.cancel();
  if (!text) return onEnd?.();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = rate;
  const v = voiceFor(lang);
  if (v) u.voice = v;
  let ended = false;
  const end = () => { if (!ended && id === speaking) { ended = true; onEnd?.(); } };
  u.onend = end;
  u.onerror = end;
  // Safety net: some Android builds never fire onend. Still talking (a slow Tamil voice)? Wait.
  const check = () => { if (ended || id !== speaking) return; if (synth.speaking && ++waits < 10) setTimeout(check, 1500); else end(); };
  let waits = 0;
  setTimeout(check, 1500 + text.length * 90 / rate);
  synth.speak(u);
}

export const stopSpeaking = () => { speaking++; synth?.cancel(); };

// Earcons: a rising tone = "I'm listening", a falling tone = "got it".
let ctx = null;
export function tone(kind) {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    const [a, b] = kind === 'start' ? [520, 880] : kind === 'alert' ? [880, 880] : [700, 440];
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.frequency.setValueAtTime(a, ctx.currentTime);
    o.frequency.linearRampToValueAtTime(b, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (kind === 'alert' ? 0.5 : 0.18));
    o.start(); o.stop(ctx.currentTime + 0.55);
  } catch { /* audio not available, fine */ }
}

export const buzz = ms => { try { navigator.vibrate?.(ms); } catch { /* ignore */ } };
