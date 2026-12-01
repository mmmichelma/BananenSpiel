/*
 * Forschung: dauerhafte Verbesserungen für die ganze Fabrik.
 */
import type { Engine } from '../engine';
import { RESEARCH, researchMult } from '../sim/defs';
import { Modal } from './Modals';
import { formatMoney } from './format';

export function ResearchModal({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  const sim = engine.sim;
  return (
    <Modal title="Forschung" onClose={onClose}>
      <div className="robots">
        {RESEARCH.map((r) => {
          const lv = sim.researchLevel(r.id), cost = sim.researchNextCost(r.id);
          const pct = (m: number) => Math.round((m - 1) * 100);
          return (
            <section className="robot-card" key={r.id}>
              <div className="robot-head"><span className="robot-ico">{r.icon}</span><div><b>{`${r.name} · Stufe ${lv}/${r.max}`}</b><small>{r.desc}</small></div></div>
              <div className="robot-stats">
                <span>Jetzt <b>+{pct(researchMult(r, lv))} %</b></span>
                {cost !== null && <span>Nächste Stufe <b>+{pct(researchMult(r, lv + 1))} %</b></span>}
              </div>
              <div className="robot-actions">
                <button className="btn" disabled={cost === null} onClick={() => {
                  if (cost === null || sim.money < cost) { engine.toast('Nicht genug Geld.', 'bad'); return; }
                  engine.run({ k: 'research', id: r.id });
                  engine.toast('Forschung abgeschlossen!', 'good');
                }}>{cost === null ? 'Maximum erreicht' : `Erforschen · ${formatMoney(cost)}`}</button>
              </div>
            </section>
          );
        })}
        <p className="note">Forschung gilt für die ganze Fabrik und bleibt im Spielstand.</p>
      </div>
    </Modal>
  );
}
