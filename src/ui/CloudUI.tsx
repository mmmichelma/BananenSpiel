/*
 * Konto & Freunde im claude.ai-Link: Anmeldung über das Claude-Konto, Fabrik online gespeichert,
 * Freundesliste, wer gerade da ist, Mitspielen per Klick, Rangliste.
 */
import { useEffect, useState } from 'react';
import type { Engine } from '../engine';
import { Modal } from './Modals';
import { fmtInt, formatMoney } from './format';

// Wer gerade da ist und wessen Fabrik offen ist – zum direkten Mitspielen (geht ohne Online-Speichern)
function OpenGames({ engine, onClose, busy, setBusy }: { engine: Engine; onClose: () => void; busy: boolean; setBusy: (b: boolean) => void }) {
  const games = engine.roomGames.filter((g) => g.code !== engine.roomCode);
  const people = engine.lobby ? engine.lobby.people.filter((p) => p.id !== engine.roomMe?.id) : [];
  const join = async (g: (typeof games)[number]) => {
    setBusy(true);
    try { await engine.joinRoomGame(g); onClose(); } catch (e) { engine.toast('Mitspielen: ' + (e as Error).message, 'bad'); }
    setBusy(false);
  };
  return (
    <section className="robot-card">
      <div className="robot-head"><span className="robot-ico">🏭</span><div><b>Offene Fabriken ({games.length})</b><small>Ein Klick, und du spielst in der Fabrik mit. {people.length ? `Gerade online: ${people.map((p) => p.name).join(', ')}` : 'Gerade ist niemand sonst online.'}</small></div></div>
      {!games.length && <p className="note">Noch ist keine Fabrik offen. Wer mitspielen lassen will, öffnet seine Fabrik („Meine Fabrik für Freunde öffnen“ oder unter „Mehrspieler“).</p>}
      {games.map((g) => (
        <div key={g.code} className="shop-row">
          <span className="shop-ico" style={{ borderColor: '#3fae4b' }}>🟢</span>
          <div className="shop-main"><b>{g.name}</b><small>{g.n} {g.n === 1 ? 'Spieler' : 'Spieler'} in dieser Fabrik</small></div>
          <button className="btn small" disabled={busy} onClick={() => join(g)}>Mitspielen</button>
        </div>
      ))}
      {!engine.roomMode && engine.roomAvailable && <div className="robot-actions"><button className="btn ghost" disabled={busy} onClick={() => { setBusy(true); engine.hostRoom(false).then(() => { engine.toast('Deine Fabrik ist offen – andere können jetzt mitspielen.', 'good'); }).catch((e) => engine.toast('Öffnen fehlgeschlagen: ' + (e as Error).message, 'bad')).finally(() => setBusy(false)); }}>Meine Fabrik für andere öffnen</button></div>}
    </section>
  );
}

export function CloudModal({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  const c = engine.cloud;
  const [name, setName] = useState(engine.cloudName);
  const [q, setQ] = useState('');
  const [, tick] = useState(0);
  const [busy, setBusy] = useState(false);
  const refresh = () => tick((x) => x + 1);
  useEffect(() => { if (engine.cloudReady) c.loadPlayers().then(refresh); }, []);

  if (!engine.cloudReady) {
    return (
      <Modal title="Konto & Freunde" onClose={onClose}>
        <div className="robots">
          <p><b>Online-Konto ist für dich gerade nicht freigeschaltet.</b></p>
          <p>Claude erlaubt das Online-Konto auf dieser Seite nur Leuten, die der Besitzer eingeladen hat. Wer nur über einen öffentlichen Link kommt, darf hier nichts speichern – das ist eine Regel von Claude, kein Fehler im Spiel.</p>
          <p><b>So klappt es:</b> Der Besitzer öffnet oben rechts „Teilen“ und lädt dich mit deiner E-Mail-Adresse als <b>Bearbeiter</b> ein. Danach diese Seite neu laden – dann bist du automatisch angemeldet. Du musst bei claude.ai eingeloggt sein.</p>
          <p className="note">Bis dahin kannst du ganz normal spielen: Deine Fabrik wird in diesem Browser gespeichert. Mitspielen geht trotzdem – hier:</p>
          <OpenGames engine={engine} onClose={onClose} busy={busy} setBusy={setBusy} />
        </div>
      </Modal>
    );
  }

  const online = new Map(engine.lobby ? engine.lobby.people.map((p) => [p.id, p.name]) : []);
  const gameOf = (id: string) => engine.roomGames.find((g) => g.owner === id);
  const players = c.players;
  const byId = new Map(players.map((p) => [p.id, p]));
  const friends = c.friends.map((id) => byId.get(id) || { id, name: online.get(id) || 'Spieler', sold: 0, revenue: 0, seen: 0 });
  const others = [...players, ...[...online].filter(([id]) => !byId.has(id)).map(([id, n]) => ({ id, name: n, sold: 0, revenue: 0, seen: 0 }))]
    .filter((p) => p.id !== c.id && !c.friends.includes(p.id) && (!q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase())))
    .slice(0, 12);
  const top = [...players].sort((a, b) => b.sold - a.sold).slice(0, 10);
  const join = async (id: string) => {
    const g = gameOf(id);
    if (!g) return;
    setBusy(true);
    try { await engine.joinRoomGame(g); onClose(); } catch (e) { engine.toast('Mitspielen: ' + (e as Error).message, 'bad'); }
    setBusy(false);
  };
  const ago = (t: number) => { if (!t) return ''; const m = Math.floor((Date.now() - t) / 60000); return m < 2 ? 'gerade eben' : m < 60 ? `vor ${m} Min.` : m < 1440 ? `vor ${Math.floor(m / 60)} Std.` : `vor ${Math.floor(m / 1440)} Tagen`; };

  return (
    <Modal title="Konto & Freunde" onClose={onClose} wide>
      <div className="robots">
        <section className="robot-card">
          <div className="robot-head"><span className="robot-ico">👤</span><div>
            <b>Angemeldet mit deinem Claude-Konto</b>
            <small>{c.writable
              ? `Deine Fabrik wird online gespeichert${engine.cloudSavedAt ? ` (zuletzt ${ago(engine.cloudSavedAt)})` : ''} – auf jedem Gerät, auf dem du diese Seite öffnest.`
              : 'Du darfst auf dieser Seite nichts online speichern: Deine Fabrik bleibt in diesem Browser. Der Besitzer muss dich im „Teilen“-Menü per E-Mail als Bearbeiter einladen.'}</small>
          </div></div>
          <label className="room-name">Spielername
            <span>
              <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="Name" />
              <button className="btn small ghost" disabled={!name.trim() || name.trim() === engine.cloudName} onClick={() => { engine.setRoomName(name); engine.toast('Name gespeichert.', 'good'); refresh(); }}>Speichern</button>
            </span>
          </label>
          {c.writable && <div className="robot-actions"><button className="btn ghost" onClick={() => { engine.cloudSave(true).then(() => { engine.toast('Online gespeichert.', 'good'); refresh(); }); }}>Jetzt online speichern</button></div>}
        </section>

        <OpenGames engine={engine} onClose={onClose} busy={busy} setBusy={setBusy} />

        <section className="robot-card">
          <div className="robot-head"><span className="robot-ico">🤝</span><div><b>Freunde ({friends.length})</b><small>Grün = gerade da. Hat ein Freund seine Fabrik geöffnet, kannst du direkt mitspielen.</small></div></div>
          {!friends.length && <p className="note">Noch keine Freunde. Suche unten nach Spielern und füge sie hinzu.</p>}
          {friends.map((f) => {
            const on = online.has(f.id), g = gameOf(f.id);
            return (
              <div key={f.id} className="shop-row">
                <span className="shop-ico" style={{ borderColor: on ? '#3fae4b' : '#555' }}>{on ? '🟢' : '⚪'}</span>
                <div className="shop-main"><b>{online.get(f.id) || f.name}</b><small>{on ? (g ? 'Spielt gerade – Fabrik ist offen' : 'Gerade da') : f.seen ? `Zuletzt ${ago(f.seen)}` : 'Offline'} · {fmtInt(f.sold)} Bananen verkauft</small></div>
                {g && <button className="btn small" disabled={busy || engine.roomCode === g.code} onClick={() => join(f.id)}>Mitspielen</button>}
                <button className="btn small ghost" onClick={() => { c.removeFriend(f.id).then(refresh); }}>Entfernen</button>
              </div>
            );
          })}
          {!engine.roomMode && <div className="robot-actions"><button className="btn ghost" onClick={() => { engine.hostRoom(false).then(() => { engine.toast('Deine Fabrik ist offen – Freunde können jetzt mitspielen.', 'good'); refresh(); }); }}>Meine Fabrik für Freunde öffnen</button></div>}
        </section>

        <section className="robot-card">
          <div className="robot-head"><span className="robot-ico">🔎</span><div><b>Spieler finden</b><small>Alle, die dieses Spiel über diesen Link spielen.</small></div></div>
          <input className="cloud-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name suchen …" maxLength={16} />
          {!others.length && <p className="note">Keine weiteren Spieler gefunden.</p>}
          {others.map((p) => (
            <div key={p.id} className="shop-row">
              <span className="shop-ico" style={{ borderColor: online.has(p.id) ? '#3fae4b' : '#555' }}>{online.has(p.id) ? '🟢' : '⚪'}</span>
              <div className="shop-main"><b>{p.name}</b><small>{fmtInt(p.sold)} Bananen verkauft</small></div>
              <button className="btn small" disabled={!c.writable} onClick={() => { c.addFriend(p.id).then(() => { engine.toast(`${p.name} ist jetzt dein Freund.`, 'good'); refresh(); }); }}>Als Freund</button>
            </div>
          ))}
        </section>

        <section className="robot-card">
          <div className="robot-head"><span className="robot-ico">🏆</span><div><b>Rangliste</b><small>Verkaufte Bananen aller Spieler dieses Links.</small></div></div>
          <table className="an-table"><tbody>
            {top.map((p, i) => <tr key={p.id}><td>{i + 1}.</td><td><b>{p.name}</b>{p.id === c.id ? ' (du)' : ''}</td><td>{fmtInt(p.sold)} Bananen</td><td>{formatMoney(p.revenue)}</td></tr>)}
          </tbody></table>
          {!top.length && <p className="note">Noch niemand in der Rangliste.</p>}
        </section>
      </div>
    </Modal>
  );
}
