/*
 * Auswahl für ein neues Spiel: Karte (Form des Bergs) und Szenario (Aufgabe mit Zeitlimit).
 */
import { useState } from 'react';
import type { Engine } from '../engine';
import { MAPS, SCENARIOS } from '../sim/defs';

export function NewGameOptions({ engine }: { engine: Engine }) {
  const [map, setMap] = useState(engine.optMap);
  const [scn, setScn] = useState(engine.optScn);
  const pickMap = (v: string) => { engine.optMap = v; setMap(v); };
  const pickScn = (v: string) => { engine.optScn = v; setScn(v); };
  const m = MAPS.find((x) => x.id === map)!;
  const s = SCENARIOS.find((x) => x.id === scn);
  return (
    <div className="newopts">
      <div className="set-row"><span>Karte</span>
        <div className="seg">{MAPS.map((x) => <button key={x.id} className={map === x.id ? 'active' : ''} onClick={() => pickMap(x.id)}>{x.name}</button>)}</div>
      </div>
      <small className="note">{m.desc}</small>
      <div className="set-row"><span>Szenario</span>
        <div className="seg"><button className={!scn ? 'active' : ''} onClick={() => pickScn('')}>Frei spielen</button>{SCENARIOS.map((x) => <button key={x.id} className={scn === x.id ? 'active' : ''} onClick={() => pickScn(x.id)}>{x.name}</button>)}</div>
      </div>
      <small className="note">{s ? s.desc : 'Kein Zeitlimit – spiele in deinem Tempo.'}</small>
    </div>
  );
}
