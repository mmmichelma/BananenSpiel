import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Engine } from './engine';
import { TopBar } from './ui/TopBar';
import { BuildBar } from './ui/BuildBar';
import { InfoPanel } from './ui/InfoPanel';
import { PeelPanel } from './ui/PeelPanel';
import { SkillModal } from './ui/Skills';
import { LookEditor } from './ui/LookEditor';
import { StatsModal, MenuModal, EndScreen, hintFor } from './ui/Modals';
import { formatMoney, fmtInt } from './ui/format';
import { stageValue } from './sim/sim';
import { IconCrate, IconClose } from './ui/Icons';
import { sfx } from './ui/sound';
import { StartScreen, FriendsModal, PlayersBar, ChatBox } from './ui/OnlineUI';
import { SettingsModal } from './ui/Settings';
import { TouchControls } from './ui/Touch';
import { RoomModal } from './ui/RoomUI';
import { GoalsModal, GoalTracker } from './ui/Goals';
import { HelpModal } from './ui/Help';
import { RobotsModal } from './ui/Robots';
import { ResearchModal } from './ui/Research';
import { AnalysisModal } from './ui/Analysis';
import { EconomyModal } from './ui/Economy';
import { HeldBananas } from './ui/HeldBananas';
import { CloudModal } from './ui/CloudUI';
import { TitleScreen } from './ui/Title';
import { Minimap } from './ui/Minimap';

export const SOLO = import.meta.env.VITE_SOLO === '1';
// Gerät erkennen: Touch-Bedienung und kleine Bildschirme bekommen eine eigene Anordnung
function deviceClasses() {
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const compact = window.innerHeight < 600 || window.innerWidth < 1400;
  const small = window.innerHeight < 600 || window.innerWidth < 1000;
  const portrait = touch && window.innerHeight > window.innerWidth * 1.15;
  const c = document.documentElement.classList;
  c.toggle('touch', touch); c.toggle('compact', compact); c.toggle('portrait', portrait);
  return { touch, compact, portrait, small };
}
deviceClasses();
window.addEventListener('resize', deviceClasses);
const engine = new Engine();
(window as unknown as { __bm: Engine }).__bm = engine;

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [modal, setModal] = useState<'none' | 'stats' | 'menu' | 'friends' | 'settings' | 'room' | 'goals' | 'help' | 'robots' | 'research' | 'analysis' | 'economy' | 'cloud'>('none');
  const [needLogin, setNeedLogin] = useState(false);
  const [endSeen, setEndSeen] = useState(false);
  const [endReady, setEndReady] = useState(false); // Abschlussbild erst nach der Feuerwerks-Show
  useEffect(() => { if (!engine.sim.finished) { setEndReady(false); return; } const t = setTimeout(() => setEndReady(true), 9000); return () => clearTimeout(t); }, [engine.sim.finished]);
  const [hideHint, setHideHint] = useState<string | null>(null);
  const [rotateOk, setRotateOk] = useState(false);
  const dev = deviceClasses();
  useSyncExternalStore(engine.subscribe, engine.getVersion);

  useEffect(() => {
    let alive = true;
    if (!canvas.current) return;
    engine.attach(canvas.current);
    // Solo-Version (ohne Server): direkt offline starten
    if (SOLO) {
      engine.paused = true; // mit dem Hauptmenü beginnen
      engine.startOffline().then(() => { if (alive) setReady(true); engine.initRoom(); engine.initCloud(); engine.syncAchievements(); });
      return () => { alive = false; engine.detach(); };
    }
    // Angemeldet geblieben? Dann direkt in die eigene Fabrik
    engine.net.resume().then(async (me) => {
      if (!alive) return;
      if (me) {
        try { await engine.startOnline(); setReady(true); return; } catch (e) { engine.toast('Online-Fabrik konnte nicht geladen werden: ' + (e as Error).message, 'bad'); }
      }
      setNeedLogin(true);
    });
    return () => { alive = false; engine.detach(); };
  }, []);

  // Kleiner Klang, wenn die Fabrik Geld verdient
  const lastRev = useRef(0);
  useEffect(() => {
    const id = setInterval(() => {
      const r = engine.sim.stats.revenue;
      if (r > lastRev.current + 0.5 && engine.sim.stats.factorySold > 0) sfx.coin();
      lastRev.current = r;
    }, 1600);
    return () => clearInterval(id);
  }, []);

  const sim = engine.sim;
  const hint = ready && engine.settings.hints ? hintFor(engine) : null;
  const salvage = sim.salvage;

  return (
    <div className={'app' + (engine.photo ? ' photo' : '')}>
      <canvas ref={canvas} className="game-canvas" />
      {engine.banner && <div key={engine.banner.id} className="banner"><b>{engine.banner.text}</b>{engine.banner.sub && <small>{engine.banner.sub}</small>}</div>}
      {needLogin && !ready && <StartScreen engine={engine} onDone={() => { setNeedLogin(false); setReady(true); }} />}
      {!ready && !needLogin && (
        <div className="loading">
          <svg width="80" height="80" viewBox="0 0 64 64" aria-hidden><path d="M8 38 Q30 60 56 20 Q51 15 46 20 Q34 44 10 32 Z" fill="#ffd21f" stroke="#a07800" strokeWidth="3" /></svg>
          <b>Banana Mountain</b>
          <span>Der Bananenberg wird aufgeschüttet …</span>
        </div>
      )}
      {ready && (engine.lookOpen || !engine.settings.lookDone) && <LookEditor engine={engine} onClose={() => { engine.lookOpen = false; engine.emit(); }} />}
      {ready && engine.paused && modal === 'none' && <TitleScreen engine={engine} onSettings={() => setModal('settings')} onHelp={() => setModal('help')} onFriends={() => setModal('friends')} />}
      {ready && engine.paused && (modal === 'settings' || modal === 'help' || modal === 'friends') && (
        <>
          {modal === 'settings' && <SettingsModal engine={engine} onClose={() => setModal('none')} />}
          {modal === 'help' && <HelpModal engine={engine} onClose={() => setModal('none')} />}
          {modal === 'friends' && <FriendsModal engine={engine} onClose={() => setModal('none')} />}
        </>
      )}
      {ready && !engine.paused && (
        <>
          <TopBar engine={engine} onStats={() => setModal('stats')} onMenu={() => setModal('menu')} onFriends={() => setModal('friends')} onSettings={() => setModal('settings')} onRoom={() => setModal('room')} onGoals={() => setModal('goals')} onHelp={() => setModal('help')} onRobots={() => setModal('robots')} onResearch={() => setModal('research')} onAnalysis={() => setModal('analysis')} onEconomy={() => setModal('economy')} onCloud={() => setModal('cloud')} />
          {!dev.small && <GoalTracker engine={engine} onOpen={() => setModal('goals')} />}
          {dev.portrait && !rotateOk && (
            <div className="rotate-hint" onClick={() => setRotateOk(true)}>
              <b>📱↻ Dreh dein Gerät quer</b><span>So siehst du viel mehr von deiner Fabrik. (Antippen zum Schließen)</span>
            </div>
          )}
          <TouchControls engine={engine} />
          {engine.view === 'build' && !dev.small && <Minimap engine={engine} />}
          {engine.hold && <div className="pause-overlay" onClick={() => engine.togglePause()}><b>Pausiert</b><span>P oder Klick zum Weiterspielen</span></div>}
          <PlayersBar engine={engine} />
          <ChatBox engine={engine} />
          {engine.tut && (
            <div className="tut" key={engine.tut.i}>
              <div className="tut-head"><small>Tutorial · Schritt {engine.tut.i + 1} von {engine.tut.n}</small><button className="tut-skip" onClick={() => engine.skipTutorial()}>Überspringen</button></div>
              <b>{engine.tut.title}</b>
              <span>{engine.tut.text}</span>
              {engine.tut.progress !== null && <i className="tut-bar"><em style={{ width: `${Math.round(engine.tut.progress * 100)}%` }} /></i>}
            </div>
          )}
          {!engine.tut && hint && hint !== hideHint && (
            <div className="hint">
              <span>{hint}</span>
              <button className="x" onClick={() => setHideHint(hint)}><IconClose size={14} /></button>
            </div>
          )}
          <PeelPanel engine={engine} />
          <InfoPanel engine={engine} />
          {salvage.length > 0 && (
            <div className="salvage">
              <IconCrate />
              <span>Bergungskiste: <b>{fmtInt(salvage.length)}</b> Bananen ({formatMoney(salvage.reduce((a, it) => a + stageValue(it), 0))})</span>
              <button className="btn small" onClick={() => engine.sellSalvage()}>Verkaufen</button>
            </div>
          )}
          {(!engine.pcWalk || engine.quickMenu) && <BuildBar engine={engine} />}
          {modal === 'none' && <HeldBananas engine={engine} />}
          {engine.fpActive && !engine.quickMenu && modal === 'none' && (engine.fpLocked || engine.fpTouch ? <div className="crosshair" /> : <div className="fp-hint">Klicke ins Spiel, um die Maus zu steuern<small>Esc gibt die Maus frei · Tab Bau-Menü · F3 Dritte Person</small></div>)}
          {engine.tooltip && (
            <div className={'tooltip' + (engine.tooltip.ok ? '' : ' bad')} style={{ left: engine.tooltip.x + 16, top: engine.tooltip.y + 18 }}>{engine.tooltip.text}</div>
          )}
          {engine.joinRequests.length > 0 && (
            <div className="join-requests">
              {engine.joinRequests.map((r) => (
                <div key={r.from} className="join-req">
                  <b>{r.name}</b> möchte in deine Fabrik.
                  <div><button className="btn small" onClick={() => engine.answerJoin(r, true)}>Erlauben</button><button className="btn small ghost" onClick={() => engine.answerJoin(r, false)}>Ablehnen</button></div>
                </div>
              ))}
            </div>
          )}
          <div className="toasts">
            {engine.toasts.map((t) => <div key={t.id} className={'toast ' + t.kind}>{t.text}</div>)}
          </div>
          {modal === 'stats' && <StatsModal engine={engine} onClose={() => setModal('none')} />}
          {modal === 'menu' && <MenuModal engine={engine} onClose={() => setModal('none')} onSettings={() => setModal('settings')} onLogout={() => { setModal('none'); setReady(false); engine.logout().then(() => setNeedLogin(true)); }} />}
          {modal === 'friends' && <FriendsModal engine={engine} onClose={() => setModal('none')} />}
          {(modal === 'help' || engine.showHelp) && <HelpModal engine={engine} onClose={() => { setModal('none'); engine.showHelp = false; engine.emit(); }} />}
          {modal === 'robots' && <RobotsModal engine={engine} onClose={() => setModal('none')} />}
          {modal === 'research' && <ResearchModal engine={engine} onClose={() => setModal('none')} />}
          {modal === 'cloud' && <CloudModal engine={engine} onClose={() => setModal('none')} />}
          {modal === 'economy' && <EconomyModal engine={engine} onClose={() => setModal('none')} />}
          {modal === 'analysis' && <AnalysisModal engine={engine} onClose={() => setModal('none')} />}
          {modal === 'goals' && <GoalsModal engine={engine} onClose={() => setModal('none')} />}
          {modal === 'room' && <RoomModal engine={engine} onClose={() => setModal('none')} />}
          {modal === 'settings' && <SettingsModal engine={engine} onClose={() => setModal('none')} />}
          {engine.skillsOpen && <SkillModal engine={engine} onClose={() => { engine.skillsOpen = false; engine.emit(); }} />}
          {engine.prestigeOffer && !sim.finished && (
            <div className="modal-bg"><div className="modal">
              <h2>🌟 1 Million $ geschafft!</h2>
              <p>Du kannst jetzt <b>Prestige</b> wählen: Die Fabrik startet neu, du bekommst dauerhaft <b>+10 % Erlös</b> (Franchise) und dein neues Ziel sind <b>10 Mio $</b> Kontostand – mit Bonus schaffst du das schneller. Oder du spielst einfach weiter.</p>
              <div className="actions row">
                <button className="btn" onClick={() => { engine.prestigeOffer = false; engine.emit(); }}>Weiterspielen</button>
                <button className="btn" onClick={() => engine.prestige()}>🌟 Prestige (Neustart, Ziel 10 Mio $)</button>
              </div>
            </div></div>
          )}
          {sim.finished && endReady && !endSeen && <EndScreen engine={engine} onClose={() => setEndSeen(true)} />}
        </>
      )}
    </div>
  );
}
