import React from 'react';

// "How it understood you": a live view of the voice pipeline for demos and pilots.
// Heard (speech-to-text + confidence) -> Understood (intent, stops) -> Decided (what the app did).
const INTENT = { next: 'Next arrival', plan: 'Trip plan', platform: 'Platform', remind: 'Reminder', help: 'Help', thanks: 'Thanks', reset: 'Start over' };

export default function Presenter({ trace, onClose }) {
  const t = trace || {};
  const conf = t.confidence != null ? Math.round(t.confidence * 100) : null;
  return (
    <aside className="presenter" aria-label="How it understood you">
      <div className="presenter-head">
        <h2>How it understood you</h2>
        <button className="link-btn" onClick={onClose}>Hide</button>
      </div>
      {!trace && <p className="hint">Ask a question to see each step.</p>}
      {trace && (
        <ol className="steps">
          <li>
            <h3>Heard</h3>
            <p className="quote">“{t.text}”</p>
            <p>{t.source === 'voice' ? 'Voice' : t.source === 'tap' ? 'Tapped' : 'Typed'}
              {conf != null && t.source === 'voice' && <> with {conf}% confidence</>}</p>
            {conf != null && t.source === 'voice' && (
              <div className={`meter ${conf < 60 ? 'low' : ''}`} role="img" aria-label={`Confidence ${conf}%`}>
                <span style={{ width: `${conf}%` }} />
                <i style={{ left: '60%' }} title="Below this we ask before answering" />
              </div>
            )}
          </li>
          <li>
            <h3>Understood</h3>
            <dl>
              <dt>Wants</dt><dd>{INTENT[t.intent] || '—'}</dd>
              <dt>From</dt><dd>{t.from || '—'}{t.fromGps && ' (nearest stop)'}</dd>
              <dt>To</dt><dd>{t.to || '—'}</dd>
              {t.mode && <><dt>Mode</dt><dd>{t.mode}</dd></>}
              {t.tamil?.length > 0 && <><dt>Tamil words</dt><dd>{t.tamil.join(', ')}</dd></>}
            </dl>
          </li>
          <li>
            <h3>Decided</h3>
            <p>{t.decision}</p>
            <p className="hint">Answered in {t.ms} ms, on the device. Schedule data, not live.</p>
          </li>
        </ol>
      )}
    </aside>
  );
}
