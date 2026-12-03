/*
 * Level & Technologiebaum: Skillpunkte (3 je Level, ein Level je 10.000 verkaufte Bananen) schalten Gebäude frei.
 */
import type { Engine } from '../engine';
import { SKILLS, SKILL_BRANCHES, LEVEL_EVERY, SKILL_POINTS, BUILDINGS } from '../sim/defs';
import { Modal } from './Modals';
import { fmtInt } from './format';

export function SkillModal({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  const sim = engine.sim;
  const have = sim.stats.skills ?? [];
  const into = sim.stats.sold % LEVEL_EVERY;
  const buy = (id: string) => engine.run({ k: 'skill', id });
  return (
    <Modal title="Level & Skilltree" onClose={onClose}>
      <div className="robots">
        <section className="robot-card">
          <div className="robot-head"><span className="robot-ico">🌳</span><div><b>Level {sim.playerLevel} · {sim.skillPoints} Skillpunkte frei</b>
            <small>Je {fmtInt(LEVEL_EVERY)} verkaufte Bananen: neues Level und +{SKILL_POINTS} Skillpunkte. Noch {fmtInt(LEVEL_EVERY - into)} bis Level {sim.playerLevel + 1}.</small></div></div>
          <div className="bar sold"><i style={{ width: `${(into / LEVEL_EVERY) * 100}%` }} /></div>
          {!sim.stats.skillGate && <>
            <p className="note">In diesem Spielstand ist noch alles frei baubar. Du kannst den Skilltree einschalten: Was du schon gebaut hast, bleibt freigeschaltet, alles andere musst du dir mit Skillpunkten holen (3 je 10.000 verkaufte Bananen – du bekommst die schon verdienten Punkte sofort).</p>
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
