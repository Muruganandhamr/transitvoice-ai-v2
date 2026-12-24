import React, { useEffect, useMemo, useRef, useState } from 'react';
import { pkey, sim } from '../lib/parser.js';
import Icon from './Icon.jsx';
import { strings } from '../lib/i18n.jsx';

// Bottom sheet used for settings, stop picker and typing. Esc or the backdrop closes it.
export function Sheet({ title, onClose, children, t = strings('en') }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.querySelector('button, input')?.focus();
    const onKey = e => {
      if (e.key === 'Escape') return onClose();
      if (e.key !== 'Tab') return;
      // Keep Tab inside the open sheet; the page behind it is covered.
      const f = [...ref.current.querySelectorAll('button:not(:disabled), input, a[href]')];
      const at = f.indexOf(document.activeElement);
      if (e.shiftKey ? at <= 0 : at === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0]?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref} onClick={e => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={t.close}>
            <Icon name="close" />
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

export function SettingsSheet({ t, prefs, setPrefs, setVoice, tamilVoice, presenter, setPresenter, meta, onClose }) {
  const set = (k, v) => setPrefs(p => ({ ...p, [k]: v }));
  const ta = prefs.voice === 'ta';
  return (
    <Sheet title={t.settings} onClose={onClose} t={t}>
      <Segmented label={t.iSpeak} value={ta ? 'ta' : 'en'} onChange={setVoice}
        options={[['en', 'English'], ['ta', <span lang="ta">தமிழ்</span>]]} />
      {ta && !tamilVoice && <p className="hint">{tamilVoice
        ? null
        : 'தமிழ் குரல் இல்லை. கைபேசி அமைப்புகள் › Text-to-speech இல் தமிழைச் சேர்க்கவும்.'}</p>}
      <Segmented label={t.textSize} value={prefs.textSize} onChange={v => set('textSize', v)}
        options={[['large', t.large], ['xl', t.xl]]} />
      <Segmented label={t.readAloud} value={prefs.muted ? 'off' : 'on'} onChange={v => set('muted', v === 'off')}
        options={[['on', t.on], ['off', t.off]]} />
      <Segmented label={t.speed} value={prefs.rate} onChange={v => set('rate', v)}
        options={[['normal', t.normal], ['slow', t.slow]]} />
      <Segmented label={t.showHow} value={presenter ? 'on' : 'off'} onChange={v => setPresenter(v === 'on')}
        options={[['off', t.off], ['on', t.on]]} />
      {meta?.feedDate && <p className="hint credit"><b>{t.updated(new Date(meta.feedDate).toLocaleDateString(ta ? 'ta-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' }))}</b></p>}
      {meta && <p className="hint credit">{t.credit(meta.sourceUrl, meta.license, meta.built)}</p>}
    </Sheet>
  );
}

const QUICK = ['p:t-nagar', 'p:adyar', 'p:guindy', 'p:tambaram', 'p:koyambedu', 'p:velachery', 'p:anna-nagar', 'p:chennai-central'];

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

export function StopSheet({ t, pn = n => n, index, current, onPick, onLocate, locating, onClose }) {
  const [q, setQ] = useState('');
  const results = useMemo(() => search(index, q), [index, q]);
  const quick = useMemo(() => QUICK.map(r => index.entries.find(e => e.ref === r)).filter(Boolean), [index]);
  return (
    <Sheet title={t.whereNow} onClose={onClose} t={t}>
      <button className="wide-btn primary" onClick={onLocate} disabled={locating}>
        <Icon name="locate" />
        {locating ? t.finding : t.useLocation}
      </button>
      <input className="search" type="search" value={q} onChange={e => setQ(e.target.value)}
        placeholder={t.searchPh} aria-label={t.searchPh} autoComplete="off" />
      {q.trim().length >= 2 ? (
        <ul className="results">
          {results.length === 0 && <li className="hint">{t.noPlace}</li>}
          {results.map(e => (
            <li key={e.ref}>
              <button className={e.ref === current ? 'result on' : 'result'} aria-pressed={e.ref === current} onClick={() => onPick(e.ref)}>
                <span className="clip" title={e.full || e.name}>{e.kind === 'stop' ? e.full || e.name : pn(e.name)}</span><span className="dim">{t.kind[e.kind === 'stop' ? e.mode : e.kind]}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="stop-grid">
          {quick.map(e => (
            <button key={e.ref} className={e.ref === current ? 'chip on' : 'chip'} aria-pressed={e.ref === current} onClick={() => onPick(e.ref)}>
              {pn(e.name)}
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

export function TypeSheet({ t, initial = '', onSend, onClose }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  return (
    <Sheet title={t.typeTitle} onClose={onClose} t={t}>
      <form className="type-form" onSubmit={e => { e.preventDefault(); const v = ref.current.value.trim(); if (v) onSend(v); }}>
        <input ref={ref} defaultValue={initial} placeholder={t.typePh} aria-label={t.yourQuestion}
          autoComplete="off" enterKeyHint="send" />
        <button className="wide-btn primary" type="submit">{t.ask}</button>
      </form>
    </Sheet>
  );
}
