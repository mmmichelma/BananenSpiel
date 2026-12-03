/*
 * Roboter-Zentrale: Helfer-Drohnen kaufen und aufrüsten, Manager-Roboter ein- und ausschalten.
 */
import type { Engine } from '../engine';
import { DRONE_MAX, droneCost, DRONE_SPEED, DRONE_CAP, MANAGER_COST } from '../sim/defs';
import { Modal } from './Modals';
import { fmtInt, formatMoney } from './format';

export function RobotsModal({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  const sim = engine.sim;
  const n = sim.drones.length;
  const guest = false; // im Mehrspieler dürfen alle Roboter kaufen (gemeinsame Kasse)
  const cost = n < DRONE_MAX ? droneCost(n) : null;
  const sp = sim.droneUpgradeCost('speed'), cp = sim.droneUpgradeCost('cap');
  const m = sim.manager;
  const buy = (ok: boolean, cmd: Parameters<Engine['run']>[0], msg: string) => {
    if (!ok) { engine.toast('Nicht genug Geld.', 'bad'); return; }
    engine.run(cmd);
    engine.toast(msg, 'good');
  };
  return (
    <Modal title="Roboter-Zentrale" onClose={onClose}>
      <div className="robots">
        <section className="robot-card">
          <div className="robot-head"><span className="robot-ico">🤖</span><div><b>Helfer-Drohnen ({n}/{DRONE_MAX})</b><small>Fliegen selbstständig zum Berg, schälen im Flug und verkaufen an der Base (4 $ pro Banane).</small></div></div>
          <div className="robot-stats">
            <span>Tempo <b>{DRONE_SPEED[sim.droneUp.speed]} Felder/s</b></span>
            <span>Korb <b>{DRONE_CAP[sim.droneUp.cap]} Bananen</b></span>
            <span>Verkauft <b>{fmtInt(sim.stats.droneSold ?? 0)}</b></span>
          </div>
          <div className="robot-actions">
            <button className={'btn' + (sim.stats.dronesOff ? ' ghost' : '')} disabled={guest || n === 0} onClick={() => engine.run({ k: 'dronesOff', off: !sim.stats.dronesOff })}>{sim.stats.dronesOff ? 'Ausgeschaltet – einschalten' : 'Eingeschaltet – ausschalten'}</button>
            <button className="btn" disabled={guest || cost === null} onClick={() => buy(cost !== null && sim.money >= cost, { k: 'drone' }, 'Neue Drohne startet!')}>
              {cost === null ? 'Maximum erreicht' : `Drohne kaufen · ${formatMoney(cost)}`}
            </button>
            <button className="btn ghost" disabled={guest || sp === null} onClick={() => buy(sp !== null && sim.money >= sp, { k: 'droneUp', up: 'speed' }, 'Drohnen fliegen schneller!')}>
              {sp === null ? 'Tempo: max' : `Schneller · ${formatMoney(sp)}`}
            </button>
            <button className="btn ghost" disabled={guest || cp === null} onClick={() => buy(cp !== null && sim.money >= cp, { k: 'droneUp', up: 'cap' }, 'Größere Greifkörbe!')}>
              {cp === null ? 'Korb: max' : `Größerer Korb · ${formatMoney(cp)}`}
            </button>
          </div>
        </section>
        <section className="robot-card">
          <div className="robot-head"><span className="robot-ico">🧠</span><div><b>Manager-Roboter</b><small>Rüstet alle 2 Sekunden das günstigste arbeitende Gebäude (Sammler und Maschinen) auf – höchstens 30 % deines Geldes.</small></div></div>
          {m.owned ? (
            <div className="robot-actions">
              <button className={'btn' + (m.on ? '' : ' ghost')} disabled={guest} onClick={() => engine.run({ k: 'manager', on: !m.on })}>{m.on ? 'Eingeschaltet – ausschalten' : 'Ausgeschaltet – einschalten'}</button>
              <span className="note">Schon {fmtInt(m.done)}× aufgerüstet</span>
            </div>
          ) : (
            <div className="robot-actions">
              <button className="btn" disabled={guest} onClick={() => buy(sim.money >= MANAGER_COST, { k: 'manager' }, 'Der Manager-Roboter übernimmt die Aufrüstung!')}>Manager kaufen · {formatMoney(MANAGER_COST)}</button>
            </div>
          )}
        </section>
        <section className="robot-card">
          <div className="robot-head"><span className="robot-ico">🏗</span><div><b>Bau-Manager</b><small>Setzt alle 4 Sekunden selbst Greifarme an den Bananenberg und legt Förderbänder zur Base. Ist ein Sammler leergeräumt, schiebt er ihn samt Band näher an den Berg. Nimmt den besten freigeschalteten Sammler, den du dir leisten kannst (höchstens 40 Sammler).</small></div></div>
          {sim.stats.bm ? (
            <div className="robot-actions">
              <button className={'btn' + (sim.stats.bm.on ? '' : ' ghost')} onClick={() => engine.run({ k: 'builder', on: !sim.stats.bm!.on })}>{sim.stats.bm.on ? 'Eingeschaltet – ausschalten' : 'Ausgeschaltet – einschalten'}</button>
              <span className="note">Schon {fmtInt(sim.stats.bm.n)} Sammler gebaut · {fmtInt(sim.stats.bm.moved ?? 0)}× nachgerückt</span>
            </div>
          ) : (
            <div className="robot-actions">
              <button className="btn" onClick={() => buy(sim.money >= MANAGER_COST, { k: 'builder' }, 'Der Bau-Manager legt los!')}>Bau-Manager kaufen · {formatMoney(MANAGER_COST)}</button>
            </div>
          )}
        </section>
        {engine.mode !== 'offline' && <p className="note">Die Roboter gehören allen – bezahlt wird aus der gemeinsamen Kasse.</p>}
      </div>
    </Modal>
  );
}
