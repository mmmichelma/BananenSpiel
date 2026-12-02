/*
 * Hauptmenü (Titelbildschirm): erscheint beim Start. Hinter dem Menü kreist die Kamera um die Fabrik.
 */
import { useEffect, useState } from 'react';
import type { Engine } from '../engine';
import { TOTAL } from '../sim/defs';
import { fmtInt, formatMoney } from './format';
import { NewGameOptions } from './NewGameOptions';
import { ls } from '../storage/local';

const SOLO = import.meta.env.VITE_SOLO === '1';

// Anmeldung im claude.ai-Link: Spielername + Claude-Konto (Online-Speichern, wenn Claude es erlaubt)
function LoginBox({ engine, onDone }: { engine: Engine; onDone: () => void }) {
  const [name, setName] = useState(ls.get('bm-room-name') || '');
  const ok = name.trim().length >= 2;
  const c = engine.cloud;
  const status = engine.cloudReady && c.writable
    ? '✓ Claude-Konto erkannt: Deine Fabrik wird online gespeichert und ist auf jedem Gerät da.'
    : engine.cloudReady
      ? 'Claude-Konto erkannt, aber Online-Speichern ist für dich nicht freigegeben (der Besitzer muss dich per E-Mail als Bearbeiter einladen). Deine Fabrik bleibt in diesem Browser.'
      : 'Mit deinem Claude-Konto wirst du automatisch angemeldet. Ist keins erkennbar, spielst du mit deinem Namen und die Fabrik bleibt in diesem Browser.';
  return (
    <form className="title-login" onSubmit={(e) => { e.preventDefault(); if (!ok) return; engine.setRoomName(name.trim()); ls.set('bm-login', '1'); onDone(); }}>
      <b>Anmelden</b>
      <label>Spielername
        <input value={name} maxLength={16} autoFocus placeholder="z. B. BananenBoss" onChange={(e) => setName(e.target.value)} />
      </label>
      <button className="btn big" type="submit" disabled={!ok}>Anmelden & spielen</button>
      <small>{status}</small>
    </form>
  );
}

const FACTS = [
  'Wusstest du? Botanisch sind Bananen Beeren – Erdbeeren dagegen nicht.',
  'Wusstest du? Die Bananenstaude ist kein Baum, sondern die größte krautige Pflanze der Erde.',
  'Wusstest du? Weltweit werden jedes Jahr über 100 Millionen Tonnen Bananen geerntet.',
  'Wusstest du? Fast alle Bananen im Supermarkt gehören zur Sorte Cavendish.',
  'Wusstest du? Bananen sind ganz leicht radioaktiv – wegen ihres Kaliums. Harmlos!',
  'Wusstest du? Bananen wachsen krumm, weil sie dem Licht entgegen nach oben wachsen.',
  'Tipp: Ohne Solarmodul läuft keine Maschine. Strom zuerst!',
  'Tipp: Die Fabrik-Analyse (📊) zeigt dir, wo es stockt.',
  'Tipp: Mit Strg+C und Strg+V kopierst du ganze Produktionslinien.',
];
export function TitleScreen({ engine, onSettings, onHelp }: { engine: Engine; onSettings: () => void; onHelp: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const [opts, setOpts] = useState(false);
  const [steam, setSteam] = useState<string | null>(null);
  const d = engine.desktop;
  useEffect(() => { d?.steamInfo().then((i) => setSteam(i.available ? (i.name || '') : null)).catch(() => {}); }, [d]);
  const sim = engine.sim;
  const hasSave = sim.stats.time > 5 || sim.stats.sold > 0;
  const [logged, setLogged] = useState(!SOLO || ls.get('bm-login') === '1');
  if (!logged) {
    return (
      <div className="title-screen">
        <div className="title-card">
          <div className="title-logo">
            <svg width="92" height="92" viewBox="0 0 64 64" aria-hidden><path d="M8 38 Q30 60 56 20 Q51 15 46 20 Q34 44 10 32 Z" fill="#ffd21f" stroke="#a07800" strokeWidth="3" /></svg>
            <div><h1>BANANA<br />MOUNTAIN</h1><p>Fabrik-Simulator · 1.000.000 Bananen</p></div>
          </div>
          <LoginBox engine={engine} onDone={() => setLogged(true)} />
        </div>
      </div>
    );
  }
  return (
    <div className="title-screen">
      <div className="title-card">
        <div className="title-logo">
          <svg width="92" height="92" viewBox="0 0 64 64" aria-hidden><path d="M8 38 Q30 60 56 20 Q51 15 46 20 Q34 44 10 32 Z" fill="#ffd21f" stroke="#a07800" strokeWidth="3" /></svg>
          <div><h1>BANANA<br />MOUNTAIN</h1><p>Fabrik-Simulator · 1.000.000 Bananen</p></div>
        </div>
        {SOLO && (
          <div className="title-user">
            <span>{engine.cloudReady && engine.cloud.writable ? '🟢 Angemeldet (online gespeichert)' : '🟡 Angemeldet (nur dieser Browser)'}</span>
            <b>{ls.get('bm-room-name') || engine.roomMe?.name || 'Spieler'}</b>
            <button className="btn small ghost" onClick={() => { ls.set('bm-login', '0'); setLogged(false); }}>Abmelden / Name ändern</button>
          </div>
        )}
        {hasSave && (
          <div className="title-save">
            <span>Dein Spielstand</span>
            <b>{formatMoney(sim.money)}</b>
            <small>{fmtInt(sim.stats.sold)} von {fmtInt(TOTAL)} Bananen verkauft</small>
          </div>
        )}
        <div className="title-buttons">
          <button className="btn big" autoFocus onClick={() => engine.startFromTitle()}>{hasSave ? 'Weiterspielen' : 'Spiel starten'}</button>
          {!opts && <button className="btn ghost" onClick={() => setOpts(true)}>Neues Spiel: Karte & Szenario</button>}
          {opts && <><NewGameOptions engine={engine} /><div className="confirm"><button className="btn" onClick={() => { engine.newGame().then(() => { engine.restartTutorial(); engine.startFromTitle(); }); }}>Start</button><button className="btn ghost" onClick={() => { engine.newGame(true).then(() => { engine.skipTutorial(); engine.startFromTitle(); }); }}>Kreativ</button><button className="btn ghost" onClick={() => setOpts(false)}>Abbrechen</button></div></>}
          {!hasSave && <button className="btn ghost" onClick={() => { engine.newGame(true).then(() => { engine.skipTutorial(); engine.startFromTitle(); }); }}>Kreativmodus (alles frei, Geld-Codes)</button>}
          {hasSave && (!confirm
            ? <button className="btn ghost" onClick={() => setConfirm(true)}>Neues Spiel</button>
            : <div className="confirm"><span>Den alten Spielstand löschen?</span><button className="btn danger" onClick={() => { engine.newGame().then(() => { engine.restartTutorial(); engine.startFromTitle(); }); }}>Ja, normal</button><button className="btn ghost" onClick={() => { engine.newGame(true).then(() => { engine.skipTutorial(); engine.startFromTitle(); }); }}>Kreativmodus</button><button className="btn ghost" onClick={() => setConfirm(false)}>Nein</button></div>)}
          <button className="btn ghost" onClick={onSettings}>Einstellungen</button>
          <button className="btn ghost" onClick={onHelp}>Steuerung</button>
          {d && <button className="btn ghost" onClick={() => { engine.save().finally(() => d.quit()); }}>Beenden</button>}
        </div>
        <small className="title-fact">{FACTS[Math.floor(Date.now() / 60000) % FACTS.length]}</small>
        <small className="title-foot">{steam !== null ? `Steam verbunden${steam ? ` · ${steam}` : ''}` : d ? 'Steam nicht verbunden – Erfolge werden nicht übertragen' : ''}</small>
      </div>
    </div>
  );
}
