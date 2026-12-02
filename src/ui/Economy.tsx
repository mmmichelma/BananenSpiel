/*
 * Wirtschaft: Zutaten-Shop, Produktionskette („Banane + 1 Zutat"), Flughafen- und Reaktor-Bilanz.
 * Alle Zahlen kommen aus src/sim/recipes.ts.
 */
import { useState } from 'react';
import type { Engine } from '../engine';
import { STAGES } from '../sim/defs';
import { INGREDIENTS, PRODUCTS, RECIPES, ING_BASE, AIRPORT, FUSION } from '../sim/recipes';
import { BUILDINGS } from '../sim/defs';
import { Modal } from './Modals';
import { fmtInt, fmtNum, formatMoney } from './format';
import { sfx } from './sound';

const TIER_NAME = ['', 'Stufe 1 · Basis-Verarbeitung', 'Stufe 2 · Veredelung', 'Stufe 3 · Fusions-Vorstufe', 'Stufe 4 · Finale: Fusions-Kern'];
const TIER_MACHINE = ['', 'blender', 'refiner', 'plasma', 'synth'];

function Dot({ color }: { color: string }) { return <i className="eco-dot" style={{ background: color }} />; }

export function EconomyModal({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  const sim = engine.sim;
  const [tab, setTab] = useState<'shop' | 'chain' | 'export'>('shop');
  const by = sim.factoryByStage();
  const depots = sim.buildingList().filter((b) => b.type === 'depot');
  const unlock = (stage: number, cost: number) => {
    if (sim.money < cost) { engine.toast('Nicht genug Geld für die Freischaltung.', 'bad'); return; }
    engine.run({ k: 'unlockIng', stage });
    sfx.upgrade();
    engine.toast('Zutat freigeschaltet – stelle sie an einer Lieferstation ein!', 'good');
  };
  const aps = sim.buildingList().filter((b) => b.type === 'airport');
  const fus = sim.buildingList().filter((b) => b.type === 'fusion');
  const burning = fus.filter((b) => b.progress > 0).length;
  const sellValue = (s: number) => STAGES[s].value;

  return (
    <Modal title="Wirtschaft" onClose={onClose} wide>
      <div className="seg wide eco-tabs">
        <button className={tab === 'shop' ? 'active' : ''} onClick={() => setTab('shop')}>🛒 Zutaten-Shop</button>
        <button className={tab === 'chain' ? 'active' : ''} onClick={() => setTab('chain')}>🔗 Produktionskette</button>
        <button className={tab === 'export' ? 'active' : ''} onClick={() => setTab('export')}>✈ Flughafen &amp; ⚛ Reaktor</button>
      </div>

      {tab === 'shop' && (
        <div className="robots">
          <p className="note">Jedes Bananen-Produkt braucht eine Banane + genau eine Zutat. Die Zutat bestellst du hier: Schalte sie frei, baue eine Zutaten-Lieferstation (Leiste „Zutaten“), stelle die Zutat ein und führe das Band in den Seitentrichter (blau) der Maschine. Die Banane kommt über das Hauptband (grüner Bodentunnel).</p>
          {[1, 2, 3, 4].map((tier) => (
            <section key={tier} className="robot-card">
              <div className="robot-head"><span className="robot-ico">{tier === 4 ? '⚛️' : tier === 3 ? '🔋' : tier === 2 ? '🍫' : '🥣'}</span><div><b>{TIER_NAME[tier]}</b><small>Maschine: {BUILDINGS[TIER_MACHINE[tier]].name} ({formatMoney(BUILDINGS[TIER_MACHINE[tier]].price)})</small></div></div>
              {INGREDIENTS.map((g, i) => ({ g, i })).filter((x) => x.g.tier === tier).map(({ g, i }) => {
                const stage = ING_BASE + i;
                const open = sim.ingUnlocked(stage);
                const uses = RECIPES.filter((r) => r.ing === stage);
                const used = depots.filter((d) => sim.depotIng(d) === stage).length;
                return (
                  <div key={g.id} className={'shop-row' + (open ? '' : ' locked')}>
                    <span className="shop-ico" style={{ borderColor: g.color }}>{g.icon}</span>
                    <div className="shop-main">
                      <b>{g.name}</b>
                      <small>{formatMoney(g.price)} pro Stück · {uses.map((r) => `${STAGES[r.banana].short} → ${STAGES[r.out].short}`).join(' · ')}</small>
                    </div>
                    {open
                      ? <span className="shop-state ok">{used ? `${used}× im Einsatz` : 'Freigeschaltet'}</span>
                      : <button className="btn" disabled={sim.money < g.unlock} onClick={() => unlock(stage, g.unlock)}>Freischalten · {formatMoney(g.unlock)}</button>}
                  </div>
                );
              })}
            </section>
          ))}
          <p className="note">Für Zutaten ausgegeben: <b>{formatMoney(sim.stats.ingSpent ?? 0)}</b> · {depots.length} Lieferstation{depots.length === 1 ? '' : 'en'}</p>
        </div>
      )}

      {tab === 'chain' && (
        <div className="robots">
          <section className="robot-card">
            <div className="robot-head"><span className="robot-ico">🔗</span><div><b>Der Weg einer Banane</b><small>Roh-Banane → Püree (geschält) → Produkt (+ Zutat) → … → Flughafen-Export oder Fusionsreaktor.</small></div></div>
            <div className="chain-flow">
              <span><Dot color={STAGES[0].color} />Roh</span><em>→</em>
              <span><Dot color={STAGES[1].color} />Geschält</span><em>→</em>
              <span className="plus"><Dot color={STAGES[2].color} />Geschnitten</span><em>+ Zutat →</em>
              <span><Dot color={PRODUCTS[0].color} />Stufe 1</span><em>+ Zutat →</em>
              <span><Dot color={PRODUCTS[3].color} />Stufe 2</span><em>+ Katalysator →</em>
              <span><Dot color={PRODUCTS[6].color} />Plasma-Zelle</span><em>+ Helium →</em>
              <span><Dot color={PRODUCTS[7].color} />Fusions-Kern</span><em>→</em>
              <span>⚛ Reaktor</span>
            </div>
          </section>
          {[1, 2, 3, 4].map((tier) => (
            <section key={tier} className="robot-card">
              <div className="robot-head"><span className="robot-ico">{tier === 4 ? '⚛️' : tier === 3 ? '🔋' : tier === 2 ? '🍫' : '🥣'}</span><div><b>{TIER_NAME[tier]}</b><small>{BUILDINGS[TIER_MACHINE[tier]].name}</small></div></div>
              <table className="an-table"><tbody>
                {RECIPES.filter((r) => r.machine === TIER_MACHINE[tier]).map((r, k) => {
                  const g = INGREDIENTS[r.ing - ING_BASE];
                  const profit = sellValue(r.out) - sellValue(r.banana) - g.price;
                  return (
                    <tr key={k}>
                      <td><Dot color={STAGES[r.banana].color} />{STAGES[r.banana].name}</td>
                      <td>+ <Dot color={g.color} />{g.name}</td>
                      <td>→ <Dot color={STAGES[r.out].color} /><b>{STAGES[r.out].name}</b></td>
                      <td>{STAGES[r.out].fuel ? 'Brennstoff' : formatMoney(sellValue(r.out))}</td>
                      <td className={profit >= 0 ? 'ok' : 'bad'}>{STAGES[r.out].fuel ? '' : `${profit >= 0 ? '+' : ''}${formatMoney(profit)}`}</td>
                      <td>{fmtInt(by[r.out])} unterwegs</td>
                    </tr>
                  );
                })}
              </tbody></table>
            </section>
          ))}
          <p className="note">Gewinn je Stück = Verkaufswert − Wert der Banane − Zutatenpreis (vor Markt-, Forschungs- und Franchise-Bonus).</p>
        </div>
      )}

      {tab === 'export' && (
        <div className="robots">
          <section className="robot-card">
            <div className="robot-head"><span className="robot-ico">✈️</span><div><b>Frachtflughafen</b><small>Nimmt Ware ab {AIRPORT.minValue} $ pro Stück an. Ein Flug fasst {AIRPORT.capacity} Stück, die Maschine startet spätestens nach {AIRPORT.maxWait} s (ab {AIRPORT.minLoad} Stück).</small></div></div>
            <div className="robot-stats">
              <span>Luftfracht-Aufschlag <b>+{Math.round((AIRPORT.priceMult - 1) * 100)} %</b></span>
              <span>Kombo-Bonus <b>+{Math.round(AIRPORT.comboPerType * 100)} % je weitere Sorte</b></span>
              <span>Volle Ladung <b>+{Math.round(AIRPORT.fullLoad * 100)} %</b></span>
            </div>
            <div className="robot-stats">
              <span>Flughäfen <b>{aps.length}</b></span>
              <span>Flüge <b>{fmtInt(sim.stats.airFlights ?? 0)}</b></span>
              <span>Fracht-Erlös <b>{formatMoney(sim.stats.airRevenue ?? 0)}</b></span>
            </div>
            {aps.length === 0 && <p className="note">Noch kein Flughafen gebaut: Leiste „Export“ → Frachtflughafen ({formatMoney(BUILDINGS.airport.price)}). Bänder können von allen Seiten anliefern.</p>}
          </section>
          <section className="robot-card">
            <div className="robot-head"><span className="robot-ico">⚛️</span><div><b>Fusionsreaktor</b><small>Verbrennt Fusions-Bananen-Kerne ({FUSION.coreSecs} s pro Kern). Solange er brennt: +{fmtInt(FUSION.kw)} kW Strom, +{Math.round(FUSION.valueBonus * 100)} % Erlös, +{Math.round(FUSION.speedBonus * 100)} % Tempo für alle Maschinen und Sammler.</small></div></div>
            <div className="robot-stats">
              <span>Reaktoren <b>{fus.length}</b></span>
              <span>Brennen <b>{burning}</b></span>
              <span>Kerne verbrannt <b>{fmtInt(sim.stats.fuelBurned ?? 0)}</b></span>
              <span>Leistung <b>{fmtNum(burning * FUSION.kw / 1000, 1)} MW</b></span>
            </div>
            {fus.length === 0 && <p className="note">Noch kein Reaktor gebaut: Leiste „Strom“ → Fusionsreaktor ({formatMoney(BUILDINGS.fusion.price)}). Führe die Fusions-Bananen-Kerne per Band hinein.</p>}
            {fus.some((b) => b.status === 'blocked') && <p className="note bad-note">⚠ Ein Reaktor ist heruntergefahren: Es fehlt ein Fusions-Bananen-Kern.</p>}
          </section>
        </div>
      )}
    </Modal>
  );
}
