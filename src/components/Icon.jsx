import React from 'react';
import { ICONS } from '../lib/icons.js';

// Material Symbols Rounded, drawn inline. Decorative by default (the button or text carries the name).
export default function Icon({ name, size = 24, className = '' }) {
  return (
    <svg className={`icon ${className}`} width={size} height={size} viewBox="0 -960 960 960" aria-hidden="true" focusable="false">
      <path fill="currentColor" d={ICONS[name]} />
    </svg>
  );
}

// 3D mode icons: Fluent 3D emoji (Microsoft, MIT licence), see public/icons/modes/.
// Swap the files to change the set; names stay bus / train / metro / walk.
export function ModeIcon3D({ mode, size = 40 }) {
  return <img className="mode-3d" src={`${import.meta.env.BASE_URL}icons/modes/${mode}.webp`} width={size} height={size} alt="" decoding="async" />;
}
