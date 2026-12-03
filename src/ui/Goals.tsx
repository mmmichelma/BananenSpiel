/*
 * Aufgaben & Erfolge: Liste mit Fortschritt und eine kleine Anzeige der nächsten Aufgabe.
 */
import type { Engine } from '../engine';
import { useState } from 'react';
import { GOALS, PLAN, STAGES } from '../sim/defs';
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

function planGoalFrac(engine: Engine, metric: (typeof PLAN)[number]['goals'][number]['metric'], target: number) {
  return Math.min(1, engine.sim.goalValue(metric) / target);
}

export function GoalTracker({ engine, onOpen }: { engine: Engine; onOpen: () => void }) {
  if (engine.tut) return null;
  const sim = engine.sim;
  const si = sim.planStage();
  if (si < PLAN.length) {
    const st = PLAN[si];
    const open = st.goals.find((g) => sim.goalValue(g.metric) < g.target) ?? st.goals[0];
    const frac = st.goals.reduce((a, g) => a + planGoalFrac(engine, g.metric, g.target), 0) / st.goals.length;
    return (
      <button className="goal-tracker" onClick={onOpen} title="Stufenplan anzeigen">
        <span className="goal-stage">{st.icon}</span>
        <span><small>Stufe {si + 1} von {PLAN.length}{st.reward ? ` · Belohnung ${formatMoney(st.reward)}` : ' · Finale'}</small><b>{st.name}</b><em>{open.text}</em></span>
        <i className="goal-bar"><s style={{ width: `${frac * 100}%` }} /></i>
      </button>
    );
  }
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

function PlanView({ engine }: { engine: Engine }) {
  const sim = engine.sim;
  const cur = sim.planStage();
  const fmtVal = (v: number, t: number, metric: string) => metric === 'bestProd' ? (v >= t ? '✓' : 'noch nicht') : `${fmtInt(Math.min(v, t))} / ${fmtInt(t)}`;
  return (
    <div className="plan">
      <p className="note">Der Stufenplan ist dein roter Faden: Schaffe alle Ziele einer Stufe, dann gibt es eine Belohnung und die nächste Stufe beginnt. Die letzte Stufe ist das Finale.</p>
      {PLAN.map((st, i) => {
        const done = sim.planDone(i), active = i === cur;
        return (
          <section key={i} className={'plan-stage' + (done ? ' done' : active ? ' active' : ' locked')}>
            <header><span className="plan-ico">{done ? '✓' : st.icon}</span><div><b>Stufe {i + 1}: {st.name}</b><small>{st.desc}</small></div><em>{done ? 'geschafft' : st.reward ? formatMoney(st.reward) : '🏆 Finale'}</em></header>
            {(active || done) && (
              <ul>
                {st.goals.map((g, k) => {
                  const v = sim.goalValue(g.metric);
                  const ok = done || v >= g.target;
                  return <li key={k} className={ok ? 'ok' : ''}><span>{ok ? '✓' : '○'} {g.text}</span><small>{ok ? '' : fmtVal(v, g.target, g.metric)}</small>{!ok && <i className="goal-bar"><s style={{ width: `${planGoalFrac(engine, g.metric, g.target) * 100}%` }} /></i>}</li>;
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function GoalsModal({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  const count = GOALS.filter((_, i) => done(engine, i)).length;
  const [tab, setTab] = useState<'plan' | 'tasks'>('plan');
  return (
    <Modal title="Fortschritt" onClose={onClose}>
      <div className="seg wide eco-tabs">
        <button className={tab === 'plan' ? 'active' : ''} onClick={() => setTab('plan')}>🗺 Stufenplan</button>
        <button className={tab === 'tasks' ? 'active' : ''} onClick={() => setTab('tasks')}>🏆 Aufgaben ({count}/{GOALS.length})</button>
      </div>
      {tab === 'plan' && <PlanView engine={engine} />}
      {tab === 'tasks' && <p className="note">Jede Aufgabe bringt eine Geldbelohnung – sie wird sofort gutgeschrieben, wenn du sie schaffst.</p>}
      {tab === 'tasks' && (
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
      </div>)}
    </Modal>
  );
}
