/*
 * Wirtschaft: Zutaten-Shop, Produktionskette („Banane + 1 Zutat"), Flughafen- und Reaktor-Bilanz.
 * Alle Zahlen kommen aus src/sim/recipes.ts.
 */
import { useState } from 'react';
import type { Engine } from '../engine';
import { STAGES } from '../sim/defs';
import { INGREDIENTS, PRODUCTS, RECIPES, ING_BASE, ING, AIRPORT, FUSION, ING_BUFFER } from '../sim/recipes';
import { BUILDINGS } from '../sim/defs';
import { Modal } from './Modals';
import { fmtInt, fmtNum, formatMoney } from './format';
import { sfx } from './sound';

const TIER_NAME = ['', 'Stufe 1 · Basis-Verarbeitung', 'Stufe 2 · Veredelung', 'Stufe 3 · Fusions-Vorstufe', 'Stufe 4 · Finale: Fusions-Kern'];
const TIER_MACHINE = ['', 'blender', 'refiner', 'plasma', 'synth'];

function Dot({ color }: { color: string }) { return <i className="eco-dot" style={{ background: color }} />; }

export function EconomyModal({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  const sim = engine.sim;
  const [tab, setTab] = useState<'shop' | 'chain' | 'export' | 'guide'>('shop');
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
        <button className={tab === 'guide' ? 'active' : ''} onClick={() => setTab('guide')}>📖 Veredler-Anleitung</button>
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
                      {uses.map((r, k) => {
                        const gain = sellValue(r.out) - sellValue(r.banana) - g.price;
                        return <small key={k} className={gain >= 0 ? 'ok' : 'bad'}>
                          Bringt: {STAGES[r.banana].name} ({formatMoney(sellValue(r.banana))}) + {g.name} ({formatMoney(g.price)}) → {STAGES[r.out].name} {STAGES[r.out].fuel ? '(Reaktor-Brennstoff)' : `(${formatMoney(sellValue(r.out))}) = ${gain >= 0 ? '+' : ''}${formatMoney(gain)} Gewinn pro Stück`}
                        </small>;
                      })}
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

      {tab === 'guide' && (
        <div className="robots">
          <section className="robot-card">
            <div className="robot-head"><span className="robot-ico">🍫</span><div><b>So benutzt du den Veredler</b><small>Der Veredler macht aus einem Stufe-1-Produkt (oder Püree) plus <b>einer</b> Zutat ein viel wertvolleres Produkt. Er kostet {formatMoney(BUILDINGS.refiner.price)} und ist 2×2 Felder groß.</small></div></div>
            <table className="an-table"><tbody>
              {RECIPES.filter((r) => r.machine === 'refiner').map((r, k) => {
                const g = INGREDIENTS[r.ing - ING_BASE];
                return (
                  <tr key={k}>
                    <td><Dot color={STAGES[r.banana].color} />{STAGES[r.banana].name}</td>
                    <td>+ <Dot color={g.color} />{g.name} ({formatMoney(g.price)}/Stk.)</td>
                    <td>→ <Dot color={STAGES[r.out].color} /><b>{STAGES[r.out].name}</b></td>
                    <td>{formatMoney(sellValue(r.out))}</td>
                  </tr>
                );
              })}
            </tbody></table>
          </section>
          <section className="robot-card">
            <div className="robot-head"><span className="robot-ico">1️⃣</span><div><b>Vorbereiten</b></div></div>
            <ol className="guide-list">
              <li><b>Zutat freischalten:</b> Tab „🛒 Zutaten-Shop“, Stufe 2. Schokolade und Karamell kosten je {formatMoney(INGREDIENTS[ING.choc - ING_BASE].unlock)}, Nuss {formatMoney(INGREDIENTS[ING.nut - ING_BASE].unlock)}. Nur einmal nötig.</li>
              <li><b>Stufe 1 bauen:</b> Der Veredler braucht fertige Chips, Brot oder Püree. Die machst du vorher mit Schäler → (Schneider) → Zutaten-Mischer. Siehe Tab „🔗 Produktionskette“.</li>
              <li><b>Strom:</b> Maschinen brauchen Strom. Wird er knapp, läuft alles langsamer. Prüfe das ⚡-Feld oben.</li>
            </ol>
          </section>
          <section className="robot-card">
            <div className="robot-head"><span className="robot-ico">2️⃣</span><div><b>Aufstellen und anschließen</b></div></div>
            <ol className="guide-list">
              <li><b>Veredler platzieren</b> (Leiste „Produktion“) und mit <b>R</b> so drehen, dass die <b>Rückseite</b> zum Zulauf zeigt. Der Ausgang ist vorne.</li>
              <li><b>Hauptband (Port A):</b> Das Band mit dem Stufe-1-Produkt führt in die <b>Hauptzeile</b> der Rückseite (der grüne Bodentunnel). Es muss <b>gerade in die Maschine</b> zeigen, von der Seite nimmt sie nichts an.</li>
              <li><b>Zutat (Port B):</b> Stelle eine <b>Zutaten-Lieferstation</b> auf (Leiste „Zutaten“), wähle in ihr die Zutat (zum Beispiel Karamell) und führe ein Band in die <b>andere Zeile</b> der Rückseite (der blaue Seitentrichter). Auch dieses Band muss gerade hineinzeigen.</li>
              <li><b>Ausgang:</b> Vorne führt ein Band weiter zum Verkauf, zum Flughafen, oder zur Plasma-Presse.</li>
            </ol>
            <pre className="guide-diagram">{`   Zutaten-Lieferstation (Karamell)
              │
              ▼  (blauer Trichter = Port B)
 Mischer ──► [ VEREDLER ] ──► Verkauf / Flughafen
   Port A (grüner Tunnel)    Ausgang vorne`}</pre>
          </section>
          <section className="robot-card">
            <div className="robot-head"><span className="robot-ico">3️⃣</span><div><b>Läuft er? So prüfst du es</b></div></div>
            <ul className="guide-list">
              <li><b>Lampe grün:</b> arbeitet. <b>Gelb:</b> wartet, es fehlt Banane oder Zutat. <b>Rot:</b> der Ausgang ist voll, das Band dahinter staut. <b>Orange:</b> kein Strom.</li>
              <li>Fehlt eine Seite, steht er still. Banane ohne Zutat bringt nichts, und umgekehrt. Er nimmt nur Produkte an, die in einem Rezept vorkommen.</li>
              <li>Jede Zutat wird im Trichter nur begrenzt gelagert ({ING_BUFFER} Stück). Ist der voll, wartet die Lieferstation.</li>
              <li>Klicke ihn an: Das Infofenster zeigt Status und Auslastung. Die Fabrik-Analyse (📊 oben) zeigt, wo es stockt.</li>
            </ul>
          </section>
          <section className="robot-card">
            <div className="robot-head"><span className="robot-ico">💡</span><div><b>Tipps</b></div></div>
            <ul className="guide-list">
              <li><b>Aufrüsten (U):</b> mehr Tempo und bessere Qualität. Prüfe aber, ob der Mischer davor genug liefert.</li>
              <li><b>Rechne nach:</b> Gewinn je Stück = Verkaufswert − Wert des Vorprodukts − Zutatenpreis. Den findest du im Tab „🔗 Produktionskette“.</li>
              <li><b>Mehrere Veredler</b> an einer Linie sind sinnvoll, wenn der Mischer davor schneller ist.</li>
              <li><b>Weiter ausbauen:</b> Schoko-Chips, Kuchen und Riegel gehen in die Plasma-Presse (mit Katalysator) und später in den Fusionsreaktor.</li>
            </ul>
          </section>
        </div>
      )}
    </Modal>
  );
}
