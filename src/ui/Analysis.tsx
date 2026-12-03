/*
 * Fabrik-Analyse: zeigt auf einen Blick, wo es stockt (Ausgang voll, keine Bananen, Strommangel).
 */
import type { Engine } from '../engine';
import { BUILDINGS } from '../sim/defs';
import { Modal } from './Modals';
import { fmtInt, formatMoney } from './format';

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
