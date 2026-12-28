import React from 'react';
import { ModeTag } from './RouteBoard.jsx';
import { fareText } from '../lib/fares.js';
import { Badge, Ends } from './Vehicle.jsx';
import { who } from '../lib/reply.js';
import { clock, stopLabel } from '../lib/network.js';

// The other ways to make this trip: when each arrives, how long it takes and what it costs.
// Tap one to make it the answer.
export function OtherWays({ options, elapsed, onPick, t, pn }) {
  return (
    <section className="others">
      <h2>{t.otherWays(options.length)}</h2>
      {options.map(o => {
        const legs = o.legs || [{ mode: o.mode, id: o.id }];
        const body = (
          <>
            <span className="other-top">
              <span className="other-legs">
                {legs.map((l, k) => (
                  <span className="other-leg" key={k}>
                    <ModeTag mode={l.mode} t={t} iconOnly />
                    <span className="other-veh"><Badge v={l} t={t} /><Ends v={l} t={t} pn={pn} /></span>
                  </span>
                ))}
              </span>
              {o.cost && <b className="other-cost">{fareText(o.cost)}</b>}
            </span>
            <span className="other-when dim">
              {o.tag && <span className="tag">{t.tag[o.tag]}</span>}
<span>{[t.totalMin(Math.max(1, Math.round(o.total - (o.at ? 0 : elapsed)))), o.at ? t.leavesAt(o.at).toLowerCase() : t.leavesIn(Math.max(1, Math.round(o.wait - elapsed))).toLowerCase(), t.arrives(o.arriveAt)].join(' · ')}</span>
            </span>
          </>
        );
        return o.n
          ? <button type="button" className="other" key={o.n} onClick={() => onPick(o.n)}>{body}</button>
          : <div className="other" key={o.id}>{body}</div>;
      })}
    </section>
  );
}

// Every stop of each ride, with the part you travel marked. A suburban train also shows its number
// and where it starts and ends, as on the station board.
export function AllStops({ net, rides, t, pn }) {
  return rides.map((r, n) => {
    const p = net.patterns[r.pi];
    const whole = r.dep == null;
    const at = k => (whole ? null : clock(r.dep - p.o[r.i] + p.o[k]));
    const v = { mode: p.mode, id: p.label, ...who(net, p) };
    return (
      <details className="stops" key={n}>
        <summary>
          <span className="stops-head">
            <span className="stops-veh"><Badge v={v} t={t} /><b>{t.allStops(p.s.length, p.mode)}</b></span>
            <Ends v={v} t={t} pn={pn} />
          </span>
        </summary>
        <ol tabIndex={0} aria-label={t.allStops(p.s.length, p.mode)}>
          {p.s.map((g, k) => {
            const mine = !whole && k >= r.i && k <= r.j, end = !whole && (k === r.i || k === r.j);
            return (
              <li key={k} className={`${mine ? 'mine' : ''}${end ? ' end' : ''}`}>
                <span className="stop-name">{pn(stopLabel(net, g))}{end && <span className="tag">{k === r.i ? t.stopOn : t.stopOff}</span>}</span>
                {at(k) && <span className="stop-time">{at(k)}</span>}
              </li>
            );
          })}
        </ol>
      </details>
    );
  });
}
