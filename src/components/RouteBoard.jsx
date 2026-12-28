import React, { forwardRef } from 'react';
import { roundMin } from '../lib/reply.js';
import { fareText } from '../lib/fares.js';
import { strings } from '../lib/i18n.jsx';
import { Badge, Ends } from './Vehicle.jsx';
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
// The big route mark: a solid badge in the colour of the bus, train or metro line.
const RouteId = ({ v, t }) => <Badge v={v} t={t} className="board-route" />;

// The clock time next to the countdown, so nobody mistakes a countdown for live tracking.
const When = ({ card, t }) => (card.depAt ? <p className="board-sub board-when">{t.schedAt(card.depAt, card.arriveAt)}</p> : null);
// Time and money for the whole trip, on one line, in the same form as the other ways below it.
const Cost = ({ card, elapsed, t }) => (card.cost || card.tag ? (
  <p className={`board-cost${card.asked === 'fare' ? ' board-cost-lead' : ''}`}>
    {card.kind !== 'plan' && card.total ? <span>{t.totalMin(Math.max(1, roundMin(card.total - (card.at ? 0 : elapsed))))}</span> : null}
    {card.cost && <b>{fareText(card.cost)}</b>}
    {card.tag && <span className="tag">{t.tag[card.tag]}</span>}
  </p>
) : null);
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

  if (card.kind === 'line') return (
    <Board ref={ref} className={`board board-${card.mode}`} onReplay={onReplay} t={t}>
      <div className="board-top"><span className="board-kicker">{t.mode[card.mode]}</span><span className="board-dest">{t.stopCount(card.count, card.mode)}</span></div>
      <div className="board-main"><RouteId v={card} t={t} /></div>
      <p className="board-sub"><b>{pn(card.from)}</b> – <b>{pn(card.to)}</b></p>
      {card.first && <p className="board-sub dim">{t.firstLast(card.first, card.last)}</p>}
      <Sched t={t} stale={stale} />
    </Board>
  );

  if (card.kind === 'night') return (
    <Board ref={ref} className="board board-none" onReplay={onReplay} t={t}>
      <div className="board-top"><span className="board-kicker">{t.notRunning}</span>{dest}</div>
      {card.first ? (
        <>
          <div className="board-main">
            <RouteId v={card.first} t={t} />
            <span className="board-min board-time">{card.first.at}</span>
          </div>
          <Ends v={card.first} t={t} pn={pn} className="board-ends" />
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
        <RouteId v={card} t={t} />
        <span className="board-min board-time">{card.at}</span>
      </div>
      <Ends v={card} t={t} pn={pn} className="board-ends" />
      <p className="board-sub">{card.gone ? t.alreadyLeft : t.leavesIn(Math.max(1, Math.round(left(card.wait, elapsed))))}</p>
      <p className="board-sub clip" title={card.from}>{t.fromAt(pn(card.from))}</p>
      <Sched t={t} stale={stale} />
    </Board>
  );

  if (card.kind === 'fare') return (
    <Board ref={ref} className={`board board-${card.mode}`} onReplay={onReplay} t={t}>
      <div className="board-top"><ModeTag mode={card.mode} t={t} />{dest}</div>
      <div className="board-main"><span className="board-min">{fareText(card.cost)}<small> {t.fareWord}</small></span></div>
      <p className="board-sub clip" title={card.from}>{t.fareFrom(pn(card.from))}</p>
      {card.km ? <p className="board-sub dim">{t.nearestMetro(card.km)}</p> : null}
      <p className="board-sched">{card.mode === 'metro' && !card.changes ? t.fareNote : t.fareFoot(true)}</p>
    </Board>
  );

  if (card.kind === 'plan') return (
    <Board ref={ref} className="board" onReplay={onReplay} t={t}>
      {card.note && <p className="board-note">{t.note(card.note)}</p>}
      <div className="board-top">
        <span className="board-kicker">{t.changes(card.changes)}</span>
        {dest}
      </div>
      {/* They asked the price, so the price comes first. */}
      {card.asked === 'fare' && <Cost card={card} elapsed={elapsed} t={t} />}
      <div className="board-main">
        <span className="board-min">{roundMin(card.at ? card.total : card.total - elapsed)}<small> {t.minTrip}</small></span>
      </div>
      <p className="board-sub">{card.at ? t.leavesAt(card.at) : card.wait - elapsed < GONE ? t.gone : t.leavesAbout(Math.max(1, Math.round(left(card.wait, elapsed))))}</p>
      <When card={card} t={t} />
      {card.asked !== 'fare' && <Cost card={card} elapsed={elapsed} t={t} />}
      <ol className="legs">
        {card.legs.map((l, i) => {
          const first = i === card.legs.findIndex(x => x.mode !== 'walk');
          return (
            <li key={i}>
              {l.mode === 'walk' && <ModeTag mode="walk" t={t} iconOnly />}
              {l.mode === 'walk'
                ? <span className="leg-text"><span className="clip" title={l.to}>{t.walkTo(l.minutes, pn(l.to))}</span></span>
                : <span className="leg-text">
                    <b className="leg-take">{(first ? t.takeB : t.changeB)(<Badge v={l} t={t} />)}</b>
                    <Ends v={l} t={t} pn={pn} />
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
        : card.noStation ? t.noStation(t.mode[card.switched], to) : t.noDirect(t.mode[card.switched] || card.switched)}</p>}
      {card.note && <p className="board-note">{t.note(card.note)}</p>}
      <div className="board-top">
        <span className="board-kicker">{t.mode[card.mode]}</span>
        {dest}
      </div>
      {/* They asked the price, so the price comes first. */}
      {card.asked === 'fare' && <Cost card={card} elapsed={elapsed} t={t} />}
      <div className="board-main">
        <RouteId v={card} t={t} />
        {card.at ? <span className="board-min board-time">{card.at}</span> : <Minutes value={card.wait - elapsed} t={t} />}
      </div>
      <Ends v={card} t={t} pn={pn} className="board-ends" />
      <When card={card} t={t} />
      {card.kind === 'platform' || card.platform ? (
        <p className="board-sub board-platform">{card.platform ? t.platform(card.platform) : t.platformMissing}</p>
      ) : null}
      {card.station ? <p className="board-sub clip" title={card.station}>{t.atStation(pn(card.station))}</p> : null}
      {card.from && card.kind !== 'platform' && (
        <>
          <p className="board-sub clip" title={card.from}>{t.getOnB(pn(card.from))}{card.walk ? t.walkMin(card.walk) : ''}</p>
        </>
      )}
      {next && <p className="board-sub dim">{next}</p>}
      {card.asked !== 'fare' && <Cost card={card} elapsed={elapsed} t={t} />}
      <Sched t={t} stale={stale} />
    </Board>
  );
});

export default RouteBoard;
