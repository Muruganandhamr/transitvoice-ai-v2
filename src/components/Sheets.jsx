import React, { useEffect, useMemo, useRef, useState } from 'react';
import { pkey, sim } from '../lib/parser.js';

// Bottom sheet used for settings, stop picker and typing. Esc or the backdrop closes it.
export function Sheet({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.querySelector('button, input')?.focus();
    const onKey = e => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref} onClick={e => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6 10.6 12 5 6.4z"/></svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Segmented({ label, value, options, onChange }) {
  return (
    <fieldset className="seg">
      <legend>{label}</legend>
      <div className="seg-row">
        {options.map(([v, text]) => (
          <button key={v} type="button" className={value === v ? 'on' : ''} aria-pressed={value === v} onClick={() => onChange(v)}>
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function SettingsSheet({ prefs, setPrefs, tamilVoice, presenter, setPresenter, meta, onClose }) {
  const set = (k, v) => setPrefs(p => ({ ...p, [k]: v }));
  return (
    <Sheet title="Settings" onClose={onClose}>
      <Segmented label="Text size" value={prefs.textSize} onChange={v => set('textSize', v)}
        options={[['large', 'Large'], ['xl', 'Extra large']]} />
      <Segmented label="Speaking speed" value={prefs.rate} onChange={v => set('rate', v)}
        options={[['normal', 'Normal'], ['slow', 'Slow']]} />
      <Segmented label="Tamil" value={prefs.tamil ? (prefs.speakTamil ? 'speak' : 'caption') : 'off'}
        onChange={v => setPrefs(p => ({ ...p, tamil: v !== 'off', speakTamil: v === 'speak' }))}
        options={[['off', 'Off'], ['caption', <>Show <span lang="ta">தமிழ்</span></>], ...(tamilVoice ? [['speak', <>Speak <span lang="ta">தமிழ்</span></>]] : [])]} />
      {!tamilVoice && <p className="hint">This device has no Tamil voice, so replies are spoken in English with Tamil text on screen.</p>}
      <Segmented label="Show how it understood me" value={presenter ? 'on' : 'off'} onChange={v => setPresenter(v === 'on')}
        options={[['off', 'Off'], ['on', 'On']]} />
      {meta && (
        <p className="hint credit">
          Covers MTC buses, Chennai Metro and suburban trains across Chennai. Scheduled times, not live.
          Timetables: <a href={meta.sourceUrl} target="_blank" rel="noreferrer">ChennaiGTFS</a> by Ungal Soththu ({meta.license}), built {meta.built}.
        </p>
      )}
    </Sheet>
  );
}

const QUICK = ['p:t-nagar', 'p:adyar', 'p:guindy', 'p:tambaram', 'p:koyambedu', 'p:velachery', 'p:anna-nagar', 'p:chennai-central'];
const MODE_LABEL = { bus: 'Bus stop', train: 'Station', metro: 'Metro', area: 'Area', landmark: 'Landmark' };

// Areas and landmarks first, then stops. Starts-with beats sounds-like.
function search(index, q) {
  const k = pkey(q);
  if (k.length < 2) return [];
  const out = [];
  for (const e of index.entries) {
    let score = 0;
    for (const n of e.names) {
      const nk = pkey(n);
      const s = nk.startsWith(k) ? 2 - nk.length / 100 : nk.includes(k) ? 1.5 - nk.length / 100 : k.length >= 4 ? sim(k, nk.slice(0, k.length + 1)) : 0;
      if (s > score) score = s;
    }
    if (score >= 0.75) out.push({ e, score: score + (e.kind !== 'stop' ? 0.5 : 0) });
  }
  const seen = new Set();
  return out.sort((a, b) => b.score - a.score).map(x => x.e).filter(e => !seen.has(e.ref) && seen.add(e.ref)).slice(0, 12);
}

export function StopSheet({ index, current, onPick, onLocate, locating, onClose }) {
  const [q, setQ] = useState('');
  const results = useMemo(() => search(index, q), [index, q]);
  const quick = useMemo(() => QUICK.map(r => index.entries.find(e => e.ref === r)).filter(Boolean), [index]);
  return (
    <Sheet title="Where are you now?" onClose={onClose}>
      <button className="wide-btn primary" onClick={onLocate} disabled={locating}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm-1-7h2v3.06A8 8 0 0 1 19.94 11H23v2h-3.06A8 8 0 0 1 13 19.94V23h-2v-3.06A8 8 0 0 1 4.06 13H1v-2h3.06A8 8 0 0 1 11 4.06V1zm1 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12z"/></svg>
        {locating ? 'Finding your nearest stop…' : 'Use my location'}
      </button>
      <input className="search" type="search" value={q} onChange={e => setQ(e.target.value)}
        placeholder="Search an area, stop or landmark" aria-label="Search an area, stop or landmark" autoComplete="off" />
      {q.trim().length >= 2 ? (
        <ul className="results">
          {results.length === 0 && <li className="hint">No place found. Try another spelling or a nearby area.</li>}
          {results.map(e => (
            <li key={e.ref}>
              <button className={e.ref === current ? 'result on' : 'result'} aria-pressed={e.ref === current} onClick={() => onPick(e.ref)}>
                <span className="clip" title={e.full || e.name}>{e.full || e.name}</span><span className="dim">{MODE_LABEL[e.kind === 'stop' ? e.mode : e.kind]}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="stop-grid">
          {quick.map(e => (
            <button key={e.ref} className={e.ref === current ? 'chip on' : 'chip'} aria-pressed={e.ref === current} onClick={() => onPick(e.ref)}>
              {e.name}
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

export function TypeSheet({ initial = '', onSend, onClose }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  return (
    <Sheet title="Type your question" onClose={onClose}>
      <form className="type-form" onSubmit={e => { e.preventDefault(); const v = ref.current.value.trim(); if (v) onSend(v); }}>
        <input ref={ref} defaultValue={initial} placeholder="Next bus to T. Nagar" aria-label="Your question"
          autoComplete="off" enterKeyHint="send" />
        <button className="wide-btn primary" type="submit">Ask</button>
      </form>
    </Sheet>
  );
}
