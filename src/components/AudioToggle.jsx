import React from 'react';
import Icon from './Icon.jsx';

// Audio for the route card it sits on: off stops the voice at once, on reads this card aloud.
// The icon (waves or a slash) and the fill both change, so the state never depends on colour alone.
export default function AudioToggle({ on, onToggle, t }) {
  return (
    <button type="button" className={`audio${on ? '' : ' off'}`} role="switch" aria-checked={on} aria-label={t.audio}
      onClick={e => { e.stopPropagation(); onToggle(); }}>
      <Icon name={on ? 'volume' : 'volumeOff'} />
    </button>
  );
}

export const HearAgain = ({ onReplay, t }) => (
  <button type="button" className="hear" onClick={e => { e.stopPropagation(); onReplay(); }}><Icon name="restart" />{t.hearAgain}</button>
);
