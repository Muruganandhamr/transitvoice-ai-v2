import React, { forwardRef } from 'react';
import { roundMin } from '../lib/reply.js';
import Icon, { ModeIcon3D } from './Icon.jsx';

const MODE = { bus: 'Bus', train: 'Train', metro: 'Metro', walk: 'Walk' };
const MODE_TA = { bus: 'பேருந்து', train: 'ரயில்', metro: 'மெட்ரோ', walk: 'நடை' };

export function ModeTag({ mode, tamil }) {
  return (
    <span className={`mode mode-${mode}`}>
      <ModeIcon3D mode={mode} />
      {MODE[mode]}{tamil && <span className="ta"> {MODE_TA[mode]}</span>}
    </span>
  );
}

export { ModeIcon3D as ModeIcon };

// Minutes left, counted down live from when the answer arrived. These are timetable times, so the
// board never says "Now" (that reads as live tracking); it says "Due".
const left = (wait, elapsed) => Math.max(0, wait - elapsed);
function Minutes({ value }) {
  const m = Math.round(value);
  if (m <= 0) return <span className="board-min">Due</span>;
  return <span className="board-min">{m}<small> min</small></span>;
}
const Sched = () => <p className="board-sched">Timetable, not live</p>;

// The board is plain content, so screen readers read the route, time and stop. Tapping anywhere on
// it still replays the answer (one hand is often holding a bag or a child); the real control for
// keyboard and screen-reader users is the "Hear again" button. Focus moves here on a new answer.
const Board = forwardRef(function Board({ className, onReplay, children }, ref) {
  return (
    <section className={className} ref={ref} tabIndex={-1} aria-label="Answer" onClick={onReplay}>
      {children}
      {onReplay && (
        <button type="button" className="board-replay" aria-label="Hear the answer again"
          onClick={e => { e.stopPropagation(); onReplay(); }}>
          <Icon name="volume" />
        </button>
      )}
    </section>
  );
});

const RouteBoard = forwardRef(function RouteBoard({ card, elapsed, tamil, caption, onReplay }, ref) {
  if (!card) return null;
  const ta = caption && <p className="board-ta ta">{caption}</p>;

  if (card.kind === 'help') return (
    <section className="panel help" ref={ref} tabIndex={-1}>
      <p className="panel-title">You can ask</p>
      <ul>
        <li>“When is the next bus to T. Nagar?”</li>
        <li>“How do I go to Velachery?”</li>
        <li>“Which platform for the train to Tambaram?”</li>
        <li>“Next metro to Airport”</li>
        <li>“When is the last bus to Avadi?”</li>
        <li>“Koyambedu bus eppo varum?”</li>
      </ul>
      <p className="hint">Say an area, a stop or a landmark anywhere in Chennai.</p>
    </section>
  );

  if (card.kind === 'none') return (
    <Board ref={ref} className="board board-none" onReplay={onReplay}>
      <p className="board-headline">Nothing goes to {card.to} soon</p>
      <p className="board-sub">Try a nearby area, or ask “how do I go to {card.to}”.</p>
      {ta}
    </Board>
  );

  if (card.kind === 'night') return (
    <Board ref={ref} className="board board-none" onReplay={onReplay}>
      <div className="board-top"><span className="board-kicker">Not running now</span><span className="board-dest clip" title={`to ${card.to}`}>to {card.to}</span></div>
      {card.first ? (
        <>
          <div className="board-main">
            <span className="board-route" aria-label={`Route ${card.first.id}`}>{card.first.id}</span>
            <span className="board-min board-time">{card.first.at}</span>
          </div>
          <p className="board-sub">First {MODE[card.first.mode].toLowerCase()} {card.first.tomorrow ? 'tomorrow' : 'this morning'}</p>
          <p className="board-sub clip" title={card.first.from}>From {card.first.from}</p>
        </>
      ) : <p className="board-headline">No ride found before morning</p>}
      {ta}
    </Board>
  );

  if (card.kind === 'last') return (
    <Board ref={ref} className={`board board-${card.mode}`} onReplay={onReplay}>
      <div className="board-top">
        <span className="board-kicker">Last {MODE[card.mode].toLowerCase()} today</span>
        <span className="board-dest clip" title={`to ${card.to}`}>to {card.to}</span>
      </div>
      <div className="board-main">
        <span className="board-route" aria-label={`Route ${card.id}`}>{card.id}</span>
        <span className="board-min board-time">{card.at}</span>
      </div>
      <p className="board-sub">{card.gone ? 'Already left' : `Leaves in ${Math.max(1, Math.round(left(card.wait, elapsed)))} min`}</p>
      <p className="board-sub clip" title={card.from}>From {card.from}</p>
      <Sched later />
      {ta}
    </Board>
  );

  if (card.kind === 'plan') return (
    <Board ref={ref} className="board" onReplay={onReplay}>
      {card.note && <p className="board-note">{card.note}</p>}
      <div className="board-top">
        <span className="board-kicker">{card.changes ? `${card.changes} change${card.changes > 1 ? 's' : ''}` : 'Direct'}</span>
        <span className="board-dest clip" title={`to ${card.to}`}>to {card.to}</span>
      </div>
      <div className="board-main">
        <span className="board-min">{roundMin(card.at ? card.total : card.total - elapsed)}<small> min trip</small></span>
      </div>
      <p className="board-sub">{card.at ? `Leaves at ${card.at}` : `Leaves in about ${Math.max(1, Math.round(left(card.wait, elapsed)))} min`}</p>
      <ol className="legs">
        {card.legs.map((l, i) => {
          const first = i === card.legs.findIndex(x => x.mode !== 'walk');
          const what = l.mode === 'bus' ? `bus ${l.id}` : l.mode === 'metro' ? `${l.id} Line metro` : 'the train';
          return (
            <li key={i}>
              <ModeTag mode={l.mode} tamil={tamil} />
              {l.mode === 'walk'
                ? <span className="leg-text"><span className="clip" title={l.to}>Walk {l.minutes} min to {l.to}</span></span>
                : <span className="leg-text">
                    <b>{first ? 'Take' : 'Change to'} {what}</b>{l.platform ? <span className="dim"> · Platform {l.platform}</span> : null}
                    {first && <span className="leg-off clip" title={l.from}>Get on at {l.from}</span>}
                    <span className="leg-off clip" title={l.to}>Get off at {l.to}</span>
                  </span>}
            </li>
          );
        })}
      </ol>
      <Sched later={card.at} />
      {ta}
    </Board>
  );

  // next | platform
  return (
    <Board ref={ref} className={`board board-${card.mode}`} onReplay={onReplay}>
      {card.switched && <p className="board-note">No direct {card.switched} · fastest other way</p>}
      {card.note && <p className="board-note">{card.note}</p>}
      <div className="board-top">
        <ModeTag mode={card.mode} tamil={tamil} />
        <span className="board-dest clip" title={`to ${card.to}`}>to {card.to}</span>
      </div>
      <div className="board-main">
        <span className={`board-route line-${String(card.id).toLowerCase().replace(/[^a-z]+/g, '-')}`} aria-label={card.mode === 'metro' ? `${card.id} Line` : `Route ${card.id}`}>{card.id}</span>
        {card.at ? <span className="board-min board-time">{card.at}</span> : <Minutes value={left(card.wait, elapsed)} />}
      </div>
      {card.kind === 'platform' || card.platform ? (
        <p className="board-sub board-platform">
          {card.platform ? `Platform ${card.platform}` : 'Platform not listed, check the board'}
        </p>
      ) : null}
      {card.station ? (
        <p className="board-sub clip" title={card.station}>At {card.station}</p>
      ) : null}
      {card.from && card.kind !== 'platform' && (
        <>
          <p className="board-sub clip" title={card.from}>Get on at <b>{card.from}</b>{card.walk ? ` (${card.walk} min walk)` : ''}</p>
          {card.towards && <p className="board-sub dim clip" title={card.towards}>Going towards {card.towards}</p>}
        </>
      )}
      <p className="board-sub dim">
        {card.nextAt ? `Next one at ${card.nextAt}` : card.next != null ? `Next one in ${Math.max(1, Math.round(left(card.next, elapsed)))} min` : ''}
        {card.fare != null ? `${card.next != null ? ' · ' : ''}About ₹${card.fare}` : ''}
      </p>
      <Sched later={card.at} />
      {ta}
    </Board>
  );
});

export default RouteBoard;
