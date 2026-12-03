/*
 * Fabrik-Analyse: zeigt auf einen Blick, wo es stockt (Ausgang voll, keine Bananen, Strommangel).
 */
import type { Engine } from '../engine';
import { BUILDINGS, machineSpeed } from '../sim/defs';
import { Modal } from './Modals';
import { fmtInt, fmtNum, formatMoney } from './format';

const CATS: { id: string; name: string }[] = [
  { id: 'collector', name: 'Sammler' }, { id: 'machine', name: 'Maschinen' }, { id: 'sell', name: 'Verkauf' }, { id: 'storage', name: 'Lager' }, { id: 'logistic', name: 'Logistik' },
  { id: 'supply', name: 'Zutaten' }, { id: 'export', name: 'Flughafen' }, { id: 'power', name: 'Strom' }, { id: 'accu', name: 'Akku' },
];

export function AnalysisModal({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  const sim = engine.sim;
  const list = sim.buildingList().filter((b) => b.type !== 'base');
  const jump = (x: number, y: number) => { const r = engine.r; if (r) { engine.setView('build'); r.cam.follow = false; r.cam.tx = x; r.cam.tz = y; r.cam.dist = Math.min(r.cam.dist, 30); } onClose(); };
  const problems = list.filter((b) => b.status === 'blocked' || (b.status === 'idle' && BUILDINGS[b.type].category === 'collector')).slice(0, 12);
  const p = sim.power;
  const rates = sim.rates();
  // Ketten-Engpass: je Stufe Ist-Durchsatz gegen mögliche Leistung
  const stage = (cat: string, name: string) => {
    const L = list.filter((b) => BUILDINGS[b.type].category === cat && b.enabled);
    if (!L.length) return null;
    const cap = L.reduce((a, b) => a + (cat === 'sell' ? BUILDINGS[b.type].rate || 0 : machineSpeed(BUILDINGS[b.type], b.level) || (BUILDINGS[b.type].rate || 0)), 0);
    const act = L.reduce((a, b) => a + b.rate, 0);
    const blocked = L.filter((b) => b.status === 'blocked').length;
    return { name, n: L.length, cap, act, util: cap > 0 ? Math.min(1, act / cap) : 0, blocked };
  };
  const chain = [stage('collector', 'Sammler'), stage('machine', 'Maschinen'), stage('sell', 'Verkauf')].filter(Boolean) as NonNullable<ReturnType<typeof stage>>[];
  const verdict = (i: number) => {
    const c = chain[i], prev = chain[i - 1];
    if (c.blocked > 0 && (!chain[i + 1] || chain[i + 1].util < 0.9)) return { t: `${c.blocked}× Ausgang voll – danach ist zu wenig Platz/Kapazität`, bad: true };
    if (c.util > 0.9) return { t: 'ausgelastet – hier ist die Engstelle: mehr/stärkere davon bauen', bad: true };
    if (prev && c.util < 0.4 && prev.util > 0.6) return { t: 'bekommt zu wenig Zulauf – Bänder/Teiler davor prüfen', bad: true };
    if (c.util < 0.4) return { t: 'wenig ausgelastet (zu viel Kapazität oder zu wenig Nachschub)', bad: false };
    return { t: 'läuft rund', bad: false };
  };
  return (
    <Modal title="Fabrik-Analyse" onClose={onClose}>
      <div className="robots">
        <section className="robot-card">
          <div className="robot-head"><span className="robot-ico">📊</span><div><b>Auf einen Blick</b><small>{formatMoney(rates.income)}/s Einnahmen · {fmtInt(rates.sold)} Bananen/s verkauft</small></div></div>
          <table className="an-table"><tbody>
            {CATS.map((c) => {
              const L = list.filter((b) => BUILDINGS[b.type].category === c.id);
              if (!L.length) return null;
              const n = (s: string) => L.filter((b) => b.status === s).length;
              return <tr key={c.id}><td>{c.name}</td><td>{L.length}</td><td className="ok">{n('working')} arbeiten</td><td className={n('blocked') ? 'bad' : ''}>{n('blocked')} blockiert</td><td>{n('idle')} leer</td></tr>;
            })}
          </tbody></table>
        </section>
        {chain.length > 0 && <section className="robot-card">
          <div className="robot-head"><span className="robot-ico">⛓</span><div><b>Engpass in der Kette</b><small>Ist-Durchsatz gegen mögliche Leistung (Stück pro Sekunde)</small></div></div>
          <table className="an-table"><tbody>
            {chain.map((c, i) => { const v = verdict(i); return <tr key={c.name}><td>{c.name} ({c.n})</td><td>{fmtNum(c.act, 1)} / {fmtNum(c.cap, 1)}</td><td>{Math.round(c.util * 100)} %</td><td className={v.bad ? 'bad' : 'ok'}>{v.t}</td></tr>; })}
          </tbody></table>
        </section>}
        <section className="robot-card">
          <div className="robot-head"><span className="robot-ico">⚡</span><div><b>Strom: {fmtInt(p.demand)} / {fmtInt(p.supply)} kW</b>
            <small>{p.factor < 1 ? `Strommangel! Alle Maschinen laufen nur mit ${Math.round(p.factor * 100)} %. Baue Solarfelder oder Schalen-Kraftwerke (Leiste „Strom“).` : 'Der Strom reicht.'}</small></div></div>
        </section>
        <section className="robot-card">
          <div className="robot-head"><span className="robot-ico">🔎</span><div><b>Hier stockt es</b><small>{problems.length ? 'Ein Klick springt zum Gebäude.' : 'Nichts blockiert – alles läuft rund.'}</small></div></div>
          <div className="robot-actions">
            {problems.map((b) => (
              <button key={b.id} className="btn ghost" onClick={() => jump(b.x + b.w / 2, b.y + b.h / 2)}>
                {BUILDINGS[b.type].name} · {b.status === 'blocked' ? 'Ausgang blockiert' : 'Keine Bananen mehr in Reichweite'}
              </button>
            ))}
          </div>
        </section>
      </div>
    </Modal>
  );
}
