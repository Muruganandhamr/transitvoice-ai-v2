import React from 'react';
import Icon from './Icon.jsx';

// One look for every vehicle, everywhere: a badge with its icon and what is written on it, then the
// two ends of its route. Bus: number. Metro: line name in the line's own colour. Suburban train: train number.
export function Badge({ v, t, className = '' }) {
  const text = v.mode === 'metro' ? t.lineName(v.id) : v.mode === 'train' ? v.num || t.mode.train : String(v.id);
  const line = v.mode === 'metro' ? ` veh-${String(v.id).toLowerCase().replace(/[^a-z]+/g, '-')}` : '';
  return <span className={`veh veh-${v.mode}${line} ${className}`}><span className="veh-icon"><Icon name={v.mode} /></span><span className="veh-text"><span className="sr-only">{t.mode[v.mode]} </span>{text}</span></span>;
}

// "Thiruverkadu Bus Stand → Royapuram Bus Stand"
export function Ends({ v, t, pn, className = '' }) {
  if (!v.start || !v.end) return null;
  return <span className={`ends ${className}`}>{pn(v.start)}<span aria-hidden="true"> → </span><span className="sr-only"> {t.toWord} </span>{pn(v.end)}</span>;
}
