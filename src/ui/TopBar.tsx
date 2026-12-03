import { useEffect, useRef } from 'react';
import type { Engine } from '../engine';
import { PHASES, marketMult, marketEvent, FRANCHISE_BONUS } from '../sim/defs';
import { fmtInt, fmtNum, fmtPct, formatMoney } from './format';
import { IconCoin, IconBanana, IconGauge, IconBolt, IconChart, IconMenu, IconUsers, IconGear, IconWalk, IconMap, IconTrophy, IconHelp } from './Icons';
import { GOALS, SCENARIOS, STAGES } from '../sim/defs';

export function TopBar({ engine, onStats, onMenu, onFriends, onSettings, onRoom, onGoals, onHelp, onRobots, onResearch, onAnalysis, onEconomy, onCloud }: { engine: Engine; onStats: () => void; onMenu: () => void; onFriends: () => void; onSettings: () => void; onRoom: () => void; onGoals: () => void; onHelp: () => void; onRobots: () => void; onResearch: () => void; onAnalysis: () => void; onEconomy: () => void; onCloud: () => void }) {
  const sim = engine.sim;
  const goalsDone = GOALS.filter((_, i) => ((sim.stats.goals ?? 0) & (1 << i)) !== 0).length;
  const r = sim.rates();
  const progress = sim.stats.sold / sim.total;
  // Höhe der Leiste merken: Hinweise, Mitspieler-Anzeige und Meldungen sitzen immer direkt darunter (auch bei zwei Zeilen am Handy)
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const set = () => document.documentElement.style.setProperty('--topbar-h', Math.ceil(el.getBoundingClientRect().bottom) + 'px');
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <header className="topbar" ref={bar}>
      <div className="brand">
        <svg width="26" height="26" viewBox="0 0 64 64" aria-hidden><path d="M8 38 Q30 60 56 20 Q51 15 46 20 Q34 44 10 32 Z" fill="#ffd21f" stroke="#a07800" strokeWidth="3" /></svg>
        <div>
          <b>Banana Mountain</b>
          <small>{PHASES[sim.phase()]}</small>
        </div>
      </div>
      <div className="chips">
        <div className="chip money" title="Kontostand"><IconCoin /><span>{formatMoney(sim.money)}</span></div>
        <div className="chip" title="Verbleibende Bananen im Haufen"><IconBanana /><span>{fmtInt(sim.pileRemaining)}</span></div>
        <div className="chip" title="Einnahmen pro Sekunde"><IconChart /><span>{formatMoney(r.income)}/s</span></div>
        {(
          <div className={'chip' + (sim.power.factor < 1 ? ' warn' : '')} title={`Strom: Verbrauch / Erzeugung – bei Mangel arbeiten alle Maschinen langsamer. Überschuss wird verkauft (nachts weniger)${sim.powerIncome > 0 ? ` (jetzt +${formatMoney(sim.powerIncome)}/s)` : ''}.`}>
            <span className="emoji-ico">⚡</span><span>{`${fmtInt(sim.power.demand)} / ${fmtInt(sim.power.supply)} kW`}{sim.batteryCap > 0 ? ` · 🔋 ${Math.round(((sim.stats.battery ?? 0) / sim.batteryCap) * 100)} %${sim.batteryFlow > 0.05 ? ' ⬆ lädt' : sim.batteryFlow < -0.05 ? ' ⬇ entlädt' : ''}` : ''}{sim.powerIncome > 0.05 ? ` · +${formatMoney(sim.powerIncome)}/s` : ''}</span>
          </div>
        )}
        {<button className={'chip' + (sim.stats.skillGate && sim.skillPoints > 0 ? ' money' : '')} title="Level & Skilltree: jedes Level bringt 3 Skillpunkte, das erste schon nach 150 verkauften Bananen" onClick={() => { engine.skillsOpen = true; engine.emit(); }}><span className="emoji-ico">🌳</span><span>{`Lv ${sim.playerLevel} · ${sim.skillPoints} SP`}</span></button>}
        {sim.stats.ct && (() => {
          const c = sim.stats.ct!, left = Math.max(0, Math.round(c.end - sim.stats.time));
          return <div className="chip" title="Lieferauftrag: liefere die Menge dieses Produkts aus deiner Fabrik an die Verkaufsstände, bevor die Zeit abläuft."><span className="emoji-ico">📦</span><span>{`${STAGES[c.s].name} ${c.got}/${c.need} · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · +${formatMoney(c.reward)}`}</span></div>;
        })()}
        {!!sim.stats.franchise && <div className="chip" title="Franchise: dauerhafter Bonus aus gewonnenen Partien"><span className="emoji-ico">🏪</span><span>{`Franchise ${sim.stats.franchise} (+${Math.round(sim.stats.franchise * FRANCHISE_BONUS * 100)} %)`}</span></div>}
        {sim.stats.scn && (() => {
          const d = SCENARIOS.find((x) => x.id === sim.stats.scn!.id)!, st = sim.stats.scn!.state;
          const left = Math.max(0, d.limit - sim.stats.time), pct = Math.min(100, Math.round(sim.scenarioValue() / d.target * 100));
          return <div className={'chip' + (st === 2 ? ' warn' : st === 1 ? ' money' : '')} title={d.desc}><span className="emoji-ico">🎯</span><span>{st === 1 ? `${d.name}: geschafft!` : st === 2 ? `${d.name}: gescheitert` : `${d.name} · ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} · ${pct} %`}</span></div>;
        })()}
        <div className="chip" title="Marktpreis: schwankt, alle Verkäufe zählen mit diesem Faktor">
          <span className="emoji-ico">{marketEvent(sim.tick) ? (marketEvent(sim.tick)!.kind === 'hype' ? '🔥' : '📉') : marketMult(sim.tick) >= 1 ? '📈' : '📉'}</span><span>{`Markt ${marketMult(sim.tick) >= 1 ? '+' : ''}${Math.round((marketMult(sim.tick) - 1) * 100)} %`}</span>
        </div>
      </div>
      <div className="top-actions">
        {engine.settings.showFps && <span className="fps">{engine.fps} FPS · {engine.r?.drawCalls ?? 0} DC</span>}
        <button className={'icon-btn view-btn' + (engine.view === 'walk' ? ' walk' : '')} onClick={() => engine.toggleView()} title="Ansicht wechseln (V)">
          {engine.view === 'walk' ? <><IconMap /><span className="hide-sm">Bau-Ansicht</span></> : <><IconWalk /><span className="hide-sm">Laufen</span></>}
        </button>
        {(import.meta.env.VITE_SOLO === '1' || engine.roomMode) && (
          <button className={'icon-btn' + (engine.roomMode ? ' live' : '')} onClick={onRoom} title="Mehrspieler">
            <IconUsers /><span className="hide-sm">Mehrspieler</span>
            {!engine.roomMode && engine.roomGames.length > 0 && <em className="badge">{engine.roomGames.length}</em>}
          </button>
        )}
        {import.meta.env.VITE_SOLO === '1' && (
          <button className={'icon-btn' + (engine.cloudReady ? ' live' : '')} onClick={onCloud} title="Konto & Freunde (Claude-Konto)">
            <IconUsers /><span className="hide-sm">{engine.cloudReady ? 'Freunde' : 'Konto'}</span>
          </button>
        )}
        {engine.mode !== 'offline' && !engine.roomMode && (
          <button className="icon-btn" onClick={onFriends} title="Freunde">
            <IconUsers /><span className="hide-sm">Freunde</span>
            {engine.net.friends.filter((f) => f.status === 'incoming').length > 0 && <em className="badge">{engine.net.friends.filter((f) => f.status === 'incoming').length}</em>}
          </button>
        )}
        <button className="icon-btn" onClick={onRobots} title="Roboter-Zentrale (Drohnen & Manager)"><span className="emoji-ico">🤖</span><span className="hide-sm">{engine.sim.drones.length || ''}</span></button>
        <button className="icon-btn" onClick={onEconomy} title="Wirtschaft: Zutaten-Shop, Produktionskette, Flughafen & Reaktor"><span className="emoji-ico">🛒</span><span className="hide-sm">Shop</span></button>
        <button className="icon-btn" onClick={onAnalysis} title="Fabrik-Analyse: wo stockt es?"><span className="emoji-ico">📊</span></button>
        <button className="icon-btn" onClick={onResearch} title="Forschung"><span className="emoji-ico">🔬</span><span className="hide-sm">{Object.values(engine.sim.research).reduce((a, b) => a + b, 0) || ''}</span></button>
        <button className="icon-btn" onClick={onGoals} title="Aufgaben"><IconTrophy /><span className="hide-sm">{goalsDone}/{GOALS.length}</span></button>
        <button className="icon-btn" onClick={onStats} title="Statistik"><IconChart /><span className="hide-sm">Statistik</span></button>
        <button className="icon-btn" onClick={onHelp} title="Steuerung & Hilfe (H)"><IconHelp /></button>
        <button className="icon-btn" onClick={onSettings} title="Einstellungen"><IconGear /></button>
        <button className="icon-btn" onClick={onMenu} title="Menü"><IconMenu /><span className="hide-sm">Menü</span></button>
      </div>
    </header>
  );
}
