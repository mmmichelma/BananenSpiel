/*
 * Mehrspieler im Browser: Partie eröffnen, offenen Partien beitreten, verlassen.
 */
import { useEffect, useState } from 'react';
import type { Engine } from '../engine';
import { Modal } from './Modals';
import { fmtInt, formatMoney } from './format';

// Rangliste: von Hand verkaufte Bananen, verdientes Geld und gebaute Teile pro Spieler
export function ranking(engine: Engine) {
  const names = new Map(engine.players.map((p) => [p.id, p.name]));
  return Object.entries(engine.sim.manuals)
    .filter(([id, m]) => id !== 'me' && ((m.sold ?? 0) > 0 || (m.built ?? 0) > 0 || names.has(id)))
    .map(([id, m]) => ({ id, name: names.get(id) || 'Spieler (weg)', online: names.has(id), sold: m.sold ?? 0, earned: m.earned ?? 0, built: m.built ?? 0, score: (m.earned ?? 0) + (m.built ?? 0) * 5 }))
    .sort((a, b) => b.score - a.score);
}

function Leaderboard({ engine }: { engine: Engine }) {
  const rows = ranking(engine);
  if (!rows.length) return null;
  return (
    <div className="rank">
      <h4>Rangliste</h4>
      <div className="rank-row rank-head"><span>#</span><span>Spieler</span><span>Von Hand</span><span>Gebaut</span></div>
      {rows.map((r, i) => (
        <div key={r.id} className={'rank-row' + (r.id === engine.pid ? ' me' : '') + (r.online ? '' : ' away')}>
          <span>{i === 0 ? '👑' : i + 1}</span><span>{r.name}</span><span>{fmtInt(r.sold)} · {formatMoney(r.earned)}</span><span>{fmtInt(r.built)}</span>
        </div>
      ))}
      <p className="note">Punkte = von Hand verdientes Geld + 5 je gebautem Teil. Die Fabrik gehört allen zusammen.</p>
    </div>
  );
}

export function RoomModal({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  const [name, setName] = useState(engine.roomMe?.name || '');
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); onClose(); } catch (e) { engine.toast('Mehrspieler: ' + (e as Error).message, 'bad'); }
    setBusy(false);
  };
  // Solange das Fenster offen ist, im Hintergrund alle paar Sekunden neu verbinden – sobald Claude den Zugang freigibt, geht es von selbst weiter
  useEffect(() => {
    if (engine.roomAvailable !== false) return;
    const id = window.setInterval(() => { if (!engine.roomAvailable) engine.retryRoom(); }, 5000);
    return () => window.clearInterval(id);
  }, [engine.roomAvailable]);
  if (engine.roomAvailable === null) return <Modal title="Mehrspieler" onClose={onClose}><p className="note">Verbinde …</p></Modal>;
  if (!engine.roomAvailable) {
    return (
      <Modal title="Mehrspieler" onClose={onClose}>
        <p><b>Fast geschafft – du musst nur noch bei Claude angemeldet sein.</b></p>
        <ol className="help-steps">
          <li>In der Claude-App oder auf claude.ai oben <b>anmelden</b>.</li>
          <li>Den Spiel-Link <b>nochmal öffnen</b> – am besten direkt aus der Claude-App.</li>
          <li>Funktioniert es immer noch? Der Besitzer muss dich im „Teilen“-Menü mit deiner <b>E-Mail-Adresse einladen</b>.</li>
        </ol>
        <p className="note">Dieses Fenster verbindet sich alle paar Sekunden von selbst neu – sobald es klappt, siehst du hier die offenen Fabriken. Bis dahin kannst du ganz normal allein spielen.</p>
        <div className="robot-actions"><button className="btn" onClick={() => { engine.retryRoom(); }}>Jetzt neu verbinden</button></div>
      </Modal>
    );
  }
  const games = engine.roomGames.filter((g) => g.code !== engine.roomCode);
  return (
    <Modal title="Mehrspieler" onClose={onClose}>
      <div className="room">
        <label className="room-name">Dein Name
          <span>
            <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="Name" />
            <button className="btn small ghost" disabled={busy || !name.trim() || name.trim() === engine.roomMe?.name || engine.roomMode} onClick={() => engine.setRoomName(name)}>Speichern</button>
          </span>
        </label>

        {engine.roomMode ? (
          <div className="room-in">
            <p>{engine.mode === 'host'
              ? <>Deine Fabrik ist <b>offen</b>. Freunde sehen sie unter „Offene Fabriken“, wenn sie diese Seite öffnen.</>
              : <>Du spielst in der Fabrik von <b>{engine.worldOwnerName}</b>.</>}</p>
            <div className="invite">
              <span>Einladungscode</span>
              <b>{engine.roomCode.toUpperCase()}</b>
              <button className="btn small ghost" onClick={() => { navigator.clipboard?.writeText(engine.roomCode.toUpperCase()).then(() => setCopied(true)).catch(() => {}); }}>{copied ? 'Kopiert ✓' : 'Kopieren'}</button>
              {engine.mode === 'host' && <small>{engine.roomPrivate ? 'Privat: nur wer den Code hat, kann beitreten.' : 'Öffentlich: steht auch unter „Offene Fabriken“.'}</small>}
            </div>
            {!engine.netOk && <p className="note bad-note">Verbindung unterbrochen – es wird automatisch neu verbunden …</p>}
            <p className="note">Mitspieler: {engine.players.map((p) => p.name).join(', ') || '–'}</p>
            <Leaderboard engine={engine} />
            <button className="btn danger wide-btn" disabled={busy} onClick={() => act(() => engine.leaveRoom())}>
              {engine.mode === 'host' ? 'Fabrik schließen (allein weiterspielen)' : 'Verlassen – zurück in meine Fabrik'}
            </button>
          </div>
        ) : (
          <div className="room-host">
            <button className="btn" disabled={busy} onClick={() => act(() => engine.hostRoom(false))}>Fabrik öffentlich öffnen</button>
            <button className="btn ghost" disabled={busy} onClick={() => act(() => engine.hostRoom(true))}>Private Partie (nur mit Code)</button>
          </div>
        )}

        <form className="room-code" onSubmit={(e) => { e.preventDefault(); act(() => engine.joinByCode(code)); }}>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Einladungscode, z. B. K7MQ2" maxLength={8} spellCheck={false} />
          <button className="btn small" type="submit" disabled={busy || code.trim().length < 4}>Beitreten</button>
        </form>
        <h4>Offene Fabriken</h4>
        {!games.length && <p className="note">Gerade ist keine andere Fabrik offen. Wenn ein Freund seine Fabrik öffnet, erscheint sie hier.</p>}
        <div className="room-list">
          {games.map((g) => (
            <div key={g.code} className="room-game">
              <span><b>{g.name}</b> <small>{g.n} {g.n === 1 ? 'Spieler' : 'Spieler'}</small></span>
              <button className="btn small" disabled={busy} onClick={() => act(() => engine.joinRoomGame(g))}>Beitreten</button>
            </div>
          ))}
        </div>
        <p className="note">So spielen deine Freunde mit: Teile diese Seite über „Teilen“ mit ihnen. Sie öffnen sie, klicken auf „Mehrspieler“ und treten deiner Fabrik bei. Geht der Gastgeber, übernimmt automatisch ein Mitspieler – die Fabrik läuft weiter. Wer die Seite neu lädt, kommt von selbst zurück.</p>
      </div>
    </Modal>
  );
}
