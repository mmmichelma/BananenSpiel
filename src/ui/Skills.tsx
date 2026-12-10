/*
 * Level & Technologiebaum: Skillpunkte (3 je Level, ein Level je 10.000 verkaufte Bananen) schalten Gebäude frei.
 */
import type { Engine } from '../engine';
import { SKILLS, SKILL_BRANCHES, levelStart, SKILL_POINTS, BUILDINGS, SP_CASH_LEVEL } from '../sim/defs';
import { Modal } from './Modals';
import { fmtInt, formatMoney } from './format';

export function SkillModal({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  const sim = engine.sim;
  const have = sim.stats.skills ?? [];
  const lo = levelStart(sim.playerLevel), hi = levelStart(sim.playerLevel + 1), into = sim.stats.sold - lo, span = hi - lo;
  const buy = (id: string) => engine.run({ k: 'skill', id });
  return (
    <Modal title="Level & Skilltree" onClose={onClose}>
      <div className="robots">
        <section className="robot-card">
          <div className="robot-head"><span className="robot-ico">🌳</span><div><b>Level {sim.playerLevel} · {sim.skillPoints} Skillpunkte frei</b>
            <small>{sim.stats.treeDone ? `Skilltree komplett – ab jetzt gibt es nur noch +1 Skillpunkt je Level. Noch ${fmtInt(span - into)} verkaufte Bananen bis Level ${sim.playerLevel + 1}.` : <>Jedes Level bringt +{SKILL_POINTS} Skillpunkte – anfangs geht es schnell (Level 2 nach {levelStart(2)} verkauften Bananen), später brauchst du mehr. Noch {fmtInt(span - into)} verkaufte Bananen bis Level {sim.playerLevel + 1}.</>}</small></div></div>
          <div className="bar sold"><i style={{ width: `${(into / span) * 100}%` }} /></div>
          {sim.skillPoints > 0 && sim.playerLevel < SP_CASH_LEVEL && <p className="note">💰 Punkte gegen Geld tauschen geht erst ab Level {SP_CASH_LEVEL}.</p>}
          {sim.skillPoints > 0 && sim.playerLevel >= SP_CASH_LEVEL && <div className="actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <button className="btn ghost" onClick={() => engine.run({ k: 'spCash', n: 1 })}>💰 1 Punkt → {formatMoney(sim.skillPointValue)}</button>
            {sim.skillPoints > 1 && <button className="btn ghost" onClick={() => engine.run({ k: 'spCash', n: sim.skillPoints })}>💰 Alle {sim.skillPoints} Punkte → {formatMoney(sim.skillPoints * sim.skillPointValue)}</button>}
          </div>}
          {!sim.stats.skillGate && <>
            <p className="note">In diesem Spielstand ist noch alles frei baubar. Du kannst den Skilltree einschalten: Was du schon gebaut hast, bleibt freigeschaltet, alles andere musst du dir mit Skillpunkten holen (du bekommst die schon verdienten Punkte sofort).</p>
            <button className="btn" onClick={() => engine.run({ k: 'skillOn' })}>🌳 Skilltree einschalten</button>
          </>}
        </section>
        {SKILL_BRANCHES.map((br) => (
          <section key={br.id} className="robot-card">
            <div className="robot-head"><span className="robot-ico">{br.icon}</span><div><b>{br.name}</b></div></div>
            {SKILLS.filter((k) => k.branch === br.id).map((k) => {
              const owned = have.includes(k.id);
              const reqOk = !k.req || have.includes(k.req);
              const can = sim.stats.skillGate && !owned && reqOk && sim.skillPoints >= k.cost;
              const reqName = k.req ? SKILLS.find((x) => x.id === k.req)?.name : '';
              return (
                <div key={k.id} className={'shop-row' + (owned || !sim.stats.skillGate ? '' : ' locked')}>
                  <div className="shop-main">
                    <b>{k.name}</b>
                    <small>{k.desc} {k.unlocks.map((u) => BUILDINGS[u]?.name).join(', ')}{k.req && !owned ? ` · braucht: ${reqName}` : ''}</small>
                  </div>
                  {owned ? <span className="shop-state ok">freigeschaltet</span>
                    : <button className="btn" disabled={!can} onClick={() => buy(k.id)}>{k.cost} SP</button>}
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </Modal>
  );
}
