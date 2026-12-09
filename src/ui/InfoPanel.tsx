import type { Engine } from '../engine';
import { BUILDINGS, BELT_TIERS, STAGES, MAX_LEVEL, machineSpeed, qualityMult, collectorRadius, bufferCap, beltThroughput, LOGISTIC_CAP, NODE_TYPES , powerDemand, TRUCK_EVERY } from '../sim/defs';
import type { Item, Building } from '../sim/sim';
import { formatMoney, fmtInt, fmtNum, fmtPct } from './format';
import { IconUp, IconRotate, IconMove, IconPower, IconTrash, IconCopy, IconClose } from './Icons';
import { sfx } from './sound';
import { INGREDIENTS, RECIPES, ING_BASE, AIRPORT, FUSION } from '../sim/recipes';

const STATUS_TEXT = { working: 'Arbeitet', idle: 'Keine Bananen', blocked: 'Ausgang blockiert', off: 'Deaktiviert', nopower: 'Kein Strom – Solarmodul bauen!' };
const STATUS_FOR: Record<string, Partial<typeof STATUS_TEXT>> = {
  biogen: { blocked: 'Aus – Bananen fehlen', working: 'Brennt' },
  fusion: { blocked: 'Heruntergefahren – Kern fehlt', working: 'Brennt' },
  airport: { idle: 'Wartet auf Fracht', blocked: 'Terminal voll' },
  depot: { idle: 'Wartet', blocked: 'Band voll' },
};

function stageSummary(items: Item[]) {
  if (!items.length) return '0';
  const counts = new Map<number, number>();
  for (const it of items) counts.set(it.s, (counts.get(it.s) || 0) + 1);
  return [...counts].map(([s, n]) => `${n}× ${STAGES[s].short}`).join(', ');
}

export function InfoPanel({ engine }: { engine: Engine }) {
  const sim = engine.sim;
  const sel = engine.selection;
  if (!sel.length) return null;
  const close = () => engine.select([]);

  if (sel.length > 1) {
    const cost = engine.upgradeSelectionCost();
    return (
      <aside className="panel info">
        <div className="panel-head"><b>{sel.length} Teile ausgewählt</b><button className="x" onClick={close}><IconClose /></button></div>
        <div className="actions">
          <button className="btn" disabled={!cost || sim.money < cost} onClick={() => { engine.upgradeSelection(); sfx.upgrade(); }}><IconUp />Alle verbessern {cost ? formatMoney(cost) : ''}</button>
          <button className="btn ghost" onClick={() => engine.startMove()}><IconMove />Zusammen verschieben</button>
          <button className="btn ghost" onClick={() => engine.rotateTool()}><IconRotate />Zusammen drehen</button>
          <button className="btn ghost" onClick={() => engine.toggleSelection()}><IconPower />An / Aus</button>
          <button className="btn ghost" onClick={() => engine.copySelection()}><IconCopy />Linie kopieren</button>
          <button className="btn danger" onClick={() => engine.demolishSelection()}><IconTrash />Abreißen</button>
        </div>
      </aside>
    );
  }

  const e = sim.get(sel[0]);
  if (!e) return null;
  const upPrice = sim.upgradePrice(e.id);

  if (e.kind === 'belt') {
    const tier = BELT_TIERS[e.tier];
    return (
      <aside className="panel info">
        <div className="panel-head"><b>{tier.name}-Förderband</b><button className="x" onClick={close}><IconClose /></button></div>
        <dl>
          <dt>Durchsatz</dt><dd>{fmtNum(beltThroughput(e.tier), 0)} Bananen/s</dd>
          <dt>Plätze</dt><dd>{e.items.length} / {tier.cap}</dd>
          <dt>Inhalt</dt><dd>{stageSummary(e.items)}</dd>
        </dl>
        <div className="actions">
          {upPrice !== null && <button className="btn" disabled={sim.money < upPrice} onClick={() => { if (engine.upgradeOne(e.id)) sfx.upgrade(); }}><IconUp />Zu {BELT_TIERS[e.tier + 1].name} {formatMoney(upPrice)}</button>}
          <button className="btn ghost" onClick={() => engine.rotateTool()}><IconRotate />Drehen</button>
          <button className="btn ghost" onClick={() => engine.startMove()}><IconMove />Verschieben</button>
          <button className="btn danger" onClick={() => engine.demolishSelection()}><IconTrash />Abreißen (+{formatMoney(e.invested)})</button>
        </div>
      </aside>
    );
  }

  const b = e as Building;
  const def = BUILDINGS[b.type];
  const cat = def.category;
  const speed = machineSpeed(def, b.level);
  return (
    <aside className="panel info">
      <div className="panel-head">
        {engine.icons[b.type] && <img src={engine.icons[b.type]} alt="" className="head-icon" />}
        <div>
          <b>{def.name}</b>
          <span className={'status ' + b.status}>{STATUS_FOR[b.type]?.[b.status as keyof typeof STATUS_TEXT] ?? STATUS_TEXT[b.status]}</span>
        </div>
        <button className="x" onClick={close}><IconClose /></button>
      </div>
      <dl>
        {def.upgradable && !NODE_TYPES.has(b.type) && <><dt>Level</dt><dd><span className="lvl">{b.level}</span> / {MAX_LEVEL}</dd></>}
        {(cat === 'collector' || cat === 'machine') && <><dt>Geschwindigkeit</dt><dd>{fmtNum(speed, 2)} Bananen/s</dd></>}
        {cat === 'collector' && <>
          <dt>Arbeitsradius</dt><dd>{collectorRadius(def, b.level)} Felder</dd>
          <dt>Bananen im Radius</dt><dd>{fmtInt(sim.bananasInRadius(b))}</dd>
        </>}
        {cat === 'machine' && def.recipes && <>
          <dt>Rezepte</dt><dd>{RECIPES.filter((r) => r.machine === b.type).map((r) => `${STAGES[r.banana].short} + ${STAGES[r.ing].short} → ${STAGES[r.out].short}`).join(' · ')}</dd>
          <dt>Qualitätsbonus</dt><dd>×{fmtNum(qualityMult(b.level), 2)}</dd>
        </>}
        {cat === 'machine' && !def.recipes && <>
          <dt>Nimmt an</dt><dd>{(def.only || !def.outStage ? [def.inStage!] : Array.from({ length: def.outStage - def.inStage! }, (_, i) => def.inStage! + i)).map((s) => STAGES[s].short).join(' / ')}</dd>
          <dt>Gibt aus</dt><dd>{STAGES[def.outStage ?? def.inStage! + 1].short}</dd>
          {def.how && <><dt>So geht’s</dt><dd>{def.how}</dd></>}
          <dt>Qualitätsbonus</dt><dd>×{fmtNum(qualityMult(b.level), 2)}</dd>
        </>}
        {(cat === 'collector' || cat === 'machine') && <><dt>Strombedarf</dt><dd>{fmtNum(powerDemand(def, b.level), 0)} kW{sim.power.factor < 1 ? ` · Versorgung ${fmtPct(sim.power.factor, 0)}` : ''}</dd></>}
        {!!def.kw && <><dt>Stromerzeugung</dt><dd>+{def.kw} kW{def.id.startsWith('solar') ? ' (nur tagsüber)' : ''}</dd></>}
        {!!def.store && <><dt>Speicher</dt><dd>{fmtNum(sim.stats.battery ?? 0, 1)} / {fmtInt(sim.batteryCap)} kWh (alle Akkus zusammen)</dd></>}
        {cat === 'sell' && <><dt>Kapazität</dt><dd>{def.rate} Bananen/s</dd><dt>Verkauft</dt><dd>{fmtInt(b.processed)}</dd>{<><dt>🚚 LKW holt ab</dt><dd>{formatMoney(b.pend)} wartend · alle {TRUCK_EVERY[b.type] ?? 25} s</dd><dt>Markt</dt><dd>×{fmtNum(sim.standMult(b.type), 2)}{sim.standMult(b.type) < (b.type === 'port' ? 1.5 : 1) ? ' (viele gleiche Stände drücken den Preis)' : ''}</dd></>}</>}
        {(cat === 'collector' || cat === 'machine' || cat === 'sell') && <><dt>Durchsatz</dt><dd>{fmtNum(b.rate, 1)} / s{cat === 'sell' ? ` von max. ${def.rate}` : (cat === 'machine' && def.recipes ? '' : ` von max. ${fmtNum(speed, 1)}`)}</dd></>}
        {(cat === 'collector' || cat === 'machine') && <><dt>Auslastung</dt><dd>{fmtPct(Math.min(1, b.busy), 0)}</dd></>}
        {cat === 'machine' && def.recipes && <>
          <dt>Port A (grün)</dt><dd>Banane / Produkt über das Hauptband</dd>
          <dt>Port B (blau)</dt><dd>Zutat: {[...new Set(RECIPES.filter((r) => r.machine === b.type).map((r) => INGREDIENTS[r.ing - ING_BASE].name))].join(', ')}</dd>
          {(() => { const n = sim.recipeNeeds(b); return n.banana || n.ing.length ? <><dt>Es fehlt</dt><dd className="bad">{n.banana ? 'Bananen-Ware (Port A)' : n.ing.map((s) => STAGES[s].name).join(' oder ') + ' (Port B)'}</dd></> : null; })()}
        </>}
        {cat === 'machine' && !def.recipes && def.h > 1 && <><dt>Band anschließen</dt><dd>{b.type.startsWith('works') ? 'an einem der 3 grünen Eingänge – 3 Ausgänge gegenüber' : 'nur mittig an der grünen Pfeil-Seite (1 Band breit)'}</dd></>}
        {cat === 'machine' && <><dt>Eingang</dt><dd>{b.inBuf.length} / {bufferCap(speed)} {b.inBuf.length ? `(${stageSummary(b.inBuf)})` : ''}</dd></>}
        {(cat === 'collector' || cat === 'machine') && <><dt>Ausgang</dt><dd>{b.outBuf.length} / {bufferCap(speed)} {b.outBuf.length ? `(${stageSummary(b.outBuf)})` : ''}</dd></>}
        {cat === 'storage' && <><dt>Bestand</dt><dd>{fmtInt(b.inBuf.length)} / {fmtInt(def.capacity!)}</dd><dt>Inhalt</dt><dd>{stageSummary(b.inBuf)}</dd><dt>Ausgabe</dt><dd>{def.rate}/s</dd></>}
        {b.type === 'depot' && (() => {
          const st = sim.depotIng(b), g = INGREDIENTS[st - ING_BASE], open = sim.ingUnlocked(st);
          return <>
            <dt>Zutat</dt><dd><b>{g.name}</b> · {formatMoney(g.price)} pro Stück</dd>
            <dt>Status</dt><dd className={open && sim.money >= g.price ? '' : 'bad'}>{!open ? 'Noch nicht freigeschaltet (Shop 🛒)' : sim.money < g.price ? 'Kein Geld für die Bestellung' : b.status === 'blocked' ? 'Band voll – Zutat wird nicht nachbestellt' : 'Liefert'}</dd>
            <dt>Geliefert</dt><dd>{fmtInt(b.processed)} Stück</dd>
          </>;
        })()}
        {b.type === 'airport' && b.air && <>
          <dt>Flugzeug</dt><dd>{['Wird beladen', 'Rollt zum Start', 'Unterwegs', 'Im Landeanflug'][b.air.phase]}{b.air.phase === 0 && b.inBuf.length >= AIRPORT.minLoad ? ` · Abflug in ${Math.max(0, Math.ceil(AIRPORT.maxWait - b.air.wait))} s` : ''}</dd>
          <dt>Fracht im Terminal</dt><dd>{fmtInt(b.inBuf.length)} / {fmtInt(AIRPORT.terminalCap)} · Flug {fmtInt(Math.min(b.inBuf.length, AIRPORT.capacity))} / {AIRPORT.capacity}</dd>
          <dt>Inhalt</dt><dd>{stageSummary(b.inBuf)}</dd>
          <dt>Letzter Flug</dt><dd>{b.air.n ? `${fmtInt(b.air.n)} Stück · ${b.air.types} Sorte${b.air.types === 1 ? '' : 'n'} · ${formatMoney(b.air.value)} (davon Bonus ${formatMoney(b.air.bonus)})` : '–'}</dd>
          <dt>Boni</dt><dd>+{Math.round((AIRPORT.priceMult - 1) * 100)} % Luftfracht · +{Math.round(AIRPORT.comboPerType * 100)} % je weitere Sorte (bis {AIRPORT.comboMaxTypes}) · +{Math.round(AIRPORT.fullLoad * 100)} % volle Ladung</dd>
          <dt>Gesamt</dt><dd>{fmtInt(sim.stats.airFlights ?? 0)} Flüge · {formatMoney(sim.stats.airRevenue ?? 0)}</dd>
          <dt>Nimmt an</dt><dd>Ware ab {AIRPORT.minValue} $ von allen Seiten – keine Zutaten, keine Fusions-Kerne</dd>
        </>}
        {b.type === 'fusion' && <>
          <dt>Brennstoff</dt><dd>{b.inBuf.length} / {FUSION.hopper} Fusions-Bananen-Kerne</dd>
          <dt>Aktueller Kern</dt><dd>{b.progress > 0 ? `noch ${Math.ceil(b.progress)} s` : '–'}</dd>
          <dt>Leistung</dt><dd className={b.progress > 0 ? '' : 'bad'}>{b.progress > 0 ? `+${fmtInt(FUSION.kw)} kW · +${Math.round(FUSION.valueBonus * 100)} % Erlös · +${Math.round(FUSION.speedBonus * 100)} % Tempo` : 'Heruntergefahren – Fusions-Bananen-Kern fehlt!'}</dd>
          <dt>Verbrannt</dt><dd>{fmtInt(sim.stats.fuelBurned ?? 0)} Kerne</dd>
          <dt>Nimmt an</dt><dd>nur Fusions-Bananen-Kerne, von allen Seiten</dd>
        </>}
        {b.type === 'tunnelOut' && <><dt>Puffer</dt><dd>{b.outBuf.length} / {LOGISTIC_CAP}</dd></>}
        {NODE_TYPES.has(b.type) && <>
          <dt>Stufe</dt><dd>{BELT_TIERS[b.level - 1].name}</dd>
          <dt>Durchsatz</dt><dd>{fmtNum(beltThroughput(b.level - 1), 0)} Bananen/s pro Weg</dd>
          <dt>Unterwegs</dt><dd>{b.lanes.reduce((n, l) => n + l.length, 0)}</dd>
        </>}
        {b.type === 'tunnelIn' && <><dt>Verbindung</dt><dd>{b.link ? 'Mit Ausgang verbunden' : 'Kein Ausgang in Reichweite (6 Felder, gleiche Richtung)'}</dd><dt>Unterwegs</dt><dd>{b.transit.length}</dd></>}
        {(cat === 'collector' || cat === 'machine') && <><dt>Gesamt</dt><dd>{fmtInt(b.processed)} Bananen</dd></>}
        {upPrice !== null && <><dt>Upgrade-Kosten</dt><dd>{formatMoney(upPrice)}</dd></>}
      </dl>
      {b.type === 'depot' && (
        <div className="filter-pick">
          <small>Welche Zutat soll diese Station aus dem Shop liefern?</small>
          <div className="stage-chips">
            {INGREDIENTS.map((g, i) => (
              <button key={g.id} className={sim.depotIng(b) === ING_BASE + i ? 'active' : ''} disabled={!sim.ingUnlocked(ING_BASE + i)} onClick={() => engine.setFilter(b.id, ING_BASE + i)} title={sim.ingUnlocked(ING_BASE + i) ? `${formatMoney(g.price)} pro Stück` : 'Im Shop freischalten'}>
                <i style={{ background: g.color }} />{g.short}{sim.ingUnlocked(ING_BASE + i) ? '' : ' 🔒'}
              </button>
            ))}
          </div>
        </div>
      )}
      {(b.type === 'splitter' || b.type === 'filter') && (
        <div className="node-cfg">
          <small>Ausgänge</small>
          <div className="toggles">
            {['Vorne', 'Rechts', 'Links'].map((n, i) => (
              <button key={n} className={b.outMask & (1 << i) ? 'active' : ''} onClick={() => engine.nodeCfg(b.id, { outMask: b.outMask ^ (1 << i) })}>{n}</button>
            ))}
          </div>
        </div>
      )}
      {b.type === 'splitter' && (
        <div className="node-cfg">
          <small>Verteilung</small>
          <div className="seg wide">
            <button className={!b.prio ? 'active' : ''} onClick={() => engine.nodeCfg(b.id, { prio: false })}>Gleichmäßig</button>
            <button className={b.prio ? 'active' : ''} onClick={() => engine.nodeCfg(b.id, { prio: true })}>Vorne zuerst</button>
          </div>
          <small className="note">{b.prio ? 'Alles geht nach vorne. Erst wenn es dort staut, läuft der Rest zur Seite über.' : 'Reihum auf alle aktiven Ausgänge. Ist einer voll, bekommt der nächste die Banane.'}</small>
        </div>
      )}
      {b.type === 'merger' && (
        <div className="node-cfg">
          <small>Zusammenführen</small>
          <div className="seg wide">
            <button className={!b.prio ? 'active' : ''} onClick={() => engine.nodeCfg(b.id, { prio: false })}>Fair abwechselnd</button>
            <button className={b.prio ? 'active' : ''} onClick={() => engine.nodeCfg(b.id, { prio: true })}>Hinten hat Vorfahrt</button>
          </div>
          <small className="note">{b.prio ? 'Das Band von hinten geht immer vor – die Seiten füllen nur Lücken.' : 'Alle Eingänge kommen reihum dran.'}</small>
        </div>
      )}
      {b.type === 'crossing' && <p className="note">Bananen fahren geradeaus über die Kreuzung – von links nach rechts und von oben nach unten, ohne sich zu vermischen.</p>}
      {b.type === 'filter' && (
        <div className="filter-pick">
          <small>Geradeaus durchlassen (mehrere möglich) – alle anderen gehen zur Seite:</small>
          <div className="stage-chips">
            {STAGES.map((s, i) => (
              <button key={i} className={(b.filter >> i) & 1 ? 'active' : ''} onClick={() => engine.nodeCfg(b.id, { mask: b.filter ^ (1 << i) })} title={s.name}>
                <i style={{ background: s.color }} />{s.short}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="actions">
        {upPrice !== null && (
          <button className="btn" disabled={sim.money < upPrice} onClick={() => { if (engine.upgradeOne(b.id)) sfx.upgrade(); }}>
            <IconUp />{NODE_TYPES.has(b.type) ? `Auf ${BELT_TIERS[b.level].name} verbessern` : `Verbessern auf Level ${b.level + 1}`} – {formatMoney(upPrice)}
          </button>
        )}
        <button className="btn ghost" onClick={() => engine.rotateTool()}><IconRotate />Drehen</button>
        <button className="btn ghost" onClick={() => engine.startMove()}><IconMove />Verschieben</button>
        <button className="btn ghost" onClick={() => engine.toggleSelection()}><IconPower />{b.enabled ? 'Deaktivieren' : 'Aktivieren'}</button>
        <button className="btn ghost" onClick={() => engine.copySelection()}><IconCopy />Kopieren</button>
        <button className="btn danger" onClick={() => { sfx.build(); engine.demolishSelection(); }}><IconTrash />Abreißen (+{formatMoney(b.invested)})</button>
      </div>
    </aside>
  );
}
