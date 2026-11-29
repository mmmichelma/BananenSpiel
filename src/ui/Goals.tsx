/*
 * Aufgaben & Erfolge: Liste mit Fortschritt und eine kleine Anzeige der nächsten Aufgabe.
 */
import type { Engine } from '../engine';
import { GOALS, STAGES } from '../sim/defs';
import { Modal } from './Modals';
import { fmtInt, formatMoney } from './format';
import { IconTrophy } from './Icons';

function progressOf(engine: Engine, i: number) {
  const g = GOALS[i];
  const v = engine.sim.goalValue(g.metric);
  if (g.metric === 'bestStage') return { v: Math.min(v, g.target), t: g.target, label: v >= g.target ? STAGES[g.target].short : `bisher: ${STAGES[Math.min(v, STAGES.length - 1)].short}` };
  return { v: Math.min(v, g.target), t: g.target, label: `${fmtInt(Math.min(v, g.target))} / ${fmtInt(g.target)}` };
}
const done = (engine: Engine, i: number) => ((engine.sim.stats.goals ?? 0) & (1 << i)) !== 0;

export function nextGoals(engine: Engine, n = 1): number[] {
  const out: number[] = [];
  for (let i = 0; i < GOALS.length && out.length < n; i++) if (!done(engine, i)) out.push(i);
  return out;
}

export function GoalTracker({ engine, onOpen }: { engine: Engine; onOpen: () => void }) {
  if (engine.tut) return null;
  const [i] = nextGoals(engine, 1);
  if (i === undefined) return null;
  const g = GOALS[i];
  const p = progressOf(engine, i);
  return (
    <button className="goal-tracker" onClick={onOpen} title="Alle Aufgaben anzeigen">
      <IconTrophy size={16} />
      <span><small>Nächste Aufgabe · {formatMoney(g.reward)}</small><b>{g.name}</b><em>{g.desc}</em></span>
      <i className="goal-bar"><s style={{ width: `${(p.v / p.t) * 100}%` }} /></i>
    </button>
  );
}

export function GoalsModal({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  const count = GOALS.filter((_, i) => done(engine, i)).length;
  return (
    <Modal title={`Aufgaben (${count}/${GOALS.length})`} onClose={onClose}>
      <p className="note">Jede Aufgabe bringt eine Geldbelohnung – sie wird sofort gutgeschrieben, wenn du sie schaffst.</p>
      <div className="goal-list">
        {GOALS.map((g, i) => {
          const d = done(engine, i);
          const p = progressOf(engine, i);
          return (
            <div key={i} className={'goal' + (d ? ' done' : '')}>
              <span className="goal-icon">{d ? '✓' : <IconTrophy size={16} />}</span>
              <span className="goal-text"><b>{g.name}</b><small>{g.desc}</small>
                {!d && <i className="goal-bar"><s style={{ width: `${(p.v / p.t) * 100}%` }} /></i>}
              </span>
              <span className="goal-reward">{d ? 'erledigt' : <>{formatMoney(g.reward)}<small>{p.label}</small></>}</span>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
