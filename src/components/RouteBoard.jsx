import React, { forwardRef } from 'react';
import { roundMin } from '../lib/reply.js';
import { strings } from '../lib/i18n.jsx';
import Icon, { ModeIcon3D } from './Icon.jsx';

// t: screen strings for the chosen language (lib/i18n.jsx). pn: area names in that language.
export function ModeTag({ mode, t = strings('en'), iconOnly = false }) {
  return (
    <span className={`mode mode-${mode}`} role={iconOnly || t.compact ? 'img' : undefined} aria-label={iconOnly || t.compact ? t.mode[mode] : undefined}>
      <ModeIcon3D mode={mode} />
      {!(iconOnly || t.compact) && t.mode[mode]}
    </span>
  );
}

export { ModeIcon3D as ModeIcon };

// Minutes left, counted down live from when the answer arrived. These are timetable times, so the
// board never says a bare "Now" (that reads as live tracking); it says "Due now".
const left = (wait, elapsed) => Math.max(0, wait - elapsed);
// Past its time by this many minutes: stop saying "Due now" and offer the next one.
export const GONE = -1.5;
function Minutes({ value, t }) {
  const m = Math.round(value);
  if (value < GONE) return <span className="board-min board-due-long">{t.gone}</span>;
  if (m <= 0) return <span className={`board-min${t.due.length > 4 ? ' board-due-long' : ''}`}>{t.due}</span>;
  return <span className="board-min">{m}<small> {t.min}</small></span>;
}
// The big route mark: a bus number, a metro line colour, or for a suburban train the place it is
// going to (riders read the destination, not the operator's code). Names get a smaller size.
function RouteId({ mode, id, t, pn }) {
  const shown = t.line(pn(String(id)));
  const label = mode === 'metro' ? `${id} Line` : mode === 'train' ? t.trainTo(shown) : `Route ${id}`;
  return (
    <span className={`board-route line-${String(id).toLowerCase().replace(/[^a-z]+/g, '-')}${shown.length > 4 ? ' board-route-name' : ''}`}
      aria-label={label}>{shown}</span>
  );
}

// The clock time next to the countdown, so nobody mistakes a countdown for live tracking.
const When = ({ card, t }) => (card.depAt ? <p className="board-sub board-when">{t.schedAt(card.depAt, card.arriveAt)}</p> : null);
const Sched = ({ t, stale }) => <p className="board-sched">{stale ? t.stale(stale) : t.sched}</p>;

// The board is plain content, so screen readers read the route, time and stop. Tapping anywhere on
// it still replays the answer (one hand is often holding a bag or a child); the real control for
// keyboard and screen-reader users is the "Hear again" button. Focus moves here on a new answer.
const Board = forwardRef(function Board({ className, onReplay, t, children }, ref) {
  return (
    <section className={className} ref={ref} tabIndex={-1} aria-label={t.answer} onClick={onReplay}>
      {children}
      {onReplay && (
        <button type="button" className="board-replay" aria-label={t.hearAgain}
          onClick={e => { e.stopPropagation(); onReplay(); }}>
          <Icon name="volume" />
        </button>
      )}
    </section>
  );
});

const RouteBoard = forwardRef(function RouteBoard({ card, elapsed, onReplay, stale = 0, t = strings('en'), pn = n => n }, ref) {
  if (!card) return null;
  const to = pn(card.to);
  const dest = <span className="board-dest clip" title={t.toPlace(to)}>{t.toPlace(to)}</span>;

  if (card.kind === 'help') return (
    <section className="panel help" ref={ref} tabIndex={-1}>
      <p className="panel-title">{t.youCanAsk}</p>
      <ul>{t.helpList.map(q => <li key={q}>{q}</li>)}</ul>
      <p className="hint">{t.helpHint}</p>
    </section>
  );

  if (card.kind === 'none') return (
    <Board ref={ref} className="board board-none" onReplay={onReplay} t={t}>
      <p className="board-headline">{t.nothingTo(to)}</p>
      <p className="board-sub">{t.nothingTry(to)}</p>
    </Board>
  );

  if (card.kind === 'night') return (
    <Board ref={ref} className="board board-none" onReplay={onReplay} t={t}>
      <div className="board-top"><span className="board-kicker">{t.notRunning}</span>{dest}</div>
      {card.first ? (
        <>
          <div className="board-main">
            <RouteId mode={card.first.mode} id={card.first.id} t={t} pn={pn} />
            <span className="board-min board-time">{card.first.at}</span>
          </div>
          <p className="board-sub">{t.firstMode(t.mode[card.first.mode], card.first.tomorrow)}</p>
          <p className="board-sub clip" title={card.first.from}>{t.fromAt(pn(card.first.from))}</p>
        </>
      ) : <p className="board-headline">{t.noneBeforeMorning}</p>}
    </Board>
  );

  if (card.kind === 'last') return (
    <Board ref={ref} className={`board board-${card.mode}`} onReplay={onReplay} t={t}>
      <div className="board-top">
        <span className="board-kicker">{t.lastToday(t.mode[card.mode])}</span>
        {dest}
      </div>
      <div className="board-main">
        <RouteId mode={card.mode} id={card.id} t={t} pn={pn} />
        <span className="board-min board-time">{card.at}</span>
      </div>
      <p className="board-sub">{card.gone ? t.alreadyLeft : t.leavesIn(Math.max(1, Math.round(left(card.wait, elapsed))))}</p>
      <p className="board-sub clip" title={card.from}>{t.fromAt(pn(card.from))}</p>
      <Sched t={t} stale={stale} />
    </Board>
  );

  if (card.kind === 'fare') return (
    <Board ref={ref} className={`board board-${card.mode}`} onReplay={onReplay} t={t}>
      <div className="board-top"><ModeTag mode={card.mode} t={t} />{dest}</div>
      <div className="board-main"><span className="board-min">₹{card.fare}<small> {t.fareWord}</small></span></div>
      <p className="board-sub clip" title={card.from}>{t.fareFrom(pn(card.from))}</p>
      <p className="board-sub dim">{t.nearestMetro(card.km)}</p>
      <p className="board-sched">{t.fareNote}</p>
    </Board>
  );

  if (card.kind === 'plan') return (
    <Board ref={ref} className="board" onReplay={onReplay} t={t}>
      {card.note && <p className="board-note">{t.note(card.note)}</p>}
      <div className="board-top">
        <span className="board-kicker">{t.changes(card.changes)}</span>
        {dest}
      </div>
      <div className="board-main">
        <span className="board-min">{roundMin(card.at ? card.total : card.total - elapsed)}<small> {t.minTrip}</small></span>
      </div>
      <p className="board-sub">{card.at ? t.leavesAt(card.at) : card.wait - elapsed < GONE ? t.gone : t.leavesAbout(Math.max(1, Math.round(left(card.wait, elapsed))))}</p>
      <When card={card} t={t} />
      <ol className="legs">
        {card.legs.map((l, i) => {
          const first = i === card.legs.findIndex(x => x.mode !== 'walk');
          const what = t.what(l.mode, pn(l.id));
          return (
            <li key={i}>
              <ModeTag mode={l.mode} t={t} iconOnly />
              {l.mode === 'walk'
                ? <span className="leg-text"><span className="clip" title={l.to}>{t.walkTo(l.minutes, pn(l.to))}</span></span>
                : <span className="leg-text">
                    <b>{first ? t.take(what) : t.changeTo(what)}</b>
                    {l.platform ? <span className="leg-off">{t.platform(l.platform)}</span> : null}
                    <span className="leg-off clip" title={l.from}>{t.getOn(pn(l.from))}</span>
                    <span className="leg-off clip" title={l.to}>{t.getOff(pn(l.to))}</span>
                  </span>}
            </li>
          );
        })}
      </ol>
      <Sched t={t} stale={stale} />
    </Board>
  );

  // next | platform
  const next = card.nextAt ? t.nextAt(card.nextAt) : card.next != null ? t.nextIn(Math.max(1, Math.round(left(card.next, elapsed)))) : '';
  return (
    <Board ref={ref} className={`board board-${card.mode}`} onReplay={onReplay} t={t}>
      {card.switched && <p className="board-note">{card.faster
        ? t.fasterThan(t.mode[card.mode], t.mode[card.switched] || card.switched, card.faster)
        : t.noDirect(t.mode[card.switched] || card.switched)}</p>}
      {card.note && <p className="board-note">{t.note(card.note)}</p>}
      <div className="board-top">
        <ModeTag mode={card.mode} t={t} />
        {dest}
      </div>
      <div className="board-main">
        <RouteId mode={card.mode} id={card.id} t={t} pn={pn} />
        {card.at ? <span className="board-min board-time">{card.at}</span> : <Minutes value={card.wait - elapsed} t={t} />}
      </div>
      <When card={card} t={t} />
      {card.kind === 'platform' || card.platform ? (
        <p className="board-sub board-platform">{card.platform ? t.platform(card.platform) : t.platformMissing}</p>
      ) : null}
      {card.station ? <p className="board-sub clip" title={card.station}>{t.atStation(pn(card.station))}</p> : null}
      {card.from && card.kind !== 'platform' && (
        <>
          <p className="board-sub clip" title={card.from}>{t.getOnB(pn(card.from))}{card.walk ? t.walkMin(card.walk) : ''}</p>
          {card.towards && card.mode !== 'train' && <p className="board-sub dim clip" title={card.towards}>{t.goingTowards(pn(card.towards))}</p>}
        </>
      )}
      <p className="board-sub dim">
        {next}{card.fare != null ? `${next ? ' · ' : ''}${t.aboutFare(card.fare)}` : ''}
      </p>
      <Sched t={t} stale={stale} />
    </Board>
  );
});

export default RouteBoard;
