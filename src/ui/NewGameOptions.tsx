/*
 * Auswahl für ein neues Spiel: Karte (Form des Bergs) und Szenario (Aufgabe mit Zeitlimit).
 */
import { useState } from 'react';
import type { Engine } from '../engine';
import { MAPS, SCENARIOS } from '../sim/defs';

export function NewGameOptions({ engine }: { engine: Engine }) {
  const [map, setMap] = useState(engine.optMap);
  const [lvl, setLvl] = useState(engine.optLevel);
  const [scn, setScn] = useState(engine.optScn);
  const pickMap = (v: string) => { engine.optMap = v; setMap(v); };
  const pickScn = (v: string) => { engine.optScn = v; setScn(v); };
  const m = MAPS.find((x) => x.id === map)!;
  const s = SCENARIOS.find((x) => x.id === scn);
  return (
    <div className="newopts">
      <div className="set-row"><span>Level</span>
        <div className="seg">
          <button className={lvl === 1 ? 'active' : ''} onClick={() => { engine.optLevel = 1; setLvl(1); }}>Level 1 · 3 Mio</button>
          <button className={lvl === 2 ? 'active' : ''} onClick={() => { engine.optLevel = 2; setLvl(2); }}>Level 2 · 10 Mio</button>
        </div>
      </div>
      <small className="note">{lvl === 2 ? 'Level 2: ein riesiger Berg mit 10 Millionen Bananen – du brauchst die ganz großen Anlagen.' : 'Level 1: der normale Berg mit 3 Millionen Bananen.'}</small>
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
