import React from 'react';
import { clock, rideOn, stopLabel } from '../lib/network.js';
import { step, legNow, progress, walkInfo, ridesHere, reachAt, rideStops, tripClock } from '../lib/journey.js';
import { navStrings, dist, vehicleName } from '../lib/navtext.js';
import { ModeIcon3D } from './Icon.jsx';
import Icon from './Icon.jsx';
import AudioToggle, { HearAgain } from './AudioToggle.jsx';
import { Badge, Ends } from './Vehicle.jsx';
import { who } from '../lib/reply.js';
import { strings } from '../lib/i18n.jsx';

// The guided trip: one instruction at a time, one big number, one big button.
// Everything GPS does by itself can also be tapped, so it works with location off.
export default function JourneyView({ audio, onAudio, net, j, now: clockNow, gps, lang, pn, onAct, onReplan, onEnd, onReplay, notice, nextTrip }) {
  const n = navStrings(lang), now = tripClock(j, clockNow);
  const s = step(j), l = legNow(j);
  const name = g => pn(stopLabel(net, g, true));
  const fixed = j.fixAt != null && now - j.fixAt <= 1.5;
  const reach = reachAt(net, j, clockNow);
  const veh = x => vehicleName(net, x, lang, pn);
  const button = l => (l.mode === 'bus' ? n.onBus(l.label) : l.mode === 'metro' ? n.onMetro : n.onTrain);

  const t = strings(lang), id = x => ({ mode: x.mode, id: x.label, ...who(net, rideOn(net.patterns[x.pi], x.i, x.j)) });
  const riding = l && s.type !== 'walk' ? id(l) : null;

  let kicker, icon, title, number = null, unit = '', subs = [], primary = null, extra = null, more = [], alarm = false;

  if (s.type === 'walk') {
    const w = walkInfo(net, j, now), to = s.place ? pn(j.to.name) : name(s.g);
    const nl = s.place ? null : j.legs[j.steps.slice(j.at).find(x => x.leg != null)?.leg];
    const station = !s.place && net.stops[s.g].mode !== 'bus';
    kicker = n.walk; icon = 'walk'; title = n.walkTo(to);
    if (w.m != null) { number = dist(w.m); unit = n.away; }
    if (nl) subs.push(n.takeAt(veh(nl).replace(/^The /, 'the ').replace(/^Bus /, 'bus '), clock(nl.dep)));
    if (j.far && w.m != null) { subs = [n.far(dist(w.m))]; primary = { text: n.fromHere, icon: 'locate', on: onReplan }; }
    else primary = { text: s.place ? n.imHere : station ? n.atStation : n.atStop, icon: 'check', on: () => onAct('next') };
    // Street-by-street walking is handed to the phone's map app. No key, and only the stop is sent.
    extra = (
      <a className="btn ghost" target="_blank" rel="noreferrer"
        href={`https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${w.lat.toFixed(5)},${w.lng.toFixed(5)}`}>
        <Icon name="map" />{n.map}
      </a>
    );
  } else if (s.type === 'wait') {
    const p = net.patterns[l.pi], left = Math.round(l.dep - now), plat = p.p?.[l.i];
    const others = l.mode === 'bus' ? ridesHere(net, j, now).filter(o => o.p.label !== l.label).slice(0, 4) : [];
    kicker = n.wait; icon = l.mode; title = `${n.waitFor}: ${veh(l).replace(/^The /, '')}`;
    if (j.none) subs.push(n.none);
    else {
      if (left <= 0) number = n.dueNow; else { number = left; unit = n.inMin; }
      if (plat) subs.push(n.platform(plat));
      subs.push(n.dueAt(clock(l.dep)));
    }
    subs.push({ dim: l.mode === 'bus' ? n.checkSide : n.checkBoard });
    primary = j.none ? { text: n.find, icon: 'sync', on: onReplan } : { text: button(l), icon: 'check', on: () => onAct('board') };
    if (others.length) extra = (
      <div className="nav-also">
        <p>{n.alsoGoes}</p>
        <div className="nav-chips">
          {others.map(o => (
            <button key={o.p.label} className="chip" onClick={() => onAct('board', o)} aria-label={`${n.onBus(o.p.label)}, ${clock(o.dep)}`}>
              <Badge v={{ mode: 'bus', id: o.p.label }} t={t} /> <span className="dim">{clock(o.dep)}</span>
            </button>
          ))}
        </div>
      </div>
    );
    if (!j.none) more.push({ text: n.notCome, icon: 'sync', on: () => onReplan({ skip: true }) });
  } else if (s.type === 'ride') {
    const g = progress(net, j, now), p = net.patterns[l.pi];
    kicker = `${n.ride} · ${veh(l).replace(/^The /, '')}`; icon = l.mode;
    if (j.passed || j.lost) {
      alarm = true; title = j.passed ? n.passed : n.lost; subs.push(j.passed ? n.passedSub : n.lostSub);
      primary = { text: n.find, icon: 'sync', on: onReplan };
      if (!j.passed) more.push({ text: n.gotDown, icon: 'check', on: () => onAct('next') });
    } else if (j.getOff != null) {
      alarm = true; title = n.here; subs.push(<b>{name(l.to)}</b>, n.whenStops);
      primary = { text: n.gotDown, icon: 'check', on: () => onAct('next') };
    } else {
      title = `${n.getDownAt} ${name(l.to)}`; number = g.left; unit = n.stopsLeft(g.left);
      subs.push(g.left <= 1 ? <b>{n.yourStop}</b> : n.nextStop(name(p.s[g.next])));
      if (g.left <= 1 || !g.live) primary = { text: n.gotDown, icon: 'check', on: () => onAct('next') };
      more.push({ text: n.find, icon: 'sync', on: onReplan });
    }
    const list = rideStops(net, l);
    extra = (
      <details className="others nav-stops">
        <summary>{n.stops(list.length)}</summary>
        <p className="hint">{n.tapStop}</p>
        <ol>
          {list.map(x => (
            <li key={x.k} className={x.k < g.k ? 'past' : x.k === g.k ? 'at' : ''}>
              <button onClick={() => onAct('here', x.k)} aria-current={x.k === g.k ? 'step' : undefined}>
                <span className="clip">{pn(x.name)}</span>
                {x.k === g.k ? <small>{n.youAre}</small> : x.k === l.j ? <small>{n.yours}</small> : null}
              </button>
            </li>
          ))}
        </ol>
      </details>
    );
  } else {
    kicker = n.guideTo(pn(j.to.name)); icon = null; title = j.passed ? n.passed : n.done; alarm = Boolean(j.passed);
    subs.push(j.passed ? n.passedSub : <b>{pn(j.to.name)}</b>);
    primary = j.passed ? { text: n.find, icon: 'sync', on: onReplan } : { text: n.finish, icon: 'check', on: onEnd };
    if (!j.passed && nextTrip) extra = <button className="wide-btn next-stop" onClick={nextTrip.on}><span>{nextTrip.text}</span></button>;
  }

  // One mark for each part of the trip: walk, bus, train ... flag.
  const marks = j.steps.map((x, i) => ({ x, i })).filter(({ x }) => x.type !== 'wait');
  const at = marks.findIndex(({ x, i }) => i >= j.at || (x.type === 'ride' && i === j.at + 1));
  const gpsText = s.type === 'done' ? null : gps === 'denied' || gps === 'none' && !fixed ? n.gpsOff : fixed ? n.gpsOn : j.fixAt == null ? n.gpsWait : n.gpsLost;

  return (
    <section className="nav" aria-label={n.guideTo(pn(j.to.name))}>
      <div className="nav-head">
        <h1 className="clip">{n.guideTo(pn(j.to.name))}</h1>
        {reach != null && <span>{n.reach(clock(reach))}</span>}
      </div>
      <div className="nav-marks" role="img" aria-label={n.stepOf(at + 1, marks.length)}>
        {marks.map(({ x, i }, m) => (
          <React.Fragment key={i}>
            {m > 0 && <i className={m <= at ? 'past' : ''} />}
            <span className={m === at ? 'on' : m < at ? 'past' : ''}>
              {x.type === 'done' ? <Icon name="flag" /> : <ModeIcon3D mode={x.type === 'walk' ? 'walk' : j.legs[x.leg].mode} />}
            </span>
          </React.Fragment>
        ))}
      </div>

      <div className={`board nav-card${alarm ? ' nav-alarm' : ''}`} onClick={audio ? onReplay : undefined}>
        <AudioToggle on={audio} onToggle={onAudio} t={t} />
        <p className="nav-kicker">{icon && <ModeIcon3D mode={icon} />}{kicker}</p>
        {riding && <p className="nav-veh"><Badge v={riding} t={t} /><Ends v={riding} t={t} pn={pn} /></p>}
        {riding?.stay && <p className="board-sub dim">{t.stayOn}</p>}
        <h2 className="nav-title">{title}</h2>
        {number != null && <p className={`nav-number${String(number).length > 7 ? ' long' : ''}`}>{number}{unit && <small> {unit}</small>}</p>}
        {subs.map((x, i) => <p key={i} className={`board-sub${x?.dim ? ' dim' : ''}`}>{x?.dim ?? x}</p>)}
        {audio && <HearAgain onReplay={onReplay} t={t} />}
      </div>
      {notice && <p className="error" role="alert">{notice}</p>}

      {primary && <button className="wide-btn primary nav-main" onClick={() => primary.on()}><Icon name={primary.icon} />{primary.text}</button>}
      {extra}
      {(more.length > 0 || (j.at > 0 && s.type !== 'done')) && (
        <div className="nav-more">
          {more.map(b => <button key={b.text} className="btn ghost" onClick={() => b.on()}><Icon name={b.icon} />{b.text}</button>)}
          {j.at > 0 && s.type !== 'done' && <button className="btn ghost" onClick={() => onAct('back')}><Icon name="undo" />{n.back}</button>}
        </div>
      )}
      {!audio && s.type !== 'done' && <p className="nav-gps" role="status">{t.audioOffTrip}</p>}
      {gpsText && <p className={`nav-gps${fixed ? ' on' : ''}`} role="status">{gpsText}</p>}
      {s.type !== 'done' && <p className="nav-keep">{n.keepOpen} {n.privacy}</p>}
    </section>
  );
}
