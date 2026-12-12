/*
 * Engine: verbindet Simulation, 3D-Darstellung, Eingabe und Benutzeroberfläche.
 */
import { ls } from './storage/local';
import { startMusic, setVolumes, setFactoryActivity } from './ui/music';
import { sfx } from './ui/sound';
import { tutorialStep, tutorialView, tutorialTarget, alreadyExperienced, TutView, TUTORIAL_STEPS } from './tutorial';
import { Sim, Blueprint, rotatedSize, Ent, LOCAL, Manual, inputCells, outputCell, hasInput, hasOutput, mainInputCell } from './sim/sim';
import { Cmd, applyCmd, validCmd, simHash } from './sim/commands';
import { Online, OnlineUser } from './net/online';
import { CharacterLook, DEFAULT_LOOK, LOOK_OPTIONS } from './render/character';
import { Link, RoomLink, RoomMe, RoomGame, Lobby, getRoom, resetRoom, whoAmI, joinRoom, newCode, setNick, savedNick } from './net/room';
import { Cloud } from './net/cloud';
import { BUILDINGS, BELT_TIERS, DT, DX, DY, ManualUpgradeId, STAGES, GOALS, PLAN, PHASES, MAP_W, MAP_H, PILE_CX, PILE_CY, FRANCHISE_MAX, marketEvent, HAND_GATE, NODE_TYPES, SKILL_POINTS } from './sim/defs';
import { GameRenderer, QUALITIES } from './render/world';
import { saveGame, loadGame, exportFile, readFile, deleteGame } from './storage/idb';
import { formatMoney } from './render/effects';
import { isEn, t as tr } from './i18n';
import type { IconMap } from './render/icons';

export type Tool =
  | { kind: 'select'; box?: boolean }
  | { kind: 'build'; type: string; dir: number }
  | { kind: 'belt'; tier: number; dir: number }
  | { kind: 'demolish' }
  | { kind: 'move'; id: number; dir: number }
  | { kind: 'paste'; bp: Blueprint }
  | { kind: 'moveMany'; ids: number[]; bp: Blueprint; x0: number; y0: number; rot: number };

interface Pointer { x: number; y: number; sx: number; sy: number; type: string; button: number }
type Gesture = 'none' | 'pending' | 'pan' | 'rotate' | 'box' | 'beltDrag' | 'demolishBox' | 'place' | 'pinch';

export interface Toast { id: number; text: string; kind: 'info' | 'good' | 'bad' }
export interface Settings {
  quality: number; showFps: boolean;
  // Grafik
  shadows: 'auto' | 'on' | 'off'; ao: 'auto' | 'on' | 'off'; resScale: number; lodScale: number; fpsLimit: number; effects: boolean; fov: number;
  // Audio
  master: number; music: number; sfx: number; musicOn: boolean;
  // Steuerung
  sensitivity: number; invertY: boolean; runToggle: boolean; camFollow: boolean; autoQuality: boolean; mouseAim: boolean; fp: boolean;
  // Spiel
  hints: boolean; startView: 'walk' | 'build'; dayNight: boolean;
  // Spielfigur
  look: CharacterLook; lookDone: boolean;
}
export const DEFAULT_SETTINGS: Settings = {
  quality: 2, showFps: false, shadows: 'auto', ao: 'auto', resScale: 1, lodScale: 1, fpsLimit: 0, effects: true, fov: 42,
  master: 0.8, music: 0.5, sfx: 0.8, musicOn: true, sensitivity: 1, invertY: false, runToggle: false, camFollow: true, autoQuality: true, mouseAim: true, fp: true,
  hints: true, startView: 'walk', dayNight: true,
  look: { ...DEFAULT_LOOK }, lookDone: false,
};
export type View = 'walk' | 'build';
export interface DesktopApi { quit(): void; setFullscreen(on: boolean): void; isFullscreen(): Promise<boolean>; steamInfo(): Promise<{ available: boolean; name?: string }>; achievement(id: string): void }

// Neues Spiel: Strom ist Pflicht (ohne Solarmodul läuft keine Maschine)
function startSim(map = 'berg', scn = '', franchise = 0, level = 1): Sim { const s = Sim.newGame(map, scn, level); s.stats.reqPower = true; s.stats.handGate = true; s.stats.skillGate = true; s.stats.freeStore = 1; s.recalcPower(); if (franchise > 0) s.stats.franchise = Math.min(FRANCHISE_MAX, franchise); return s; }
const SETTINGS_KEY = 'banana-mountain-settings';
/** Aussehen eines Mitspielers prüfen (nur erlaubte Werte) */
function cleanLook(v: unknown): CharacterLook | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>, col = (x: unknown, d: string) => (typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x : d);
  const pick = <T extends string>(x: unknown, list: T[], d: T): T => (list.includes(x as T) ? (x as T) : d);
  const D = DEFAULT_LOOK, L = LOOK_OPTIONS;
  return { skin: col(o.skin, D.skin), hair: col(o.hair, D.hair), eyes: col(o.eyes, D.eyes), shirt: col(o.shirt, D.shirt), vest: col(o.vest, D.vest), pants: col(o.pants, D.pants), helmet: col(o.helmet, D.helmet),
    hairStyle: pick(o.hairStyle, L.hairStyle, D.hairStyle), beard: pick(o.beard, L.beard, D.beard), build: pick(o.build, L.build, D.build) };
}

export type Mode = 'offline' | 'host' | 'guest';
export interface ChatLine { id: number; name: string; text: string; mine: boolean }
export interface Cursor { name: string; x: number; z: number; t: number; y?: number; yaw?: number; walk?: boolean; hold?: boolean; look?: CharacterLook }

export class Engine {
  sim: Sim;
  r: GameRenderer | null = null;
  tool: Tool = { kind: 'select' };
  selection: number[] = [];
  clipboard: Blueprint | null = null;
  toasts: Toast[] = [];
  tooltip: { x: number; y: number; text: string; ok: boolean } | null = null;
  selectRect: { x0: number; y0: number; x1: number; y1: number } | null = null;
  icons: IconMap = {};
  fps = 0;
  settings: Settings = { ...DEFAULT_SETTINGS };
  // ---------------------------------------------------------------- Laufen
  view: View = 'walk';
  player = { x: PILE_CX - 4.5, z: PILE_CY + 43, y: 0, vx: 0, vz: 0, vy: 0, yaw: Math.PI / 2, speed: 0, air: false };
  joy = { x: 0, y: 0 };      // Touch-Joystick
  running = false;
  private lastAvatarSend = 0;
  private lastRender = 0;
  private activityTimer = 0;
  lastSaved = 0;
  loaded = false;

  // ---------------------------------------------------------------- Tutorial
  tutStep = -1;              // -1 = aus / fertig
  tut: TutView | null = null;
  private tutInit = false;

  // ---------------------------------------------------------------- Online
  mode: Mode = 'offline';
  pid = LOCAL;               // wer bin ich in der Simulation (eigene Hände)
  net = new Online();
  worldOwner: string | null = null;
  worldOwnerName = '';
  /** Gemeinsame Welt (getrennt von der eigenen Fabrik), in der ich gerade bin */
  shared: { id: string; name: string } | null = null;
  players: OnlineUser[] = [];
  chat: ChatLine[] = [];
  cursors = new Map<string, Cursor>();
  private lookSent = -1e9;
  syncing = false;           // Gast wartet auf den Spielstand des Gastgebers
  private link: Link | null = null;
  // Browser-Mehrspieler (claude.ai-Seite)
  roomMode = false;
  roomMe: RoomMe | null = null;
  roomCode = '';
  roomPrivate = false;
  private joinToken = 0;
  private joinSynced = false;
  netOk = true;              // Verbindung zum Raum steht
  roomAvailable: boolean | null = null; // null = wird noch geprüft
  lobby: Lobby | null = null;
  get roomGames(): RoomGame[] { return this.lobby ? this.lobby.games : []; }
  private get myName(): string | null { return this.roomMode ? this.roomMe?.name ?? null : this.net.me?.name ?? null; }
  private epoch = 0;
  private pending: { pid: string; cmd: Cmd }[] = [];
  private outCmds: [number, string, Cmd][] = [];
  private sendTimer = 0;
  private gCmds = new Map<number, [string, Cmd][]>();
  private hostTick = 0;
  private hostHash: [number, string] | null = null;
  private lastResync = -1e9;
  private lastSyncServe = 0;
  private ownerMissing = 0;
  private hostPid: string | null = null;      // wer die Welt gerade betreibt (kann ein eingeladener Freund sein, wenn der Besitzer offline ist)
  private members = new Set<string>();       // Besitzer + Eingeladene der Welt, die ich betreibe
  private lastCursor = 0;
  private chatId = 0;

  private version = 0;
  private listeners = new Set<() => void>();
  private acc = 0;
  private last = 0;
  private raf = 0;
  private uiTimer = 0;
  private saveTimer = 0;
  private fpsFrames = 0;
  private fpsTime = 0;
  private pointers = new Map<number, Pointer>();
  private gesture: Gesture = 'none';
  private grab: { x: number; z: number } | null = null;
  private pinch: { d: number; a: number; mx: number; my: number } | null = null;
  private path: { x: number; y: number }[] = [];
  private startTile: { x: number; y: number } | null = null;
  private hover: { x: number; y: number } | null = null;
  private keys = new Set<string>();
  private saving = false;
  private toastId = 0;
  private canvas: HTMLCanvasElement | null = null;
  private cleanup: (() => void)[] = [];

  constructor() {
    this.sim = startSim();
    try {
      const s = JSON.parse(ls.get(SETTINGS_KEY) || 'null');
      if (s) {
        // Ältere Versionen haben die automatische Grafik-Senkung dauerhaft gespeichert –
        // die Grafik-Werte daher einmalig auf Standard zurücksetzen
        if (ls.get('bm-settings-v') !== '2') { for (const k of ['quality', 'resScale', 'ao', 'shadows', 'lodScale'] as const) delete s[k]; }
        this.settings = { ...this.settings, ...s };
      }
      ls.set('bm-settings-v', '2');
    } catch { /* egal */ }
    // Auf Handys standardmäßig etwas sparsamer
    if (!ls.get(SETTINGS_KEY) && (/Mobi|Android|iPad|iPhone/i.test(navigator.userAgent) || (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches))) this.settings.quality = 1;
  }

  // ---------------------------------------------------------------- Abo für React
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getVersion = () => this.version;
  emit() { this.version++; for (const fn of this.listeners) fn(); }

  toast(text: string, kind: Toast['kind'] = 'info') {
    const t = { id: ++this.toastId, text, kind };
    this.toasts = [...this.toasts.slice(-3), t];
    this.emit();
    setTimeout(() => { this.toasts = this.toasts.filter((x) => x.id !== t.id); this.emit(); }, 3200);
  }

  // ---------------------------------------------------------------- Start
  // Ohne Konto: Spielstand aus diesem Browser (IndexedDB)
  async startOffline() {
    await this.leaveWorld();
    this.mode = 'offline';
    this.pid = LOCAL;
    let sim = startSim();
    try {
      const data = await loadGame();
      if (data) {
        sim = Sim.deserialize(data);
        this.toast('Spielstand geladen – die Fabrik läuft genau dort weiter.', 'good');
      }
    } catch (e) {
      console.warn(e);
      this.toast('Spielstand konnte nicht geladen werden – neues Spiel.', 'bad');
    }
    this.setSim(sim);
    this.loaded = true;
    this.emit();
  }

  // Mit Konto: die eigene Fabrik liegt auf dem Server, ich bin Gastgeber
  async startOnline() {
    const me = this.net.me!;
    this.wireJoinRequests();
    await this.leaveWorld();
    // Betreibt gerade ein eingeladener Freund meine Welt? Dann steige ich bei ihm ein, statt eine zweite Kopie zu starten.
    await this.net.joinLobby(null);
    await new Promise((r) => setTimeout(r, 1500));
    const standIn = this.net.findHost(me.id);
    if (standIn) { this.net.onChange = () => this.emit(); if (await this.joinAsGuest(standIn.id, standIn.name, me.id, me.name)) return; }
    let sim: Sim;
    const data = await this.net.loadWorld(me.id);
    if (data) {
      sim = Sim.deserialize(data);
    } else {
      // Erste Anmeldung: Offline-Spielstand übernehmen, falls vorhanden
      const local = await loadGame().catch(() => null);
      sim = local ? Sim.deserialize(local) : startSim();
      this.toast(local ? 'Dein Offline-Spielstand wurde in dein Konto übernommen.' : 'Deine eigene Fabrik wurde angelegt!', 'good');
    }
    if (sim.manuals[LOCAL] && !sim.manuals[me.id]) { sim.manuals[me.id] = sim.manuals[LOCAL]; delete sim.manuals[LOCAL]; }
    this.mode = 'host';
    this.pid = me.id;
    this.epoch = Date.now() % 1e9;
    this.worldOwner = me.id;
    this.worldOwnerName = me.name;
    this.setSim(sim);
    this.hostPid = me.id;
    this.members = new Set([me.id, ...this.net.invites.guests.map((g) => g.id)]);
    this.link = this.net.openWorld(me.id, this.hostHandlers(), (p) => this.onPlayers(p), () => {});
    await this.net.joinLobby(me.id, true);
    await this.net.setWorld(me.id, true);
    this.net.onChange = () => this.emit();
    await this.save();
    this.loaded = true;
    this.emit();
  }

  // Beitritt nur auf Anfrage: wer mitspielen will, fragt; der Gastgeber erlaubt oder lehnt ab
  joinRequests: { from: string; name: string; nonce: string }[] = [];
  private approved = new Set<string>();
  private wireJoinRequests() {
    this.net.onJoinRequest = (r) => {
      if (this.mode !== 'host' || !this.worldOwner || (r.world && r.world !== this.worldOwner)) { this.net.answerJoin(r.from, r.nonce, false); return; }
      if (this.shared && !this.members.has(r.from)) {
        // vielleicht frisch eingeladen: Mitgliederliste neu holen
        const sh = this.shared;
        this.net.sharedMembers(sh.id).then((m) => {
          if (this.shared?.id !== sh.id) return;
          this.members = new Set(m);
          const ok = this.members.has(r.from);
          if (ok) this.approved.add(r.from);
          this.net.answerJoin(r.from, r.nonce, ok);
        }).catch(() => this.net.answerJoin(r.from, r.nonce, false));
        return;
      }
      if (this.members.has(r.from)) { this.approved.add(r.from); this.net.answerJoin(r.from, r.nonce, true); return; } // Eingeladene dürfen immer rein
      if (this.joinRequests.some((x) => x.from === r.from)) return;
      this.joinRequests = [...this.joinRequests, r];
      this.toast(`${r.name} möchte in deine Fabrik.`, 'good');
      sfx.fanfare();
      this.emit();
    };
  }
  answerJoin(r: { from: string; name: string; nonce: string }, ok: boolean) {
    if (ok) this.approved.add(r.from);
    this.net.answerJoin(r.from, r.nonce, ok);
    this.joinRequests = this.joinRequests.filter((x) => x.from !== r.from);
    this.toast(ok ? `${r.name} darf mitspielen.` : `${r.name} wurde abgelehnt.`, ok ? 'good' : 'info');
    this.emit();
  }

  // Einer Freundes-Fabrik beitreten (als Gast) – erst nach Zustimmung des Gastgebers
  async joinFriend(id: string, name: string) {
    if (this.worldOwner === id) return;
    this.toast(`Anfrage an ${name} geschickt – warte auf die Antwort …`);
    await this.joinAsGuest(id, name, id, name);
  }

  /** Gemeinsame Welt: einer eingeladenen Welt beitreten – auch wenn der Besitzer offline ist (dann übernehme ich den Betrieb) */
  async joinInvited(ownerId: string, ownerName: string) {
    if (this.worldOwner === ownerId) return;
    const host = this.net.findHost(ownerId) ?? (this.net.isOnline(ownerId) && this.net.worldOf(ownerId) === ownerId ? this.net.users.get(ownerId)! : null);
    if (host) { this.toast(`Trete der Welt von ${ownerName} bei …`); await this.joinAsGuest(host.id, host.name, ownerId, ownerName); return; }
    // Niemand betreibt die Welt: ich lade sie vom Server und halte sie am Laufen, bis der Besitzer zurückkommt
    await this.leaveWorld();
    const data = await this.net.loadWorld(ownerId);
    if (!data) { this.toast(`${ownerName} hat noch keine gespeicherte Welt.`, 'bad'); await this.startOnline(); return; }
    const sim = Sim.deserialize(data);
    const me = this.net.me!;
    this.mode = 'host';
    this.pid = me.id;
    this.epoch = Date.now() % 1e9;
    this.worldOwner = ownerId;
    this.worldOwnerName = ownerName;
    this.hostPid = me.id;
    this.members = new Set(await this.net.worldMembers(ownerId));
    this.setSim(sim);
    this.link = this.net.openWorld(ownerId, this.hostHandlers(), (p) => this.onPlayers(p), () => {});
    await this.net.setWorld(ownerId, true);
    this.loaded = true;
    await this.save();
    this.toast(`Du spielst in der gemeinsamen Welt von ${ownerName}.`, 'good');
    this.emit();
  }

  /** Gemeinsame Welt betreten: läuft sie schon bei jemandem, steige ich dort ein, sonst starte ich sie selbst */
  async enterShared(id: string, name: string, quiet = false) {
    if (this.shared?.id === id && this.worldOwner === id) return;
    if (!this.net.me) { this.toast('Melde dich zuerst an.', 'bad'); return; }
    if (this.roomMode) { this.toast('Verlasse zuerst die offene Partie (Mehrspieler).', 'bad'); return; }
    if (this.mode === 'offline') { await this.save(); this.homeOffline = true; }
    this.wireJoinRequests();
    if (this.paused) this.startFromTitle();
    const host = this.net.findHost(id);
    if (host) {
      if (!quiet) this.toast(`Trete „${name}“ bei …`);
      if (await this.joinAsGuest(host.id, host.name, id, name, { id, name })) return;
      if (this.net.findHost(id)) return; // Gastgeber hat nicht geantwortet
    }
    await this.leaveWorld();
    let data: Awaited<ReturnType<Online['loadShared']>> = null;
    try { data = await this.net.loadShared(id); }
    catch (e) { this.toast((e as Error).message, 'bad'); await this.startOnline(); return; }
    // Noch jemand anderes hat sie gerade gestartet? Dann dort einsteigen.
    const other = this.net.findHost(id);
    if (other && other.id < this.net.me!.id) { await this.enterShared(id, name, true); return; }
    const sim = data ? Sim.deserialize(data) : startSim();
    const me = this.net.me!;
    if (sim.manuals[LOCAL] && !sim.manuals[me.id]) delete sim.manuals[LOCAL];
    this.mode = 'host';
    this.pid = me.id;
    this.epoch = Date.now() % 1e9;
    this.worldOwner = id;
    this.worldOwnerName = name;
    this.shared = { id, name };
    this.hostPid = me.id;
    this.members = new Set(await this.net.sharedMembers(id).catch(() => [me.id]));
    this.setSim(sim);
    this.link = this.net.openWorld(id, this.hostHandlers(), (p) => this.onPlayers(p), () => {});
    await this.net.setWorld(id, true);
    this.loaded = true;
    await this.save();
    if (!quiet) this.toast(data ? `Willkommen in „${name}“!` : `„${name}“ wurde neu angelegt – lade Freunde ein!`, 'good');
    this.emit();
  }

  async createShared(name: string) {
    try {
      const id = await this.net.createShared(name);
      const w = this.net.shared.find((x) => x.id === id);
      await this.enterShared(id, w?.name ?? name);
    } catch (e) { this.toast((e as Error).message, 'bad'); }
  }

  /** Kam ich aus dem Offline-Spiel (PC-Version)? Dann geht es dorthin zurück */
  private homeOffline = false;

  /** Der Gastgeber der gemeinsamen Welt ist weg: einer übernimmt, die anderen steigen bei ihm ein */
  private takeOverShared() {
    const sh = this.shared;
    if (!sh || this.mode !== 'guest') return;
    const old = this.hostPid;
    const rest = this.players.map((p) => p.id).filter((x) => x !== old).sort();
    const first = rest[0] === this.pid;
    this.toast(first ? 'Der Gastgeber ist gegangen – du führst die Welt weiter.' : 'Der Gastgeber ist gegangen – verbinde neu …');
    setTimeout(() => { if (this.shared?.id === sh.id && this.hostPid === old) this.enterShared(sh.id, sh.name, true); }, first ? 1500 : 5000);
  }

  private async joinAsGuest(hostId: string, hostName: string, id: string, name: string, shared: { id: string; name: string } | null = null): Promise<boolean> {
    const ok = await this.net.requestJoin(hostId, id);
    if (!ok) { this.toast(`${hostName} hat nicht zugestimmt (oder ist gerade nicht da).`, 'bad'); return false; }
    await this.leaveWorld();
    this.mode = 'guest';
    this.pid = this.net.me!.id;
    this.worldOwner = id;
    this.hostPid = hostId;
    this.worldOwnerName = name;
    this.shared = shared;
    this.syncing = true;
    this.epoch = 0;
    this.gCmds.clear();
    this.hostTick = 0;
    this.hostHash = null;
    this.ownerMissing = 0;
    this.lastResync = -1e9;
    this.link = this.net.openWorld(id, this.guestHandlers(), (p) => this.onPlayers(p), () => this.requestResync(true));
    await this.net.setWorld(id);
    this.toast(`Verbinde mit der Fabrik von ${name} …`);
    this.emit();
    return true;
  }

  // ================================================================ Geräusche in der Nähe
  private nextClank = 0;
  private ambientSound() {
    const r = this.r;
    if (!r) return;
    // Zuhörer: die Figur (Laufen) oder der Kamera-Mittelpunkt (Bauen)
    const lx = this.view === 'walk' ? this.player.x : r.cam.tx;
    const lz = this.view === 'walk' ? this.player.z : r.cam.tz;
    const range = this.view === 'walk' ? 6 : Math.max(6, r.cam.dist * 0.25);
    let n = 0, prox = 0, best: { d: number; kind: string; dx: number } | null = null;
    for (const e of this.sim.ents.values()) {
      if (e.kind !== 'building' || e.status !== 'working') continue;
      n++;
      const dx = e.x + e.w / 2 - lx, dz = e.y + e.h / 2 - lz;
      const d2 = dx * dx + dz * dz;
      const w = 1 / (1 + d2 / (range * range));
      prox += w;
      if (!best || d2 < best.d) best = { d: d2, kind: e.type, dx };
    }
    setFactoryActivity(Math.min(1, n / 60 + prox * 0.35));
    const now = performance.now();
    if (best && now > this.nextClank) {
      const vol = 1 / (1 + best.d / (range * range));
      sfx.machine(best.kind, vol, Math.max(-0.8, Math.min(0.8, best.dx / (range * 2))));
      this.nextClank = now + 450 + Math.random() * 700;
    }
  }

  // ================================================================ Hauptmenü & Desktop (Steam)
  paused = false;
  hold = false;               // Pause (Taste P) – nur allein
  togglePause() {
    if (this.mode !== 'offline') { this.toast('Im Mehrspieler läuft die Fabrik für alle weiter.', 'bad'); return; }
    this.hold = !this.hold;
    if (this.hold) this.save();
    this.emit();
  }
  // Sammler ohne Bananen in Reichweite melden (einmal pro Sammler)
  private warned = new Set<number>();
  private warnTimer = 0;
  private checkIdleCollectors() {
    if (++this.warnTimer < 10) return; // alle ~2 s
    this.warnTimer = 0;
    for (const b of this.sim.buildingList()) {
      if (BUILDINGS[b.type].category !== 'collector' || this.warned.has(b.id)) continue;
      if (b.status === 'idle' && this.sim.bananasInRadius(b) === 0) {
        this.warned.add(b.id);
        this.toast(`${BUILDINGS[b.type].name} hat keine Bananen mehr in Reichweite – versetz ihn näher an den Berg.`, 'bad');
        if (this.warned.size > 3) break;
      }
    }
  }
  get desktop(): DesktopApi | null { return (window as unknown as { bmDesktop?: DesktopApi }).bmDesktop ?? null; }
  startFromTitle() { this.paused = false; this.setView(this.settings.startView); this.emit(); }
  showTitle() { this.paused = true; this.emit(); }
  // alle bereits geschafften Aufgaben an Steam melden (z. B. nach dem Laden)
  syncAchievements() {
    const d = this.desktop;
    if (!d || this.creative) return; // im Kreativmodus keine Steam-Erfolge
    const mask = this.sim.stats.goals ?? 0;
    for (let i = 0; i < GOALS.length; i++) if (mask & (1 << i)) d.achievement(`GOAL_${i}`);
  }

  // ================================================================ Tutorial
  private updateTutorial() {
    if (!this.loaded) return;
    // Geschaffte Aufgaben melden
    if (this.sim.goalEvents.length) {
      const list = this.sim.goalEvents.splice(0);
      if (!this.syncing) for (const i of list.slice(-3)) {
        const g = GOALS[i];
        this.toast(`🏆 Aufgabe geschafft: ${g.name} – +${formatMoney(g.reward)}`, 'good');
        this.r?.shake(0.18);
        const bs = this.sim.buildingList().find((x) => x.type === 'base');
        if (bs) this.r?.confettiAt(bs.x + bs.w / 2, bs.y + bs.h + 1.5);
        if (!this.creative) this.desktop?.achievement(`GOAL_${i}`);
        sfx.fanfare();
      }
    }
    if (this.sim.planEvents.length) {
      const list = this.sim.planEvents.splice(0);
      if (!this.syncing) for (const i of list.slice(-1)) {
        const st = PLAN[i];
        const last = i === PLAN.length - 1;
        this.showBanner(last ? '🚀 Finale geschafft!' : `${st.icon} Stufe ${i + 1} geschafft: ${st.name}`, last ? 'Die Bananen-Rakete startet – die Welt gehört den Bananen.' : `Belohnung ${formatMoney(st.reward)} · Weiter mit Stufe ${i + 2}: ${PLAN[i + 1].name}`);
        this.r?.shake(0.3);
        const bs = this.sim.buildingList().find((x) => x.type === 'base');
        if (bs) this.r?.confettiAt(bs.x + bs.w / 2, bs.y + bs.h + 1.5);
        sfx.fanfare();
      }
    }
    if (this.paused) { this.tut = null; this.r?.setBeacon(null); return; }
    if (!this.syncing) this.checkIdleCollectors();
    if (!this.tutInit) {
      this.tutInit = true;
      const saved = ls.get('bm-tutorial');
      this.tutStep = saved === null ? (alreadyExperienced(this) ? -1 : 0) : Number(saved);
      if (!Number.isFinite(this.tutStep)) this.tutStep = 0;
    }
    if (this.tutStep < 0 || this.syncing) { this.tut = null; this.r?.setBeacon(null); return; }
    const i = tutorialStep(this, this.tutStep);
    if (i !== this.tutStep) {
      this.tutStep = i;
      if (i >= TUTORIAL_STEPS) {
        this.tutStep = -1;
        sfx.fanfare();
        this.toast('Tutorial geschafft! Jetzt gehört die Fabrik dir – schau dir die Aufgaben an (Pokal oben).', 'good');
      } else sfx.step2();
      ls.set('bm-tutorial', String(this.tutStep));
    }
    this.tut = this.tutStep >= 0 ? tutorialView(this, this.tutStep) : null;
    this.r?.setBeacon(this.tutStep >= 0 ? tutorialTarget(this, this.tutStep) : null);
  }
  skipTutorial() { this.tutStep = -1; ls.set('bm-tutorial', '-1'); this.tut = null; this.r?.setBeacon(null); this.emit(); }
  restartTutorial() { this.tutStep = 0; ls.set('bm-tutorial', '0'); this.tutInit = true; this.updateTutorial(); this.emit(); }

  // ================================================================ Browser-Mehrspieler
  // ---------------------------------------------------------------- Claude-Konto (nur im claude.ai-Link)
  cloud = new Cloud();
  cloudReady = false;
  private cloudTimer = 0;
  async initCloud() {
    if (!(await this.cloud.init())) { this.emit(); return; }
    this.cloudReady = true;
    const remote = await this.cloud.loadWorld();
    if (remote && this.mode === 'offline' && remote.time > this.sim.stats.time + 5) {
      try {
        this.replaceWorld(Sim.deserialize(remote.data));
        await saveGame(this.sim.serialize());
        this.toast('Online-Spielstand aus deinem Claude-Konto geladen.', 'good');
      } catch (e) { console.warn(e); }
    }
    await this.cloud.loadPlayers();
    this.cloudSave(true);
    this.emit();
  }
  get cloudName() { return this.cloud.id ? savedNick(this.cloud.id) : ''; }
  async cloudSave(force = false) {
    if (!this.cloudReady || !this.cloud.writable || !this.loaded) return;
    if (this.mode === 'guest') return;
    const now = Date.now();
    if (!force && now - this.cloudTimer < 240_000) return; // das Speichern ist groß – selten und nicht mitten im Spiel
    if (!force && (document.hidden || this.fps < 45)) return; // läuft es gerade ruckelig, später speichern
    this.cloudTimer = now;
    if (await this.cloud.saveWorld(this.sim.serialize(), this.cloudName)) this.cloudSavedAt = now;
    this.emit();
  }
  cloudSavedAt = 0;

  private roomTries = 0;
  /** Verbindung zum Mehrspieler neu versuchen (z. B. wenn die Seite langsam war) */
  async retryRoom() { this.roomAvailable = null; this.emit(); resetRoom(); this.lobby?.close(); this.lobby = null; await this.initRoom(); }
  async initRoom() {
    const room = await getRoom();
    this.roomAvailable = !!room;
    // Klappt es nicht gleich, noch ein paar Mal leise nachfragen (Mitspielen darf nicht an einem Aussetzer hängen)
    if (!room && this.roomTries++ < 40) setTimeout(() => { if (!this.roomAvailable && !this.roomMode) this.retryRoom(); }, this.roomTries < 4 ? 4000 * this.roomTries : 15000);
    if (room) {
      this.roomMe = await whoAmI();
      this.lobby = new Lobby(room, () => this.emit());
      room.presence({ id: this.roomMe.id, name: this.roomMe.name }).catch(() => {});
      // Nach dem Neuladen automatisch zurück in die letzte Partie
      let last: string | null = null;
      try { last = sessionStorage.getItem('bm-room'); } catch { /* egal */ }
      if (last && /^[a-z0-9]{4,8}$/.test(last)) setTimeout(() => { if (!this.roomMode) this.joinByCode(last!, true); }, 1500);
    }
    this.emit();
  }
  private rememberRoom(code: string | null) {
    try { if (code) sessionStorage.setItem('bm-room', code); else sessionStorage.removeItem('bm-room'); } catch { /* egal */ }
  }

  setRoomName(name: string) {
    setNick(name);
    whoAmI().then((me) => { this.roomMe = me; this.emit(); });
    this.cloudSave(true);
  }

  private announceGame(n: number) {
    if (!this.lobby || !this.roomMe) return;
    this.lobby.announce(this.mode === 'host' && this.roomMode && !this.roomPrivate ? { code: this.roomCode, name: this.roomMe.name, owner: this.roomMe.id, n } : null);
  }

  // Eigene Fabrik für Freunde öffnen
  async hostRoom(priv = false) {
    if (!this.roomMe || this.roomMode) return;
    this.roomPrivate = priv;
    const me = this.roomMe;
    const sim = this.sim;
    await this.save();
    const code = newCode();
    const room = await joinRoom(code);
    if (sim.manuals[LOCAL] && !sim.manuals[me.id]) { sim.manuals[me.id] = sim.manuals[LOCAL]; delete sim.manuals[LOCAL]; }
    if (this.paused) this.startFromTitle();
    this.roomMode = true;
    this.roomCode = code;
    this.mode = 'host';
    this.pid = me.id;
    this.epoch = Date.now() % 1e9;
    this.worldOwner = me.id;
    this.worldOwnerName = me.name;
    this.pending = [];
    this.outCmds = [];
    this.link = new RoomLink(room, true, me, me.id, { ...this.hostHandlers(), denied: () => {
      this.toast('Du darfst auf dieser Seite keine Partie eröffnen (Bearbeiten-Rechte nötig).', 'bad');
      this.leaveRoom();
    }, conn: (c: boolean) => this.onConn(c) }, (p) => this.onPlayers(p), () => {});
    this.announceGame(1);
    this.rememberRoom(code);
    this.toast(priv ? `Private Partie offen – Einladungscode: ${code.toUpperCase()}` : 'Deine Fabrik ist offen – Freunde können jetzt beitreten!', 'good');
    this.emit();
  }

  // Bei einem Freund mitspielen
  async joinRoomGame(g: RoomGame) {
    if (!this.roomMe) return;
    if (this.roomMode) await this.leaveRoom(false);
    await this.save();
    const room = await joinRoom(g.code);
    if (this.paused) this.startFromTitle();
    this.roomMode = true;
    this.roomCode = g.code;
    this.mode = 'guest';
    this.pid = this.roomMe.id;
    this.worldOwner = g.owner;
    this.worldOwnerName = g.name;
    this.syncing = true;
    this.epoch = 0;
    this.gCmds.clear();
    this.hostTick = 0;
    this.hostHash = null;
    this.ownerMissing = 0;
    this.lastResync = -1e9;
    this.roomPrivate = false;
    this.link = new RoomLink(room, false, this.roomMe, g.owner, {
      ...this.guestHandlers(),
      owner: (o: { id: string; name: string }) => { this.worldOwner = o.id; this.worldOwnerName = o.name; this.emit(); },
      conn: (c: boolean) => this.onConn(c),
    }, (p) => this.onPlayers(p), () => this.requestResync(true));
    this.rememberRoom(g.code);
    this.toast(g.owner ? `Verbinde mit der Fabrik von ${g.name} …` : `Verbinde mit Partie ${g.code.toUpperCase()} …`);
    // Antwortet niemand, zurück
    const code = g.code;
    const token = ++this.joinToken;
    this.joinSynced = false;
    setTimeout(() => { if (this.joinToken === token && !this.joinSynced && this.roomCode === code && this.mode === 'guest') { this.rememberRoom(null); this.goHome('Diese Partie gibt es nicht (mehr) – zurück in deine Fabrik.'); } }, 20000);
    this.emit();
  }

  // Zurück in die eigene Fabrik (allein)
  async leaveRoom(reload = true) {
    if (!this.roomMode) return;
    const wasHost = this.mode === 'host';
    if (wasHost) {
      const m = this.sim.manuals[this.pid];
      if (m && this.pid !== LOCAL) { this.sim.manuals[LOCAL] = m; delete this.sim.manuals[this.pid]; }
      this.pid = LOCAL;
      this.mode = 'offline';
      await this.save();
      this.mode = 'host';
    }
    await this.leaveWorld();
    this.rememberRoom(null);
    this.roomMode = false;
    this.roomCode = '';
    this.netOk = true;
    this.announceGame(0);
    if (!reload) return;
    if (wasHost) { this.mode = 'offline'; this.pid = LOCAL; this.emit(); return; }
    await this.startOffline();
  }

  // Beitritt mit Einladungscode (auch für private Partien)
  async joinByCode(raw: string, silent = false) {
    const code = raw.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!/^[a-z0-9]{4,8}$/.test(code)) { if (!silent) this.toast('Der Code hat 5 Zeichen, z. B. K7MQ2.', 'bad'); return; }
    if (code === this.roomCode) return;
    await this.joinRoomGame({ code, name: 'Gastgeber', owner: '', n: 1 });
  }

  private onConn(c: boolean) {
    if (c === this.netOk) return;
    this.netOk = c;
    if (c && this.mode === 'guest') this.requestResync(true); // nach Abbruch neu abgleichen
    this.emit();
  }

  // Der Gastgeber ist weg: der Spieler mit der kleinsten ID übernimmt (alle rechnen dasselbe aus)
  private migrateHost(): boolean {
    if (!this.roomMode || this.mode !== 'guest' || !(this.link instanceof RoomLink) || !this.roomMe) return false;
    const old = this.worldOwner;
    // nur wer den Spielstand schon hat, kann übernehmen
    const cands = this.players.filter((p) => p.id !== old && p.ready).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    if (!cands.length) return false;
    const next = cands[0];
    this.ownerMissing = 0;
    if (next.id === this.pid) {
      if (this.syncing) return false; // ohne Spielstand können wir nicht übernehmen
      // alle schon empfangenen Befehle des alten Gastgebers noch ausführen (nichts geht verloren)
      let guard = 0;
      while (this.sim.tick < this.hostTick && guard++ < 2000) {
        const cmds = this.gCmds.get(this.sim.tick + 1);
        if (cmds) { for (const [pid, c] of cmds) applyCmd(this.sim, pid, c); this.gCmds.delete(this.sim.tick + 1); }
        this.sim.step();
      }
      this.mode = 'host';
      this.epoch = Date.now() % 1e9;
      this.worldOwner = this.pid;
      this.worldOwnerName = this.roomMe.name;
      this.pending = []; this.outCmds = []; this.gCmds.clear();
      this.link.promote(this.hostHandlers());
      this.announceGame(this.players.length);
      this.toast('Der Gastgeber ist gegangen – du führst die Fabrik jetzt weiter!', 'good');
    } else {
      this.worldOwner = next.id;
      this.worldOwnerName = next.name;
      this.link.setOwner(next.id);
      this.link.setReady(false);
      this.syncing = true;
      this.requestResync(true);
      this.toast(`Der Gastgeber ist gegangen – ${next.name} führt die Fabrik weiter.`);
    }
    this.emit();
    return true;
  }

  async goHome(reason?: string) {
    if (reason) { this.toast(reason, 'bad'); console.info('[Mehrspieler] zurück:', reason); }
    if (this.roomMode) { await this.leaveRoom(); return; }
    if (this.homeOffline || !this.net.me) { this.homeOffline = false; await this.startOffline(); return; }
    await this.startOnline();
  }

  async logout() {
    await this.leaveWorld();
    await this.net.logout();
    this.mode = 'offline';
    this.pid = LOCAL;
    this.loaded = false;
    this.emit();
  }

  private async leaveWorld() {
    if (this.mode === 'host') {
      await this.save();
      this.link?.send('bye', {});
    }
    if (this.link) { await this.link.close(); this.link = null; }
    this.players = [];
    this.joinRequests = [];
    this.approved.clear();
    this.cursors.clear();
    this.chat = [];
    this.pending = [];
    this.outCmds = [];
    this.syncing = false;
    this.worldOwner = null;
    this.shared = null;
  }

  private onPlayers(p: OnlineUser[]) {
    if (this.roomMode && this.mode === 'host' && p.length !== this.players.length) this.announceGame(p.length);
    this.players = p;
    this.emit();
  }

  // ---------------------------------------------------------------- Gastgeber
  private hostHandlers(): Record<string, (p: any) => void> {
    return {
      cmd: (p) => {
        if (!p || p.e !== this.epoch || !validCmd(p.cmd)) return;
        if (!this.players.some((pl) => pl.id === p.pid)) return;
        // Online-Fabriken: nur wer gefragt hat und erlaubt wurde, darf etwas bauen
        if (!this.roomMode && p.pid !== this.net.me?.id && !this.approved.has(p.pid) && !this.members.has(p.pid)) return;
        this.pending.push({ pid: p.pid, cmd: p.cmd });
      },
      sync_req: () => this.serveSync(),
      cursor: (p) => this.onCursor(p),
      chat: (p) => this.onChat(p),
    };
  }

  private async serveSync() {
    const now = performance.now();
    if (now - this.lastSyncServe < 800) return;
    this.lastSyncServe = now;
    const data = this.sim.serialize();
    if (this.roomMode) { this.link?.send('sync', { e: this.epoch, t: data.tick, d: data }); return; }
    try {
      await this.saveOnline(data);
      this.lastSaved = Date.now();
      this.link?.send('sync', { e: this.epoch, t: data.tick });
    } catch (e) {
      console.warn('Sync fehlgeschlagen', e);
    }
  }

  // ---------------------------------------------------------------- Gast
  private guestHandlers(): Record<string, (p: any) => void> {
    return {
      tick: (p) => {
        if (!p || typeof p.t !== 'number' || !Array.isArray(p.c)) return;
        if (p.e !== this.epoch) {
          if (!this.syncing) { this.requestResync(true); }
          this.epoch = p.e;
          this.gCmds.clear();
        }
        for (const entry of p.c) {
          if (!Array.isArray(entry) || entry.length !== 3) continue;
          const [t, pid, cmd] = entry;
          if (typeof t !== 'number' || typeof pid !== 'string' || !validCmd(cmd)) continue;
          if (!this.syncing && t <= this.sim.tick) continue;
          if (!this.gCmds.has(t)) this.gCmds.set(t, []);
          this.gCmds.get(t)!.push([pid, cmd]);
        }
        this.hostTick = Math.max(this.hostTick, p.t);
        if (typeof p.h === 'string') this.hostHash = [p.t, p.h];
      },
      sync: (p) => {
        if (!p || !(this.syncing || p.e !== this.epoch)) return;
        if (this.roomMode) { if (p.d && typeof p.e === 'number') this.applySnapshot(p.e, p.d); }
        else this.loadSnapshot(p.e);
      },
      bye: () => { if (this.mode === 'guest' && this.shared) { this.takeOverShared(); return; } if (this.mode === 'guest' && !(this.roomMode && this.migrateHost())) this.goHome(`${this.worldOwnerName} hat die Fabrik verlassen – zurück in deine eigene.`); },
      cursor: (p) => this.onCursor(p),
      chat: (p) => this.onChat(p),
    };
  }

  private requestResync(force = false) {
    const now = performance.now();
    if (!force && now - this.lastResync < 5000) return;
    this.lastResync = now;
    this.syncing = true;
    this.link?.send('sync_req', {});
  }

  private async loadSnapshot(epoch: number) {
    if (!this.worldOwner) return;
    try {
      const data = this.shared && this.shared.id === this.worldOwner ? await this.net.loadShared(this.shared.id) : await this.net.loadWorld(this.worldOwner);
      if (!data || this.mode !== 'guest') return;
      this.applySnapshot(epoch, data);
    } catch (e) {
      this.goHome('Beitreten nicht möglich: ' + (e as Error).message);
    }
  }

  private applySnapshot(epoch: number, data: unknown) {
    try {
      if (this.mode !== 'guest') return;
      const sim = Sim.deserialize(data as Parameters<typeof Sim.deserialize>[0]);
      if (epoch !== this.epoch) { this.gCmds.clear(); this.epoch = epoch; }
      for (const t of [...this.gCmds.keys()]) if (t <= sim.tick) this.gCmds.delete(t);
      this.hostTick = Math.max(this.hostTick, sim.tick);
      const first = this.sim.tick === 0 || this.syncing;
      this.setSim(sim, true);
      this.syncing = false;
      this.joinSynced = true;
      if (this.link instanceof RoomLink) this.link.setReady(true);
      if (first) this.toast(`Du bist in der Fabrik von ${this.worldOwnerName}!`, 'good');
    } catch (e) {
      this.goHome('Beitreten nicht möglich: ' + (e as Error).message);
    }
  }

  private guestStep(dt: number) {
    if (this.syncing) {
      this.acc = 0;
      // keine Antwort? nach 8 s erneut nach dem Spielstand fragen
      if (performance.now() - this.lastResync > 8000) this.requestResync(true);
      return;
    }
    const behind = this.hostTick - this.sim.tick;
    if (behind > 400) { this.requestResync(); return; }
    if (behind <= 0) { this.acc = Math.min(this.acc, DT); return; }
    this.acc += dt * (behind > 12 ? 3 : behind > 6 ? 1.4 : 1);
    let steps = 0;
    while (this.acc >= DT && this.sim.tick < this.hostTick && steps < 40) {
      const t = this.sim.tick + 1;
      const cmds = this.gCmds.get(t);
      if (cmds) { for (const [pid, c] of cmds) applyCmd(this.sim, pid, c); this.gCmds.delete(t); }
      this.sim.step();
      this.acc -= DT;
      steps++;
      if (this.hostHash && this.hostHash[0] === this.sim.tick && this.hostHash[1] !== simHash(this.sim)) {
        console.warn('Abweichung erkannt – lade neu');
        this.requestResync();
        break;
      }
    }
  }

  // ---------------------------------------------------------------- Chat & Mauszeiger
  private onCursor(p: any) {
    if (!p || typeof p.pid !== 'string' || p.pid === this.pid || typeof p.x !== 'number' || typeof p.z !== 'number') return;
    const old = this.cursors.get(p.pid);
    const look = cleanLook(p.lk) ?? old?.look;
    this.cursors.set(p.pid, { name: String(p.name || '?').slice(0, 16), x: p.x, z: p.z, t: performance.now(),
      y: typeof p.y === 'number' ? p.y : undefined, yaw: typeof p.yaw === 'number' ? p.yaw : undefined, walk: !!p.walk, hold: !!p.hold, look });
  }
  private onChat(p: any) {
    if (!p || typeof p.text !== 'string') return;
    this.chat = [...this.chat.slice(-30), { id: ++this.chatId, name: String(p.name || '?').slice(0, 16), text: p.text.slice(0, 200), mine: false }];
    this.emit();
  }
  sendChat(text: string) {
    text = text.trim().slice(0, 200);
    const me = this.myName;
    if (!text || !this.link || !me) return;
    this.link.send('chat', { name: me, text });
    this.chat = [...this.chat.slice(-30), { id: ++this.chatId, name: me, text, mine: true }];
    this.emit();
  }

  // ---------------------------------------------------------------- Befehle
  // Jede Änderung an der Fabrik läuft hier durch
  run(cmd: Cmd) {
    if (this.mode === 'offline') { applyCmd(this.sim, this.pid, cmd); this.emit(); }
    else if (this.mode === 'host') this.pending.push({ pid: this.pid, cmd });
    else if (this.link && !this.syncing) this.link.send('cmd', { e: this.epoch, pid: this.pid, cmd });
  }

  myManual(): Manual { return this.sim.getManual(this.pid); }
  myHands() { return this.sim.handsOf(this.pid); }

  buildMenuOpen = false;

  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.r = new GameRenderer(canvas, this.sim);
    this.applySettings();
    this.r.player.onStep = () => sfx.step();
    this.setView(this.settings.startView);
    // Musik startet beim ersten Klick/Tastendruck (Browser erlauben vorher keinen Ton)
    const startAudio = () => { startMusic(); window.removeEventListener('pointerdown', startAudio); window.removeEventListener('keydown', startAudio); };
    window.addEventListener('pointerdown', startAudio);
    window.addEventListener('keydown', startAudio);
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      this.r!.resize(rect.width, rect.height);
    };
    resize();
    // Hochformat (Handy): weiter herauszoomen, damit der ganze Berg zu sehen ist
    const rect0 = canvas.getBoundingClientRect();
    if (rect0.height > rect0.width && this.view === "build") { this.r.cam.dist = 140; this.r.cam.tz = PILE_CY + 8; }
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window | Document, ev: string, fn: (e: never) => void, opts?: AddEventListenerOptions) => {
      el.addEventListener(ev, fn as EventListener, opts);
      this.cleanup.push(() => el.removeEventListener(ev, fn as EventListener));
      return undefined as unknown as K;
    };
    on(canvas, 'pointerdown', (e: PointerEvent) => {
      // Erster Klick ins Spiel fängt die Maus ein (nur am PC im Laufen-Modus)
      if (this.fpActive && !this.fpLocked && e.pointerType === 'mouse' && !this.quickMenu) { try { canvas.requestPointerLock(); } catch { /* egal */ } return; }
      if (this.fpActive && this.fpLocked && this.quickMenu) { this.quickMenu = false; this.emit(); }
      this.onDown(this.fpFix(e));
    });
    on(canvas, 'pointermove', (e: PointerEvent) => this.onMove(this.fpFix(e)));
    on(canvas, 'pointerup', (e: PointerEvent) => this.onUp(this.fpFix(e)));
    on(canvas, 'pointercancel', (e: PointerEvent) => this.onUp(this.fpFix(e), true));
    on(document, 'pointerlockchange', () => { this.fpLocked = document.pointerLockElement === canvas; this.emit(); });
    on(canvas, 'pointerleave', () => { this.hover = null; this.tooltip = null; this.updatePreview(); });
    on(canvas, 'wheel', (e: WheelEvent) => { e.preventDefault(); this.r!.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
    on(canvas, 'contextmenu', (e: Event) => e.preventDefault());
    on(window, 'keydown', (e: KeyboardEvent) => this.onKey(e, true));
    on(window, 'keyup', (e: KeyboardEvent) => this.onKey(e, false));
    on(document, 'visibilitychange', () => { if (document.hidden) this.save(); });
    on(window, 'beforeunload', () => this.save());
    on(window, 'pagehide', () => this.save());
    this.cleanup.push(() => ro.disconnect());
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
    import('./render/icons').then((m) => m.renderIcons()).then((icons) => { this.icons = icons; this.emit(); });
  }

  detach() {
    cancelAnimationFrame(this.raf);
    this.cleanup.forEach((f) => f());
    this.cleanup = [];
  }

  // ---------------------------------------------------------------- Spielschleife
  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    // Große Pausen (Tab im Hintergrund) werden NICHT nachgeholt – kein Offline-Farmen
    // Bildraten-Begrenzung aus den Einstellungen
    const lim = this.settings.fpsLimit;
    if (lim && now - this.lastRender < 1000 / lim - 2) return;
    this.lastRender = now;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    // Hauptmenü: Spiel pausiert, Kamera kreist langsam um die Fabrik
    if (this.paused) {
      this.acc = 0;
      if (this.r) { const c = this.r.cam; c.follow = false; c.yaw += dt * 0.06; c.tx += (PILE_CX - c.tx) * dt; c.tz += (PILE_CY + 16 - c.tz) * dt; c.dist += (80 - c.dist) * dt; c.pitch += (0.72 - c.pitch) * dt; }
    } else if (this.hold && this.mode === 'offline') this.acc = 0;
    else this.stepSim(dt);
    if (this.view === 'walk') this.updateWalk(dt);
    else {
      this.keyboardCamera(dt);
      const p = this.player;
      this.r?.updatePlayer(dt, p.x, p.y, p.z, p.yaw, 0, false, this.myManual().slots.length > 0, true);
      this.checkStation();
    }
    this.activityTimer += dt;
    if (this.activityTimer > 0.5) {
      this.activityTimer = 0;
      this.ambientSound();
    }
    if (this.r && this.mode !== 'offline') {
      const now = performance.now();
      for (const [id, c] of this.cursors) if (now - c.t > 6000) this.cursors.delete(id);
      this.r.setCursors(this.cursors);
    }
    this.r!.myPid = this.pid;
    this.r!.render(dt, Math.min(1, this.acc / DT));
    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 1) {
      this.fps = Math.round(this.fpsFrames / this.fpsTime);
      this.fpsFrames = 0;
      this.fpsTime = 0;
      this.autoTune();
    }
    this.uiTimer += dt;
    if (this.uiTimer > 0.2) { this.uiTimer = 0; this.updateTutorial(); this.checkScenarioToast(); this.checkMilestones(); this.emit(); }
    this.saveTimer += dt;
    if (this.saveTimer > 15) { this.saveTimer = 0; this.save(); }
  };

  private stepSim(dt: number) {
    if (this.mode === 'guest') {
      this.guestStep(dt);
      // Ist der Besitzer noch da?
      if (!this.syncing && this.players.length && !this.players.some((p) => p.id === (this.hostPid ?? this.worldOwner))) {
        this.ownerMissing += dt;
        if (this.ownerMissing > 6) { this.ownerMissing = 0; if (this.shared) { this.takeOverShared(); return; } if (!(this.roomMode && this.migrateHost())) this.goHome(`${this.worldOwnerName} ist nicht mehr online – zurück in deine Fabrik.`); }
      } else this.ownerMissing = 0;
      return;
    }
    this.acc += dt;
    let steps = 0;
    while (this.acc >= DT && steps < 10) {
      if (this.mode === 'host') {
        const cmds = this.pending.splice(0);
        for (const c of cmds) applyCmd(this.sim, c.pid, c.cmd);
        this.sim.step();
        for (const c of cmds) this.outCmds.push([this.sim.tick, c.pid, c.cmd]);
      } else {
        this.sim.step();
      }
      this.acc -= DT;
      steps++;
    }
    if (steps === 10) this.acc = 0;
    if (this.mode === 'host' && this.link) {
      this.sendTimer += dt;
      if (this.sendTimer >= 0.2 || this.outCmds.length > 30) {
        this.sendTimer = 0;
        if (this.players.length > 1) this.link.send('tick', { e: this.epoch, t: this.sim.tick, c: this.outCmds, h: simHash(this.sim) });
        this.outCmds = [];
      }
    }
  }

  private keyboardCamera(dt: number) {
    if (!this.keys.size || !this.r) return;
    const c = this.r.cam;
    const sp = c.dist * 0.9 * dt;
    const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
    let mx = 0, mz = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) { mx += fx; mz += fz; }
    if (this.keys.has('s') || this.keys.has('arrowdown')) { mx -= fx; mz -= fz; }
    if (this.keys.has('d') || this.keys.has('arrowright')) { mx += rx; mz += rz; }
    if (this.keys.has('a') || this.keys.has('arrowleft')) { mx -= rx; mz -= rz; }
    if (mx || mz) this.r.pan(mx * sp, mz * sp);
    if (this.keys.has('q')) this.r.rotate(dt * 1.6, 0);
    if (this.keys.has('e')) this.r.rotate(-dt * 1.6, 0);
  }

  // ---------------------------------------------------------------- Speichern
  async save() {
    if (this.saving || !this.loaded) return; // vor dem Start nichts überschreiben
    this.saving = true;
    try {
      if (this.mode === 'offline' || (this.mode === 'host' && this.roomMode)) { await saveGame(this.sim.serialize()); this.cloudSave(); }
      else if (this.mode === 'host') await this.saveOnline(this.sim.serialize());
      if (this.mode !== 'guest') this.lastSaved = Date.now();
    } catch (e) {
      console.warn('Speichern fehlgeschlagen', e);
    }
    this.saving = false;
  }

  private saveOnline(data: ReturnType<Sim['serialize']>) {
    if (this.shared && this.worldOwner === this.shared.id) return this.net.saveShared(this.shared.id, data);
    return this.net.saveWorld(data, this.worldOwner ?? undefined);
  }

  exportSave() { exportFile(this.sim.serialize()); }

  async importSave(file: File) {
    try {
      const data = await readFile(file);
      if (this.mode === 'guest') throw new Error('Nur in deiner eigenen Fabrik möglich.');
      const sim = Sim.deserialize(data);
      if (this.mode === 'host' && sim.manuals[LOCAL] && !sim.manuals[this.pid]) { sim.manuals[this.pid] = sim.manuals[LOCAL]; delete sim.manuals[LOCAL]; }
      this.replaceWorld(sim);
      await this.save();
      this.toast('Spielstand importiert.', 'good');
    } catch (e) {
      this.toast('Import fehlgeschlagen: ' + (e as Error).message, 'bad');
    }
  }

  get creative() { return !!this.sim.stats.creative; }

  /** Franchise-Stufe: so oft hast du schon gewonnen */
  franchiseLevel() { return Math.min(FRANCHISE_MAX, Number(ls.get('bm-franchise') || 0) | 0); }
  // ---------------------------------------------------------------- Banner, Foto, Ereignisse, Berater
  banner: { id: number; text: string; sub?: string } | null = null;
  private bannerId = 0;
  showBanner(text: string, sub?: string) {
    const b = { id: ++this.bannerId, text, sub };
    this.banner = b; this.emit();
    setTimeout(() => { if (this.banner?.id === b.id) { this.banner = null; this.emit(); } }, 4200);
  }
  photo = false;
  togglePhoto() { this.photo = !this.photo; if (this.photo) this.toast('📷 Fotomodus – F2 beendet ihn. Mach einen Screenshot mit deinem Gerät!'); this.emit(); }
  private lastPhase = -1;
  private lastEvent: string | null = null;
  private checkMilestones() {
    const ph = this.sim.phase();
    if (this.lastPhase >= 0 && ph > this.lastPhase && !this.syncing) {
      this.showBanner(PHASES[ph], 'Neue Phase erreicht!');
      this.r?.shake(0.5); sfx.fanfare();
      const b = this.sim.buildingList().find((x) => x.type === 'base');
      if (b) this.r?.confettiAt(b.x + b.w / 2, b.y + b.h + 2);
    }
    this.lastPhase = ph;
    const ev = marketEvent(this.sim.tick);
    const key = ev ? ev.kind + Math.floor((this.sim.tick - 12000) / 21000) : null;
    if (key !== this.lastEvent) {
      this.lastEvent = key;
      if (ev && !this.syncing) this.showBanner(ev.kind === 'hype' ? '🔥 Bananen-Hype!' : '📉 Überangebot', ev.kind === 'hype' ? `Verkäufe der Fabrik ×${ev.mult} für 2 Minuten` : 'Verkäufe der Fabrik ×0,75 für 2 Minuten – nicht ärgern, es geht vorbei');
    }
    // Fusionsreaktor: Hinweis beim Zünden und beim Herunterfahren (Kern fehlt)
    const burning = this.sim.fusionOn; // brennender Kern im Bananen-Fusionsreaktor
    if (burning && !this.fusionWas && !this.syncing) { this.showBanner('⚛ Fusion zündet!', 'Gewaltige Energie · +50 % Erlös · +25 % Tempo'); this.r?.shake(0.4); sfx.fanfare(); }
    this.fusionWas = burning;
    const st0 = this.sim.stats;
    if ((st0.ctDone ?? 0) > this.ctSeen) { this.ctSeen = st0.ctDone ?? 0; this.toast('📦 Lieferauftrag erfüllt – Belohnung kassiert!', 'good'); sfx.fanfare(); }
    if (st0.skillGate && this.sim.playerLevel > this.lvlSeen) {
      if (this.lvlSeen > 0) { this.showBanner(`⭐ Level ${this.sim.playerLevel}!`, `+${this.sim.stats.treeDone ? 1 : SKILL_POINTS} Skillpunkt${this.sim.stats.treeDone ? '' : 'e'} · ${this.sim.skillPoints} frei – ${this.sim.stats.treeDone ? 'gegen Geld tauschen' : 'im Skilltree ausgeben'}`); sfx.fanfare(); }
      this.lvlSeen = this.sim.playerLevel;
    }
    // Prestige: ab 1 Mio $ darf man mit Bonus neu starten (Ziel dann 10 Mio $)
    const st = this.sim.stats;
    if (!st.creative && this.mode !== 'guest' && !st.prestigeAsked && st.maxMoney >= 1e6 && !st.prestigeGoal) { st.prestigeAsked = true; this.prestigeOffer = true; this.emit(); }
    if (st.prestigeGoal && !st.prestigeDone && st.maxMoney >= st.prestigeGoal) {
      st.prestigeDone = true;
      ls.set('bm-franchise', String(Math.min(FRANCHISE_MAX, this.franchiseLevel() + 1)));
      this.showBanner('🌟 Prestige-Ziel erreicht!', '10 Mio $ geschafft – noch mehr dauerhafter Erlösbonus');
    }
    // Siegesfeier (einmal pro Spiel, auch für Mitspieler)
    if (this.sim.finished && !this.victoryShown) {
      this.victoryShown = true;
      this.setView('build');
      this.r?.startVictory(); sfx.fanfare();
      this.showBanner('🎆 Geschafft!', 'Du hast Banana Mountain durchgespielt!');
    }
    if (!this.sim.finished) this.victoryShown = false;
    // Franchise: gewonnene Partien zählen (nicht im Kreativmodus)
    if (this.sim.finished && !this.sim.stats.creative && !this.sim.stats.fcDone && this.mode !== 'guest') {
      this.sim.stats.fcDone = true;
      ls.set('bm-franchise', String(Math.min(FRANCHISE_MAX, this.franchiseLevel() + 1)));
      this.showBanner('🏆 Geschafft!', 'Neues Spiel+ bringt dauerhaft mehr Erlös');
    }
  }
  private fusionWas = false;
  prestigeOffer = false;
  private victoryShown = false;
  skillsOpen = false;
  lookOpen = false;
  private lvlSeen = 0;
  private ctSeen = 0;
  async prestige() {
    this.prestigeOffer = false;
    ls.set('bm-franchise', String(Math.min(FRANCHISE_MAX, this.franchiseLevel() + 1)));
    await this.newGame();
    this.sim.stats.prestigeGoal = 10_000_000;
    this.sim.stats.prestigeAsked = true;
    this.showBanner('🌟 Prestige-Lauf', 'Ziel: 10 Mio $ Kontostand · dauerhaft mehr Erlös');
  }
  /** Auswahl für das nächste neue Spiel (Karte und Szenario) */
  optMap = 'berg';
  optLevel = 1;
  optScn = '';
  private scnSeen = 0;
  checkScenarioToast() {
    const sc = this.sim.stats.scn;
    const st = sc ? sc.state : 0;
    if (st !== this.scnSeen) {
      this.scnSeen = st;
      if (st === 1) this.toast('🎯 Szenario geschafft!', 'good');
      if (st === 2) this.toast('⏱ Szenario gescheitert – die Zeit ist abgelaufen. Du kannst trotzdem weiterspielen.', 'bad');
    }
  }

  async newGame() {
    if (this.mode === 'guest') { this.toast('Ein neues Spiel geht nur in deiner eigenen Fabrik.', 'bad'); return; }
    if (this.mode === 'offline') await deleteGame();
    const sim = startSim(this.optMap, this.optScn, this.franchiseLevel(), this.optLevel);
    this.scnSeen = 0;
    this.replaceWorld(sim);
    await this.save();
    this.toast(`Neues Spiel: ${this.sim.total.toLocaleString('de-DE')} Bananen warten auf dich!`, 'good');
  }

  // Ganze Fabrik austauschen (als Gastgeber: Gäste laden neu)
  private replaceWorld(sim: Sim) {
    this.setSim(sim);
    if (this.mode === 'host') {
      this.epoch = Date.now() % 1e9;
      this.pending = [];
      this.outCmds = [];
      this.serveSync();
    }
  }

  private setSim(sim: Sim, keepView = false) {
    this.sim = sim;
    if (keepView) { this.r?.setSim(sim); this.select(this.selection.filter((id) => sim.get(id))); this.emit(); return; }
    this.selection = [];
    this.tool = { kind: 'select' };
    this.r?.setSim(sim);
    this.r?.setSelection([]);
    this.emit();
  }

  setSettings(s: Partial<Settings>, persist = true) {
    this.settings = { ...this.settings, ...s };
    if (persist) {
      ls.set(SETTINGS_KEY, JSON.stringify(this.settings));
      this.autoLowered = false;
    } else this.autoLowered = true;
    this.applySettings();
    this.emit();
  }

  resetSettings() { this.setSettings({ ...DEFAULT_SETTINGS }); }

  // Läuft es zu langsam, wird die Grafik automatisch eine Stufe gesenkt
  private autoTune() {
    const s = this.settings;
    const lim = s.fpsLimit || 60;
    // Nur für diese Sitzung und nie unter „Mittel“ – die gespeicherten Einstellungen bleiben, wie der Spieler sie gewählt hat
    if (!s.autoQuality || document.hidden || this.paused || performance.now() - this.startedAt < 15000) return;
    if (this.fps < Math.min(40, lim * 0.7)) this.slowSeconds++; else this.slowSeconds = 0;
    if (this.slowSeconds < 4) return;
    this.slowSeconds = 0;
    if (s.ao === 'on') { this.setSettings({ ao: 'off' }, false); this.toast('Ruckelt es? Plastische Schatten (AO) wurden ausgeschaltet.'); return; }
    if (s.quality > 0) {
      this.setSettings({ quality: s.quality - 1 }, false);
      this.toast(`Grafik automatisch auf „${QUALITIES[s.quality].name}“ gesenkt, damit es flüssig läuft.`);
    }
  }

  private applySettings() {
    const s = this.settings;
    if (this.r) {
      this.r.setTuning({ resScale: s.resScale, lodScale: s.lodScale, shadows: s.shadows, effects: s.effects, ao: s.ao }, s.fov);
      this.r.setQuality(QUALITIES[s.quality]);
      this.r.dayNight = s.dayNight;
      this.r.setLook(s.look);
      if (this.goldFound) this.r.player.setGoldHelmet();
    }
    setVolumes({ master: s.master, music: s.music, sfx: s.sfx, musicOn: s.musicOn });
    this.running = s.runToggle;
  }

  // ---------------------------------------------------------------- Laufen & Ansicht
  setView(v: View) {
    this.view = v;
    if (v === 'walk' && (this.pcWalk || this.fpTouch) && !this.aimHintShown && this.loaded) { this.aimHintShown = true; setTimeout(() => this.toast(this.fpTouch ? '👁 Ich-Perspektive: Joystick links zum Laufen, Wischen zum Umschauen. Umschalten in den Einstellungen.' : this.fpActive ? '👁 Klicke ins Spiel, dann steuerst du mit der Maus. W/A/S/D laufen, Tab = Bau-Menü, Esc gibt die Maus frei, F3 = Dritte Person.' : '🖱 Die Figur läuft zum Mauszeiger (W vor, S zurück, A/D seitwärts). Tab öffnet das Bau-Menü.'), 600); }
    if (v !== 'walk') { this.quickMenu = false; this.r?.setAim(null, 0); if (this.r) this.r.cam.fp = false; if (document.pointerLockElement) document.exitPointerLock(); }
    const r = this.r;
    if (!r) return;
    const c = r.cam;
    c.follow = v === 'walk';
    r.setGrid(v === 'build');
    if (v === 'walk') {
      c.dist = 5; c.pitch = 0.3;
      c.tx = this.player.x; c.tz = this.player.z; c.ty = this.player.y;
    } else {
      c.dist = 40; c.pitch = 0.95;
    }
    this.emit();
  }
  toggleView() { this.setView(this.view === 'walk' ? 'build' : 'walk'); }

  // Kann die Figur hier stehen? (Gebäude blockieren, Bänder und Logistik nicht)
  private blocked(x: number, z: number, fromY: number): boolean {
    const R = 0.18;
    for (const [dx, dz] of [[-R, -R], [R, -R], [-R, R], [R, R]]) {
      const tx = Math.floor(x + dx), tz = Math.floor(z + dz);
      if (tx < 0 || tz < 0 || tx >= MAP_W || tz >= MAP_H) return true;
      const e = this.sim.entAt(tx, tz);
      if (e && e.kind === 'building' && BUILDINGS[e.type].category !== 'logistic') return true;
      if (this.r!.groundHeight(x + dx, z + dz) - fromY > 0.75) return true; // zu steil
    }
    return false;
  }

  private updateWalk(dt: number) {
    const r = this.r!;
    const p = this.player;
    this.applyGold();
    if (r.nearGold(p.x, p.z)) {
      this.goldFound = true; ls.set('bm-gold', '1');
      r.setGoldFound(true); r.player.setGoldHelmet(); r.confettiAt(p.x, p.z);
      sfx.fanfare();
      this.toast('✨ Goldene Banane gefunden! Dein Helm glänzt jetzt golden.', 'good');
    }
    const c = r.cam;
    const k = this.keys;
    const fp = this.fpActive;
    c.fp = fp;
    // PC-Maussteuerung: der Mauszeiger ist die Blick- und Bewegungsachse (W läuft zum Zeiger, S zurück, A/D seitwärts)
    const aim = !fp && this.mouseAimActive && this.lastPointer ? r.groundPoint(this.lastPointer.x, this.lastPointer.y) : null;
    if (aim && Math.hypot(aim.x - p.x, aim.z - p.z) > 0.7) this.aimAng = Math.atan2(aim.z - p.z, aim.x - p.x);
    r.setAim(aim ? aim.x : null, aim ? aim.z : 0);
    const fx = aim ? Math.cos(this.aimAng) : -Math.sin(c.yaw), fz = aim ? Math.sin(this.aimAng) : -Math.cos(c.yaw);
    const rx = aim ? -fz : Math.cos(c.yaw), rz = aim ? fx : -Math.sin(c.yaw);
    let ix = 0, iz = 0;
    if (k.has('w') || k.has('arrowup')) { ix += fx; iz += fz; }
    if (k.has('s') || k.has('arrowdown')) { ix -= fx; iz -= fz; }
    if (k.has('d') || k.has('arrowright')) { ix += rx; iz += rz; }
    if (k.has('a') || k.has('arrowleft')) { ix -= rx; iz -= rz; }
    ix += rx * this.joy.x - fx * this.joy.y;
    iz += rz * this.joy.x - fz * this.joy.y;
    const len = Math.hypot(ix, iz);
    if (len > 1) { ix /= len; iz /= len; }
    const run = this.running !== (k.has('shift'));
    const maxSpeed = run ? 6.2 : 3.3;
    const tvx = ix * maxSpeed, tvz = iz * maxSpeed;
    const a = 1 - Math.exp(-(p.air ? 3 : 12) * dt);
    p.vx += (tvx - p.vx) * a;
    p.vz += (tvz - p.vz) * a;
    // Förderbänder nehmen dich mit
    let bx = 0, bz = 0;
    const under = this.sim.entAt(Math.floor(p.x), Math.floor(p.z));
    if (!p.air && under && under.kind === 'belt') {
      const sp = BELT_TIERS[under.tier].speed;
      bx = DX[under.dir] * sp; bz = DY[under.dir] * sp;
    }
    const mx = (p.vx + bx) * dt, mz = (p.vz + bz) * dt;
    if (!this.blocked(p.x + mx, p.z, p.y)) p.x += mx;
    if (!this.blocked(p.x, p.z + mz, p.y)) p.z += mz;
    // Schwerkraft & Boden
    const ground = r.groundHeight(p.x, p.z);
    p.vy -= 22 * dt;
    p.y += p.vy * dt;
    if (p.y <= ground || (!p.air && ground - p.y < 0.75 && p.y - ground < 0.2)) {
      if (p.air && p.vy < -5) sfx.land();
      p.y = ground;
      p.vy = 0;
      p.air = false;
    } else if (p.y > ground + 0.05) {
      p.air = true;
    }
    p.speed = Math.hypot(p.vx, p.vz);
    if (aim || fp || p.speed > 0.3) {
      const target = aim ? -this.aimAng : fp ? Math.atan2(-fz, fx) : Math.atan2(-p.vz, p.vx);
      let d = target - p.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      p.yaw += d * (1 - Math.exp(-12 * dt));
    }
    // Kamera schwenkt beim Vorwärtslaufen automatisch hinter die Figur
    const fwdInput = ix * fx + iz * fz;
    if (!aim && !fp && this.settings.camFollow && fwdInput > 0.25 && p.speed > 1 && performance.now() - this.lastCamDrag > 1200) {
      const behind = Math.atan2(-p.vx, -p.vz);
      let dy = behind - c.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      c.yaw += dy * (1 - Math.exp(-2.6 * dt * fwdInput));
      c.pitch += (0.32 - c.pitch) * (1 - Math.exp(-1.5 * dt));
    }
    // Kamera folgt weich
    if (fp) { c.tx = p.x; c.tz = p.z; } else {
    c.tx += (p.x - c.tx) * (1 - Math.exp(-14 * dt));
    c.tz += (p.z - c.tz) * (1 - Math.exp(-14 * dt)); }
    c.ty += (p.y - c.ty) * (1 - Math.exp(-8 * dt));
    {
      const sl = this.myManual().slots;
      if (fp && sl.length) r.setHeldView(sl.reduce((a, b) => Math.max(a, (b.mask & 1) + ((b.mask >> 1) & 1) + ((b.mask >> 2) & 1)), 0), Math.min(1, p.speed / 3), dt);
      else r.clearHeldView();
    }
    r.updatePlayer(dt, p.x, p.y, p.z, p.yaw, p.speed, p.air, this.myManual().slots.length > 0, !fp, this.myManual().slots.length > 0 && this.myManual().slots.every((b) => b.mask === 7));
    if (fp && this.canvas && this.tool.kind !== 'select') {
      // Bau-Vorschau folgt dem Fadenkreuz
      const rc = this.canvas.getBoundingClientRect();
      this.hover = r.pickTile(rc.left + rc.width / 2, rc.top + rc.height / 2);
      this.updatePreview();
    }
    this.checkStation();
    // Mitspieler sehen dich laufen
    const now = performance.now();
    if (this.link && this.myName && this.players.length > 1 && now - this.lastAvatarSend > 100) {
      this.lastAvatarSend = now;
      const lk = performance.now() - this.lookSent > 4000 ? (this.lookSent = performance.now(), this.settings.look) : undefined;
      this.link.send('cursor', { pid: this.pid, name: this.myName, x: p.x, z: p.z, y: p.y, yaw: p.yaw, walk: true, hold: this.myManual().slots.length > 0, lk });
    }
  }

  // An der Station? (für Anzeige, E-Taste und Verkaufskorb)
  private checkStation() {
    const st = this.findStation();
    if (st !== this.stationNear) { this.stationNear = st; this.emit(); }
    // Steht die Figur nah genug am Berg zum Greifen?
    const near = this.sim.nearestPileTile(Math.floor(this.player.x), Math.floor(this.player.z), 3) >= 0;
    if (near !== this.pileNear) { this.pileNear = near; this.emit(); }
    const m = this.myManual();
    if (st && m.up.autosell && m.slots.some((b) => b.mask === 7) && performance.now() - this.lastAutoSell > 400) {
      this.lastAutoSell = performance.now();
      this.run({ k: 'sellHand', station: st, peeledOnly: true });
    }
  }

  jump() {
    if (this.view !== 'walk' || this.player.air) return;
    this.player.vy = 5.8;
    this.player.air = true;
    sfx.jump();
  }

  // Banane in der Nähe der Figur greifen
  grabNear() {
    const p = this.player;
    const tile = this.sim.nearestPileTile(Math.floor(p.x), Math.floor(p.z), 3);
    this.grabFromPile(tile < 0 ? -1 : tile);
  }

  // ---------------------------------------------------------------- Werkzeuge & Aktionen
  setTool(t: Tool) {
    this.tool = t;
    this.gesture = 'none';
    this.path = [];
    if (t.kind !== 'select') this.select([]);
    this.updatePreview();
    this.emit();
  }

  select(ids: number[]) {
    this.selection = ids.filter((id) => this.sim.get(id));
    if (this.selection.length === 1) { const e = this.sim.get(this.selection[0]); if (e && e.kind === 'building') this.r?.pulse(e.x + e.w / 2, e.y + e.h / 2, '#7fd4ff', Math.max(e.w, e.h) * 0.7 + 0.6); }
    this.r?.setSelection(this.selection);
    this.emit();
  }

  rotateTool() {
    const t = this.tool;
    if (t.kind === 'build' || t.kind === 'belt' || t.kind === 'move') { t.dir = (t.dir + 1) % 4; this.updatePreview(); this.emit(); return; }
    if (t.kind === 'moveMany') { t.rot = (t.rot + 1) % 4; t.bp = this.sim.rotateBlueprint(t.bp); this.updatePreview(); this.emit(); return; }
    if (this.selection.length > 1) { this.startMove(); const m = this.tool; if (m.kind === 'moveMany') this.rotateTool(); return; }
    if (this.selection.length === 1) {
      const e = this.sim.get(this.selection[0]);
      if (e && e.kind === 'building' && !this.sim.canPlace(e.type, e.x, e.y, (e.dir + 1) % 4, e.id)) { this.toast('Drehen nicht möglich – kein Platz.', 'bad'); return; }
      this.run({ k: 'rotate', id: this.selection[0] });
    }
  }

  demolishSelection() {
    let refund = 0;
    for (const id of this.selection) refund += this.sim.get(id)?.invested || 0;
    if (this.selection.length) this.run({ k: 'demolish', ids: [...this.selection] });
    if (this.selection.length) this.toast(`Abgerissen – ${formatMoney(refund)} erstattet.`, 'good');
    this.select([]);
  }

  upgradeSelection() {
    const prices = this.selection.map((id) => this.sim.upgradePrice(id)).filter((c): c is number => c !== null);
    if (!prices.length) { this.toast('Schon auf dem höchsten Level.', 'bad'); return; }
    if (this.sim.money < Math.min(...prices)) { this.toast('Nicht genug Geld.', 'bad'); return; }
    this.run({ k: 'upgrade', ids: [...this.selection] });
    for (const id of this.selection) { const e = this.sim.get(id); if (e && e.kind === 'building') { this.r?.pulse(e.x + e.w / 2, e.y + e.h / 2, '#ffd21f', Math.max(e.w, e.h) * 0.9 + 1.2); this.r?.celebrate(e.x + e.w / 2, e.y + e.h / 2, '▲ ' + (isEn() ? 'Level ' : 'Stufe ') + e.level, 'bonus'); } }
  }

  upgradeSelectionCost(): number {
    let c = 0;
    for (const id of this.selection) c += this.sim.upgradePrice(id) || 0;
    return c;
  }

  toggleSelection() {
    this.run({ k: 'toggle', ids: [...this.selection] });
  }

  copySelection() {
    const bp = this.sim.copy(this.selection);
    if (!bp) return;
    this.clipboard = bp;
    this.setTool({ kind: 'paste', bp });
    this.toast(`${bp.entries.length} Teile kopiert – klicke zum Einfügen (${formatMoney(this.sim.blueprintCost(bp))}).`);
  }

  startMove() {
    if (this.selection.length > 1) {
      const ids = this.selection.filter((id) => { const e = this.sim.get(id); return !!e && !(e.kind === 'building' && BUILDINGS[e.type].fixed); });
      const bp = this.sim.copy(ids);
      if (!bp || !ids.length) return;
      const list = ids.map((id) => this.sim.get(id)!);
      this.setTool({ kind: 'moveMany', ids, bp, x0: Math.min(...list.map((e) => e.x)), y0: Math.min(...list.map((e) => e.y)), rot: 0 });
      this.toast(isEn() ? `Moving ${ids.length} parts – click the new spot (R rotates).` : `${ids.length} Teile verschieben – klicke auf den neuen Platz (R dreht).`);
      return;
    }
    if (this.selection.length !== 1) return;
    const e = this.sim.get(this.selection[0]);
    if (e) this.setTool({ kind: 'move', id: e.id, dir: e.dir });
  }

  undo() {
    if (!this.sim.canUndo(this.pid)) { this.toast('Nichts zum Rückgängigmachen.', 'bad'); return; }
    this.run({ k: 'undo' });
    sfx.build();
    this.toast('Rückgängig gemacht – Geld erstattet.', 'good');
  }

  showHelp = false;

  sellSalvage() {
    this.run({ k: 'salvage' });
    this.toast('Bergungskiste wird verkauft.', 'good');
  }

  // Handarbeit
  // Rückgabe: ob ein Streifen abgezogen werden kann
  peelStrip(strip: number) {
    const m = this.myManual();
    if (!m.slots.some((b) => b.mask !== 7)) return 0;
    this.run({ k: 'peel', strip });
    return 1;
  }
  // Verkaufen nur an einer Station (Base oder Verkaufsstand) in der Nähe der Figur
  // Taste C: nächsten Schalenstreifen abziehen
  peelNext() {
    const m = this.myManual();
    const b = m.slots.find((x) => x.mask !== 7);
    if (!b) {
      this.toast(m.slots.length ? 'Schon fertig geschält – bring sie zur Base!' : 'Du hältst keine Banane – nimm eine am Berg (E).', 'bad');
      return;
    }
    let strip = 0;
    while (strip < 3 && (b.mask & (1 << strip))) strip++;
    if (this.peelStrip(strip)) sfx.peel();
  }

  manualSellAll() {
    const st = this.stationNear;
    if (!st) { this.toast('Bring die Bananen zur Bananen-Base – nur dort kannst du verkaufen.', 'bad'); return; }
    if (!this.myManual().slots.length) return;
    this.run({ k: 'sellHand', station: st });
  }

  // Verkaufsstation in Reichweite der Figur (Abstand zur Grundfläche)
  stationNear = 0;
  pileNear = false;
  private findStation(): number {
    const p = this.player;
    let best = 0, bd = 2.3;
    for (const e of this.sim.ents.values()) {
      if (e.kind !== 'building' || BUILDINGS[e.type].category !== 'sell' || !e.enabled) continue;
      const dx = Math.max(e.x - p.x, 0, p.x - (e.x + e.w));
      const dz = Math.max(e.y - p.z, 0, p.z - (e.y + e.h));
      const d = Math.hypot(dx, dz);
      if (d < bd) { bd = d; best = e.id; }
    }
    return best;
  }
  private lastAutoSell = 0;
  private lastCamDrag = 0;
  private slowSeconds = 0;
  private startedAt = performance.now();
  autoLowered = false;
  buyManual(id: ManualUpgradeId) {
    const cost = this.sim.manualUpgradeCost(id, this.pid);
    if (cost === null || this.sim.money < cost) { this.toast('Nicht genug Geld.', 'bad'); return; }
    this.run({ k: 'buyHand', id });
  }
  // Banane nehmen – nur wenn die Figur nah am Berg steht (Knopf, E, Leertaste und Klick)
  grabFromPile(tile = -1): boolean {
    if (this.myManual().slots.length >= this.myHands()) { this.toast('Deine Hände sind voll – erst schälen!', 'bad'); return false; }
    if (this.sim.pileRemaining <= 0) { this.toast('Keine Bananen mehr im Berg.', 'bad'); return false; }
    const p = this.player;
    if (tile < 0) tile = this.sim.nearestPileTile(Math.floor(p.x), Math.floor(p.z), 3);
    if (tile < 0) { this.toast('Geh näher an den Bananenberg, um eine Banane zu nehmen.', 'bad'); return false; }
    const tx = (tile % MAP_W) + 0.5, tz = Math.floor(tile / MAP_W) + 0.5;
    if (Math.hypot(tx - p.x, tz - p.z) > 6) { this.toast('Zu weit weg – lauf näher an den Berg.', 'bad'); return false; }
    this.run({ k: 'take', tile });
    this.r?.player.grab();
    sfx.grab();
    return true;
  }
  setFilter(id: number, stage: number) { this.run({ k: 'filter', id, stage }); }
  nodeCfg(id: number, cfg: { outMask?: number; prio?: boolean; mask?: number }) { this.run({ k: 'nodeCfg', id, ...cfg }); }
  /** Alle Förderbänder (und Teiler/Filter …) auf eine Stufe bringen – Gebäude bleiben, wie sie sind */
  upgradeAllBelts(tier: number) {
    const cost = this.sim.beltUpgradeAllCost(tier);
    if (cost <= 0) { this.toast('Alle Bänder sind schon mindestens auf dieser Stufe.', 'bad'); return; }
    if (this.sim.money < cost) { this.toast('Nicht genug Geld für alle Bänder.', 'bad'); return; }
    const n = this.sim.beltUpgradeAllCount(tier);
    this.run({ k: 'beltsAll', tier });
    sfx.upgrade();
    this.toast(`${n} Bänder auf „${BELT_TIERS[tier].name}“ verbessert.`, 'good');
  }
  upgradeOne(id: number) {
    const c = this.sim.upgradePrice(id);
    if (c === null || this.sim.money < c) { this.toast('Nicht genug Geld.', 'bad'); return false; }
    this.run({ k: 'upgrade', ids: [id] });
    { const e = this.sim.get(id); if (e && e.kind === 'building') { this.r?.pulse(e.x + e.w / 2, e.y + e.h / 2, '#ffd21f', Math.max(e.w, e.h) * 0.9 + 1.2); this.r?.celebrate(e.x + e.w / 2, e.y + e.h / 2, '▲ ' + (isEn() ? 'Level ' : 'Stufe ') + e.level, 'bonus'); } }
    return true;
  }

  focusPile() { this.r?.focus(PILE_CX, PILE_CY); }

  // ---------------------------------------------------------------- Vorschau
  /** Maschine über ein Förderband gehalten: automatisch in Bandrichtung drehen und so ausrichten,
   *  dass das Band genau in den Eingang läuft und am Ausgang weitergeht */
  /** Maschine auf ein Förderband gesetzt: sucht Lage + Drehung, in der das ankommende Band genau in den Eingang
   *  läuft und der Ausgang auf das weiterführende Band zeigt (auch bei Kurven/Versatz). `fix`: Bandstück vor dem
   *  Eingang, das dafür zur Maschine gedreht werden muss. */
  private beltSnap(type: string, dir: number, tile: { x: number; y: number }): { x: number; y: number; dir: number; snap: boolean; fix?: [number, number, number] } {
    const plain = { ...this.placementOrigin(type, dir, tile), dir, snap: false };
    if (NODE_TYPES.has(type) || !hasInput(type) || !hasOutput(type)) return plain;
    const sim = this.sim, def = BUILDINGS[type];
    const beltAt = (x: number, y: number) => { const e = sim.entAt(x, y); return e && e.kind === 'belt' ? e : null; };
    // Nur wenn die Maschine (so wie sie gerade gehalten wird) wirklich auf Band liegt
    if (!sim.footprint(type, plain.x, plain.y, dir).some(([fx, fy]) => beltAt(fx, fy))) return plain;
    let best: { x: number; y: number; dir: number; snap: boolean; fix?: [number, number, number] } | null = null, bestScore = -1e9;
    for (let d = 0; d < 4; d++) {
      const [w, h] = rotatedSize(def, d);
      // Die Maschine bleibt genau dort, wo man sie hinsetzt – nur die Drehung wird passend gewählt;
      // das Band legt die Simulation danach selbst um, sodass es hinein- und herausläuft
      { const po = this.placementOrigin(type, d, tile); const oy = po.y, ox = po.x;
        const fp = sim.footprint(type, ox, oy, d);
        const inFp = (x: number, y: number) => x >= ox && y >= oy && x < ox + w && y < oy + h;
        const under = fp.map(([fx, fy]) => beltAt(fx, fy)).filter((e) => !!e);
        if (!under.length || !sim.canPlace(type, ox, oy, d, 0, true, true)) continue;
        const b = { x: ox, y: oy, dir: d, type };
        const ins = [mainInputCell(b)];
        const [px, py] = outputCell(b);
        // Ankommende Bänder: außerhalb, zeigen auf ein überbautes Bandfeld
        let inOk = false, bad = 0, fix: [number, number, number] | undefined;
        for (const [fx, fy] of fp) for (let k = 0; k < 4; k++) {
          const nx = fx - DX[k], ny = fy - DY[k];
          if (inFp(nx, ny)) continue;
          const u = beltAt(nx, ny);
          if (!u || u.dir !== k || !beltAt(fx, fy)) continue; // u lief in ein Bandfeld unter der Maschine
          if (ins.some(([ix, iy]) => ix === nx && iy === ny)) { inOk = true; if (u.dir !== d) fix = [nx, ny, d]; }
          else if (!(nx === px && ny === py)) bad++;
        }
        // Auch ein Bandende direkt am Eingang, das nur seitlich vorbeizeigt, lässt sich drehen
        if (!inOk) for (const [ix, iy] of ins) {
          const u = beltAt(ix, iy);
          if (u && u.dir !== (d + 2) % 4 && under.some((e) => Math.abs(e!.x - ix) + Math.abs(e!.y - iy) === 1)) { inOk = true; fix = u.dir === d ? undefined : [ix, iy, d]; break; }
        }
        const o = beltAt(px, py);
        const outOk = !!o && o.dir !== (d + 2) % 4;
        const dist = Math.abs(ox + w / 2 - 0.5 - tile.x) + Math.abs(oy + h / 2 - 0.5 - tile.y);
        // Bevorzugt: Drehung in Laufrichtung des Bandes unter der Maschine
        const along = under.filter((e) => e!.dir === d).length, against = under.filter((e) => e!.dir === (d + 2) % 4).length;
        // Richtung, in der die Bananen ankommen (Band, das von außen hineinläuft) – danach richtet sich die Maschine
        let feedDir = -1;
        for (const [fx, fy] of fp) for (let k = 0; k < 4 && feedDir < 0; k++) { const u = beltAt(fx - DX[k], fy - DY[k]); if (u && u.dir === k && !inFp(u.x, u.y) && beltAt(fx, fy)) feedDir = k; }
        // Nie gegen die Laufrichtung des Bandes drehen – das Band wird danach ohnehin passend zum Eingang verlegt
        const score = (inOk ? 10 : 0) + (outOk ? 10 : 0) - bad * 6 - (fix ? 1 : 0) - dist * 0.3 + along * 4 - against * 40 + (feedDir === d ? 30 : feedDir === (d + 2) % 4 ? -60 : 0) - (d === dir ? 0 : 0.05);
        if (score > bestScore) { bestScore = score; best = { x: ox, y: oy, dir: d, snap: true }; }
      }
    }
    return best && best.snap ? best : plain;
  }

  private placementOrigin(type: string, dir: number, tile: { x: number; y: number }) {
    const [w, h] = rotatedSize(BUILDINGS[type], dir);
    return { x: tile.x - Math.floor((w - 1) / 2), y: tile.y - Math.floor((h - 1) / 2) };
  }

  private beltCells() {
    const t = this.tool as { kind: 'belt'; tier: number; dir: number };
    const p = this.path;
    return p.map((c, i) => {
      let dir = t.dir;
      if (i < p.length - 1) dir = dirBetween(c, p[i + 1]);
      else if (i > 0) dir = dirBetween(p[i - 1], c);
      // Letztes Feld: in ein angrenzendes Gebäude zeigen, das Bananen annimmt
      if (i === p.length - 1) {
        const into = this.acceptingNeighbor(c.x, c.y, dir);
        if (into >= 0) dir = into;
      }
      const e = this.sim.entAt(c.x, c.y);
      return { x: c.x, y: c.y, dir, ok: this.sim.cellFree(c.x, c.y) || (!!e && e.kind === 'belt') };
    });
  }

  // Richtung zu einem Nachbargebäude, das von hier etwas annehmen würde (-1 = keins)
  private acceptingNeighbor(x: number, y: number, pref: number): number {
    const order = [pref, (pref + 1) % 4, (pref + 3) % 4];
    for (const d of order) {
      const e = this.sim.entAt(x + DX[d], y + DY[d]);
      if (!e || e.kind !== 'building') continue;
      const cat = BUILDINGS[e.type].category;
      if (cat === 'sell') return d;
      if ((cat === 'machine' || cat === 'storage') && e.dir === d && (BUILDINGS[e.type].recipes ? inputCells(e) : [mainInputCell(e)]).some(([ix, iy]) => ix === x && iy === y)) return d;
    }
    return -1;
  }

  private updatePreview() {
    const r = this.r;
    if (!r) return;
    const t = this.tool;
    const h = this.hover;
    r.preview = { kind: 'none' };
    r.setSellZone((t.kind === 'build' && BUILDINGS[t.type].category === 'sell' && !BUILDINGS[t.type].fixed) || (t.kind === 'move' && (() => { const e = this.sim.get(t.id); return !!e && e.kind === 'building' && BUILDINGS[e.type].category === 'sell' && !BUILDINGS[e.type].fixed; })()));
    this.tooltip = null;
    const at = this.lastPointer;
    if (t.kind === 'build' && h) {
      const o = this.beltSnap(t.type, t.dir, h);
      const def = BUILDINGS[t.type];
      const fits = this.sim.canPlace(t.type, o.x, o.y, o.dir, 0, true, !NODE_TYPES.has(t.type));
      const money = this.sim.money >= def.price;
      r.preview = { kind: 'building', type: t.type, x: o.x, y: o.y, dir: o.dir, valid: fits && money };
      if (at) this.tooltip = { x: at.x, y: at.y, ok: fits && money, text: `${def.name} – ${formatMoney(def.price)}${!money ? ' (zu wenig Geld)' : !fits ? ' (kein Platz)' : o.snap ? ' · ins Band einbauen' : ''}` };
    } else if (t.kind === 'move' && h) {
      const e = this.sim.get(t.id);
      if (e && e.kind === 'building') {
        const o = this.placementOrigin(e.type, t.dir, h);
        r.preview = { kind: 'building', type: e.type, x: o.x, y: o.y, dir: t.dir, valid: this.sim.canPlace(e.type, o.x, o.y, t.dir, e.id) };
      } else if (e) {
        r.preview = { kind: 'belt', cells: [{ x: h.x, y: h.y, dir: t.dir, ok: this.sim.cellFree(h.x, h.y, e.id) && (!this.sim.onRoad(h.x, h.y) || this.sim.onRoad(e.x, e.y)) }] };
      }
    } else if (t.kind === 'belt') {
      if (this.gesture === 'beltDrag' && this.path.length) {
        const cells = this.beltCells();
        r.preview = { kind: 'belt', cells };
        const cost = this.sim.beltPathCost(cells, t.tier);
        if (at) this.tooltip = { x: at.x, y: at.y, ok: cost <= this.sim.money, text: `${cells.length} Felder – ${formatMoney(cost)}` };
      } else if (h) {
        r.preview = { kind: 'belt', cells: [{ x: h.x, y: h.y, dir: t.dir, ok: this.sim.cellFree(h.x, h.y) }] };
      }
    } else if (t.kind === 'moveMany' && h) {
      const ox = h.x - Math.floor(t.bp.w / 2), oy = h.y - Math.floor(t.bp.h / 2);
      const valid = this.sim.canMoveMany(t.ids, ox - t.x0, oy - t.y0, t.rot);
      r.preview = { kind: 'blueprint', blueprint: t.bp, x: ox, y: oy, valid };
      if (at) this.tooltip = { x: at.x, y: at.y, ok: valid, text: isEn() ? `Move ${t.ids.length} parts${valid ? '' : ' (no room)'}` : `${t.ids.length} Teile verschieben${valid ? '' : ' (kein Platz)'}` };
    } else if (t.kind === 'paste' && h) {
      const valid = this.sim.blueprintValid(t.bp, h.x, h.y) && this.sim.money >= this.sim.blueprintCost(t.bp);
      r.preview = { kind: 'blueprint', blueprint: t.bp, x: h.x, y: h.y, valid };
      if (at) this.tooltip = { x: at.x, y: at.y, ok: valid, text: `Einfügen – ${formatMoney(this.sim.blueprintCost(t.bp))}` };
    } else if (t.kind === 'demolish') {
      if (this.gesture === 'demolishBox' && this.startTile && h) {
        r.preview = { kind: 'demolish', rect: rectOf(this.startTile, h) };
      } else if (h) {
        const e = this.sim.entAt(h.x, h.y);
        if (e) {
          const w = e.kind === 'belt' ? 1 : e.w, hh = e.kind === 'belt' ? 1 : e.h;
          r.preview = { kind: 'demolish', rect: { x0: e.x, y0: e.y, x1: e.x + w - 1, y1: e.y + hh - 1 } };
          if (at) this.tooltip = { x: at.x, y: at.y, ok: true, text: `Abreißen: +${formatMoney(e.invested)} zurück` };
        }
      }
    } else if (t.kind === 'select' && this.gesture === 'box' && this.startTile && h) {
      r.preview = { kind: 'none', rect: rectOf(this.startTile, h) };
    }
  }

  private lastPointer: { x: number; y: number } | null = null;

  // ---------------------------------------------------------------- Eingabe
  private onDown(e: PointerEvent) {
    if (!this.r || !this.canvas) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, type: e.pointerType, button: e.button });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.gesture = 'pinch';
      this.path = [];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      const g = this.r.groundPoint(this.pinch.mx, this.pinch.my);
      this.grab = g ? { x: g.x, z: g.z } : null;
      this.updatePreview();
      return;
    }
    if (this.pointers.size > 2) return;
    const tile = this.r.pickTile(e.clientX, e.clientY);
    this.hover = tile;
    if (e.button === 2) { this.gesture = 'rotate'; return; }
    const g = this.r.groundPoint(e.clientX, e.clientY);
    this.grab = g ? { x: g.x, z: g.z } : null;
    if (e.button === 1) { this.gesture = 'pan'; return; }
    const t = this.tool;
    if (t.kind === 'select') {
      this.gesture = e.shiftKey || t.box ? 'box' : 'pending';
      this.startTile = tile;
    } else if (t.kind === 'belt' && tile) {
      this.gesture = 'beltDrag';
      this.path = [tile];
    } else if (t.kind === 'demolish') {
      this.gesture = 'demolishBox';
      this.startTile = tile;
    } else {
      this.gesture = 'place';
    }
    this.updatePreview();
  }

  private onMove(e: PointerEvent) {
    if (!this.r) return;
    this.lastPointer = { x: e.clientX, y: e.clientY };
    if (this.fpLocked && this.fpActive) {
      const sens = 0.0022 * this.settings.sensitivity, c = this.r.cam;
      c.yaw -= e.movementX * sens;
      c.look = Math.max(-1.45, Math.min(1.45, c.look - e.movementY * sens * (this.settings.invertY ? -1 : 1)));
    }
    const p = this.pointers.get(e.pointerId);
    const prev = p ? { x: p.x, y: p.y } : null;
    if (p) { p.x = e.clientX; p.y = e.clientY; }
    if (this.gesture === 'pinch' && this.pointers.size >= 2 && this.pinch) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      this.r.zoom(this.pinch.d / Math.max(10, d));
      this.r.rotate(-(ang - this.pinch.a), 0);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const gp = this.r.groundPoint(mx, my);
      if (gp && this.grab) this.r.pan(this.grab.x - gp.x, this.grab.z - gp.z);
      this.pinch = { d, a: ang, mx, my };
      return;
    }
    const moved = p ? Math.hypot(p.x - p.sx, p.y - p.sy) : 0;
    if (this.gesture === 'rotate' && prev && p) {
      this.lastCamDrag = performance.now();
      const sens = this.settings.sensitivity;
      const inv = this.settings.invertY ? -1 : 1;
      if (this.fpActive && p.type !== 'mouse') {
        // Ego-Ansicht am Handy: Wischen dreht den Blick (Joystick bleibt zum Laufen)
        const c = this.r.cam;
        c.yaw -= (p.x - prev.x) * 0.0055 * sens;
        c.look = Math.max(-1.45, Math.min(1.45, c.look - (p.y - prev.y) * 0.0045 * sens * (this.settings.invertY ? -1 : 1)));
        return;
      }
      this.r.rotate(-(p.x - prev.x) * 0.006 * sens, (p.y - prev.y) * 0.004 * sens * inv * (this.view === 'walk' ? 1.2 : 1));
      return;
    }
    // Im Laufen-Modus dreht Ziehen die Kamera (statt sie zu verschieben)
    if (this.view === 'walk' && this.gesture === 'pending' && moved > 6 && !this.mouseAimActive && !(this.fpActive && this.finePointer)) this.gesture = 'rotate';
    if ((this.gesture === 'pending' && moved > 6) || (this.gesture === 'place' && p && p.type !== 'mouse' && moved > 14)) this.gesture = 'pan';
    if (this.gesture === 'pan') {
      const gp = this.r.groundPoint(e.clientX, e.clientY);
      if (gp && this.grab) this.r.pan(this.grab.x - gp.x, this.grab.z - gp.z);
      return;
    }
    const tile = this.r.pickTile(e.clientX, e.clientY);
    const changed = !tile || !this.hover || tile.x !== this.hover.x || tile.y !== this.hover.y;
    if (tile && changed && this.link && this.myName && this.players.length > 1 && performance.now() - this.lastCursor > 150 && this.view !== 'walk') {
      this.lastCursor = performance.now();
      const lk = performance.now() - this.lookSent > 4000 ? (this.lookSent = performance.now(), this.settings.look) : undefined;
      this.link.send('cursor', { pid: this.pid, name: this.myName, x: tile.x + 0.5, z: tile.y + 0.5, lk });
    }
    this.hover = tile;
    if (this.gesture === 'beltDrag' && tile) this.extendPath(tile);
    if (changed || this.tooltip) this.updatePreview();
  }

  private onUp(e: PointerEvent, cancel = false) {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (!this.r) return;
    if (this.gesture === 'pinch') {
      if (this.pointers.size === 0) this.gesture = 'none';
      return;
    }
    if (cancel || !p) { this.gesture = 'none'; this.path = []; this.updatePreview(); return; }
    const tile = this.r.pickTile(e.clientX, e.clientY);
    const t = this.tool;
    switch (this.gesture) {
      case 'pending': this.clickSelect(e); break;
      case 'place': if (tile) this.placeAt(tile); break;
      case 'box':
        if (this.startTile && tile) {
          const rc = rectOf(this.startTile, tile);
          const ids = new Set<number>(e.shiftKey ? this.selection : []);
          for (let y = rc.y0; y <= rc.y1; y++) for (let x = rc.x0; x <= rc.x1; x++) { const en = this.sim.entAt(x, y); if (en) ids.add(en.id); }
          this.select([...ids]);
          if (ids.size) this.toast(`${ids.size} Teile ausgewählt.`);
        }
        break;
      case 'beltDrag':
        if (t.kind === 'belt' && this.path.length) {
          const cells = this.beltCells().filter((c) => c.ok);
          const cost = this.sim.beltPathCost(cells, t.tier);
          if (cost > this.sim.money) this.toast(this.sim.money >= BELT_TIERS[t.tier].price ? 'Nicht genug Geld für alle Felder – es wird gebaut, so weit das Geld reicht.' : 'Zu wenig Geld für Förderbänder.', 'bad');
          if (cells.length) this.run({ k: 'belts', cells: cells.map((c) => [c.x, c.y, c.dir] as [number, number, number]), tier: t.tier });
        }
        this.path = [];
        break;
      case 'demolishBox':
        if (this.startTile && tile) {
          const rc = rectOf(this.startTile, tile);
          const ids = new Set<number>();
          for (let y = rc.y0; y <= rc.y1; y++) for (let x = rc.x0; x <= rc.x1; x++) { const en = this.sim.entAt(x, y); if (en) ids.add(en.id); }
          let refund = 0;
          for (const id of ids) refund += this.sim.get(id)!.invested;
          if (ids.size) {
            this.run({ k: 'demolish', ids: [...ids] });
            this.toast(`${ids.size} Teile abgerissen – ${formatMoney(refund)} erstattet.`, 'good');
          }
        }
        break;
      default: break;
    }
    this.gesture = this.pointers.size ? this.gesture : 'none';
    this.startTile = null;
    this.updatePreview();
    this.emit();
  }

  private clickSelect(e: PointerEvent) {
    const r = this.r!;
    const ent = r.pickEntity(e.clientX, e.clientY);
    if (ent) {
      if (ent.kind === 'building' && ent.type === 'base') {
        // Easter Egg: zehnmal schnell auf die Base klicken
        const now = performance.now();
        this.baseClicks = this.baseClicks.filter((t) => now - t < 4000);
        this.baseClicks.push(now);
        if (this.baseClicks.length >= 10) { this.baseClicks = []; this.toast('👑 Du bist der Bananen-Boss! Alle Arbeiter jubeln.', 'good'); this.r?.startRain(6); sfx.fanfare(); }
      }
      if (e.shiftKey) this.select(this.selection.includes(ent.id) ? this.selection.filter((i) => i !== ent.id) : [...this.selection, ent.id]);
      else this.select([ent.id]);
      return;
    }
    const tile = r.pickPile(e.clientX, e.clientY);
    if (tile >= 0) {
      this.grabFromPile(tile);
      return;
    }
    this.select([]);
  }

  private placeAt(tile: { x: number; y: number }) {
    const t = this.tool;
    if (t.kind === 'build') {
      const o = this.beltSnap(t.type, t.dir, tile);
      const def = BUILDINGS[t.type];
      if (def.category === 'collector' && this.sim.handLocked) { this.toast(`Erst die Hände aufrüsten: ${this.sim.handUpgrades()}/${HAND_GATE} Upgrades in der Werkstatt (Schälbereich).`, 'bad'); return; }
      if (!this.sim.isUnlocked(t.type)) { this.toast(`${def.name} ist gesperrt – im Skilltree freischalten.`, 'bad'); this.skillsOpen = true; this.emit(); return; }
      if (this.sim.money < def.price) { this.toast(`Zu wenig Geld für ${def.name}.`, 'bad'); return; }
      if (!this.sim.canPlace(t.type, o.x, o.y, o.dir, 0, true, !NODE_TYPES.has(t.type))) { this.toast(def.category === 'sell' && (this.sim.pileNear(t.type, o.x, o.y, o.dir, 2) || this.sim.inPileRing(t.type, o.x, o.y, o.dir)) ? 'Verkaufsstände dürfen nicht im gelben Kreis um den Berg stehen.' : this.sim.footprint(t.type, o.x, o.y, o.dir).some(([fx, fy]) => this.sim.onRoad(fx, fy)) ? 'Hier ist eine LKW-Straße – darauf kann nichts gebaut werden.' : def.category === 'sell' && !def.fixed && !this.sim.roadFits(t.type, o.x, o.y, o.dir) ? 'Kein Platz für die LKW-Zufahrt: Die Straße vom Stand nach Süden zum Tor muss frei sein.' : 'Hier ist kein Platz (Bananen oder Gebäude im Weg).', 'bad'); return; }
      this.run({ k: 'place', type: t.type, x: o.x, y: o.y, dir: o.dir });
      if (o.snap) this.toast(isEn() ? `${tr(def.name)} built into the belt – belt rerouted.` : `${def.name} ins Förderband eingebaut – Band angepasst.`, 'good');
      { const [pw, ph] = rotatedSize(def, o.dir); this.r?.pulse(o.x + pw / 2, o.y + ph / 2, '#6dff9a', Math.max(pw, ph) * 0.8 + 0.8); this.r?.celebrate(o.x + pw / 2, o.y + ph / 2, def.kw ? '⚡ +' + def.kw + ' kW' : '✔ ' + tr(def.name), def.kw ? 'power' : 'info', def.kw ? '#7fd4ff' : '#6dff9a'); }
    } else if (t.kind === 'move') {
      const e = this.sim.get(t.id);
      if (!e) return;
      const o = e.kind === 'building' ? this.placementOrigin(e.type, t.dir, tile) : tile;
      const free = e.kind === 'building' ? this.sim.canPlace(e.type, o.x, o.y, t.dir, e.id) : this.sim.cellFree(o.x, o.y, e.id) && (!this.sim.onRoad(o.x, o.y) || this.sim.onRoad(e.x, e.y));
      if (!free) { this.toast('Hier ist kein Platz.', 'bad'); return; }
      this.run({ k: 'move', id: t.id, x: o.x, y: o.y, dir: t.dir });
      this.setTool({ kind: 'select' });
      this.select([t.id]);
    } else if (t.kind === 'moveMany') {
      const ox = tile.x - Math.floor(t.bp.w / 2), oy = tile.y - Math.floor(t.bp.h / 2);
      const dx = ox - t.x0, dy = oy - t.y0;
      if (!this.sim.canMoveMany(t.ids, dx, dy, t.rot)) { this.toast(isEn() ? 'No room here.' : 'Hier ist kein Platz.', 'bad'); return; }
      this.run({ k: 'moveMany', ids: t.ids, dx, dy, rot: t.rot });
      this.setTool({ kind: 'select' });
      this.select(t.ids);
    } else if (t.kind === 'paste') {
      if (!this.sim.blueprintValid(t.bp, tile.x, tile.y) || this.sim.money < this.sim.blueprintCost(t.bp)) { this.toast('Einfügen nicht möglich (Platz oder Geld).', 'bad'); return; }
      this.run({ k: 'paste', bp: t.bp, x: tile.x, y: tile.y });
    }
  }

  private extendPath(tile: { x: number; y: number }) {
    const p = this.path;
    let last = p[p.length - 1];
    if (last.x === tile.x && last.y === tile.y) return;
    if (p.length >= 2 && p[p.length - 2].x === tile.x && p[p.length - 2].y === tile.y) { p.pop(); return; }
    let guard = 0;
    while ((last.x !== tile.x || last.y !== tile.y) && guard++ < 300) {
      const dx = tile.x - last.x, dy = tile.y - last.y;
      const next = Math.abs(dx) >= Math.abs(dy) ? { x: last.x + Math.sign(dx), y: last.y } : { x: last.x, y: last.y + Math.sign(dy) };
      const at = p.findIndex((c) => c.x === next.x && c.y === next.y);
      if (at >= 0) p.length = at + 1; else p.push(next);
      last = p[p.length - 1];
    }
  }

  // Konami-Code: ↑ ↑ ↓ ↓ ← → ← → B A
  // PC: Mauszeiger steuert Blick und Bewegung; Tab öffnet das Bau-Menü
  private aimAng = 0;
  quickMenu = false;
  private aimHintShown = false;
  private get finePointer(): boolean { return typeof matchMedia !== 'undefined' && !matchMedia('(pointer: coarse)').matches; }
  /** Ego-Perspektive am PC: Maus wird eingefangen und steuert die Blickrichtung wie in jedem normalen Spiel */
  get fpActive(): boolean { return this.settings.fp && this.view === 'walk'; }
  /** Am PC mit Maus-Einfangen, auf Handy/Tablet mit Wischen zum Umschauen */
  get fpTouch(): boolean { return this.fpActive && !this.finePointer; }
  fpLocked = false;
  /** Laufen-Modus am PC (Ego oder Maus-Richtung): Bau-Leiste ist per Tab erreichbar */
  get pcWalk(): boolean { return (this.fpActive && this.finePointer) || this.mouseAimActive; }
  get mouseAimActive(): boolean {
    return this.settings.mouseAim && !this.settings.fp && this.view === 'walk' && this.finePointer;
  }
  toggleQuickMenu() {
    if (!this.pcWalk) return;
    this.quickMenu = !this.quickMenu;
    if (this.quickMenu && document.pointerLockElement) document.exitPointerLock();
    this.emit();
  }
  // Bei eingefangener Maus zielen alle Klicks auf die Bildmitte (Fadenkreuz)
  private fpFix(e: PointerEvent): PointerEvent {
    if (!this.fpLocked || !this.canvas) return e;
    const rc = this.canvas.getBoundingClientRect();
    const cx = rc.left + rc.width / 2, cy = rc.top + rc.height / 2;
    return new Proxy(e, { get: (t, k) => (k === 'clientX' ? cx : k === 'clientY' ? cy : (() => { const v = (t as never)[k as never] as unknown; return typeof v === 'function' ? (v as () => unknown).bind(t) : v; })()) });
  }
  private konami = 0;
  private static KONAMI = ['arrowup', 'arrowup', 'arrowdown', 'arrowdown', 'arrowleft', 'arrowright', 'arrowleft', 'arrowright', 'b', 'a'];
  private baseClicks: number[] = [];
  private goldApplied = false;
  goldFound = ls.get('bm-gold') === '1';
  disco(sec = 20) {
    this.r?.startDisco(sec); this.r?.startRain(Math.min(sec, 12));
    sfx.fanfare();
  }
  /** Versteckte Überraschungen */
  private applyGold() {
    if (this.goldApplied || !this.r) return;
    this.goldApplied = true;
    this.r.setGoldFound(this.goldFound);
    if (this.goldFound) this.r.player.setGoldHelmet();
  }
  private onKey(e: KeyboardEvent, down: boolean) {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (down && !e.repeat) {
      if (k === Engine.KONAMI[this.konami]) { if (++this.konami === Engine.KONAMI.length) { this.konami = 0; this.toast('🪩 Konami-Code! Disco-Schicht mit Bananenregen.', 'good'); this.disco(); } }
      else this.konami = k === Engine.KONAMI[0] ? 1 : 0;
    }
    if (k === 'f2') { e.preventDefault(); if (down && !e.repeat) this.togglePhoto(); return; }
    if (this.view === 'walk' && k === 'e') {
      if (down && !e.repeat) {
        if (this.stationNear && this.myManual().slots.length) this.manualSellAll();
        else this.grabNear();
      }
      return;
    }
    if (this.view === 'walk' && k === ' ') { e.preventDefault(); if (down) this.jump(); return; }
    if (['w', 'a', 's', 'd', 'q', 'e', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      if (down) this.keys.add(k); else this.keys.delete(k);
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      return;
    }
    if (!down) return;
    if (k === 'z' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); this.undo(); return; }
    if ((k === 'h' || k === 'f1' || k === '?') && !(e.ctrlKey || e.metaKey)) { e.preventDefault(); this.showHelp = !this.showHelp; this.emit(); return; }
    if (k === 'f3') { e.preventDefault(); this.settings.fp = !this.settings.fp; this.setSettings({ fp: this.settings.fp }); if (!this.settings.fp && document.pointerLockElement) document.exitPointerLock(); this.toast(this.settings.fp ? '👁 Ego-Perspektive' : '🧍 Dritte Person'); return; }
    if (k === 'tab' && this.pcWalk) { e.preventDefault(); this.toggleQuickMenu(); return; }
    if (k === 'p' && !(e.ctrlKey || e.metaKey) && !this.paused) { this.togglePause(); return; }
    if (k === 'v' && !(e.ctrlKey || e.metaKey)) { this.toggleView(); return; }
    if (k === 'r') this.rotateTool();
    else if (k === 'escape') { this.setTool({ kind: 'select' }); this.select([]); if (this.quickMenu) { this.quickMenu = false; this.emit(); } }
    else if (k === 'delete' || k === 'backspace') this.demolishSelection();
    else if (k === 'u') this.upgradeSelection();
    else if (k === 'c' && (e.ctrlKey || e.metaKey)) this.copySelection();
    else if (k === 'c') this.peelNext();
    else if (k === 'v' && (e.ctrlKey || e.metaKey) && this.clipboard) this.setTool({ kind: 'paste', bp: this.clipboard });
    else if (k === 'b') this.setTool({ kind: 'belt', tier: 0, dir: 0 });
    else if (k === 'x') this.setTool({ kind: 'demolish' });
    else if (k === 'm' && this.selection.length) this.startMove();
    else if (k === ' ') { e.preventDefault(); this.grabFromPile(); }
    else if (k === 'enter') { this.emit(); }
  }

  // ---------------------------------------------------------------- Hilfen für die Oberfläche
  selected(): Ent | undefined { return this.selection.length === 1 ? this.sim.get(this.selection[0]) : undefined; }
  stageName(s: number) { return STAGES[s].name; }
  beltName(t: number) { return BELT_TIERS[t].name; }
  screenOf(x: number, y: number, z: number) { return this.r?.toScreen(x, y, z); }
}

function dirBetween(a: { x: number; y: number }, b: { x: number; y: number }) {
  for (let d = 0; d < 4; d++) if (a.x + DX[d] === b.x && a.y + DY[d] === b.y) return d;
  return 0;
}

function rectOf(a: { x: number; y: number }, b: { x: number; y: number }) {
  return { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
}
