/*
 * Online-Anbindung über Supabase:
 *  - Login/Registrierung (eigene Konten mit Name + Passwort, ohne E-Mail)
 *  - Freunde, Bestenliste, Fabriken speichern/laden (Datenbank-Funktionen)
 *  - Echtzeit-Kanäle: „Lobby“ (wer ist online?) und ein Kanal pro Fabrik
 */
import { ls } from '../storage/local';
import { createClient, SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import type { SaveData } from '../sim/sim';

// Öffentliche Projekt-Adresse und öffentlicher Schlüssel (dürfen im Browser stehen;
// die Daten sind über die Datenbank-Funktionen geschützt)
const SUPABASE_URL = 'https://evzyaroqduvkcxnpuaup.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV2enlhcm9xZHV2a2N4bnB1YXVwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU0OTcxMTMsImV4cCI6MjExMTA3MzExM30.Yn4fDc-C2kCWDT6ZfrPjVWmmX5hiCK7Tc-9-3qyC9IE';
const TOKEN_KEY = 'banana-mountain-token';

export interface Me { token: string; id: string; name: string }
export interface Friend { id: string; name: string; status: 'friend' | 'incoming' | 'outgoing' }
export interface OnlineUser { id: string; name: string; world: string | null; ready?: boolean; host?: boolean }
export interface Invites { guests: { id: string; name: string }[]; worlds: { id: string; name: string }[] }
export interface SharedWorld { id: string; name: string; creator: string; sold: number; members: { id: string; name: string }[] }
export interface LeaderRow { name: string; sold: number; revenue: number }

function errText(e: unknown): string {
  const m = (e as { message?: string })?.message || String(e);
  if (/Failed to fetch|Load failed|NetworkError|network|TypeError/i.test(m)) return 'Keine Verbindung zum Server. Blockiert diese Seite das Internet (z. B. eine Vorschau in einer App)? Dann nutze die App, die Windows-Version oder die Datei auf einer eigenen Webseite – oder spiele offline.';
  return m.replace(/^.*?ERROR:\s*/, '');
}

export class Online {
  sb: SupabaseClient;
  me: Me | null = null;
  friends: Friend[] = [];
  invites: Invites = { guests: [], worlds: [] }; // Gemeinsame Welten: wen ich eingeladen habe, und wo ich eingeladen bin
  shared: SharedWorld[] = []; // gemeinsame Welten, in denen ich Mitglied bin
  users = new Map<string, OnlineUser>(); // wer gerade online ist
  onChange: () => void = () => {};
  /** Jemand möchte in meine Fabrik (nur wenn ich gerade Gastgeber bin) */
  onJoinRequest: (r: { from: string; name: string; nonce: string; world?: string }) => void = () => {};
  private pendingJoin = new Map<string, (ok: boolean) => void>();
  private lobby: RealtimeChannel | null = null;
  private myWorld: string | null = null;
  private myHost = false;

  constructor() {
    this.sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 40 } },
    });
  }

  private async rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await this.sb.rpc(fn, args);
    if (error) throw new Error(errText(error));
    return data as T;
  }

  // ---------------------------------------------------------------- Konto
  async resume(): Promise<Me | null> {
    const token = ls.get(TOKEN_KEY);
    if (!token) return null;
    try {
      const me = await this.rpc<Me | null>('bm_session', { p_token: token });
      if (me) this.me = me;
      else ls.del(TOKEN_KEY);
      return me;
    } catch {
      return null;
    }
  }

  async login(name: string, pass: string, register: boolean): Promise<Me> {
    const res = await this.rpc<Me & { error?: string }>(register ? 'bm_register' : 'bm_login', { p_name: name, p_pass: pass });
    if (res.error) throw new Error(res.error);
    this.me = res;
    ls.set(TOKEN_KEY, res.token);
    return res;
  }

  async logout() {
    if (this.me) await this.rpc('bm_logout', { p_token: this.me.token }).catch(() => {});
    ls.del(TOKEN_KEY);
    await this.leaveLobby();
    this.me = null;
    this.friends = [];
    this.shared = [];
  }

  // ---------------------------------------------------------------- Freunde
  async refreshFriends() {
    if (!this.me) return;
    try {
      this.friends = await this.rpc<Friend[]>('bm_friends_list', { p_token: this.me.token });
      this.onChange();
    } catch { /* später erneut */ }
  }
  async addFriend(name: string): Promise<string> {
    const msg = await this.rpc<string>('bm_friend_add', { p_token: this.me!.token, p_name: name });
    await this.refreshFriends();
    this.ping();
    return msg;
  }
  async answer(id: string, accept: boolean) {
    await this.rpc('bm_friend_answer', { p_token: this.me!.token, p_id: id, p_accept: accept });
    await this.refreshFriends();
    this.ping();
  }
  async removeFriend(id: string) {
    await this.rpc('bm_friend_remove', { p_token: this.me!.token, p_id: id });
    await this.refreshFriends();
    this.ping();
  }
  async refreshInvites() {
    if (!this.me) return;
    try { this.invites = await this.rpc<Invites>('bm_invites_list', { p_token: this.me.token }); this.onChange(); } catch { /* später erneut */ }
  }
  async invite(id: string) { await this.rpc('bm_invite', { p_token: this.me!.token, p_guest: id }); await this.refreshInvites(); }
  async uninvite(id: string) { await this.rpc('bm_uninvite', { p_token: this.me!.token, p_guest: id }); await this.refreshInvites(); }
  worldMembers(owner: string) { return this.rpc<string[]>('bm_world_members', { p_token: this.me!.token, p_owner: owner }); }
  /** Spielt gerade jemand (online) als Gastgeber in dieser Welt? */
  findHost(owner: string): OnlineUser | null {
    for (const u of this.users.values()) if (u.world === owner && u.host && u.id !== this.me?.id) return u;
    return null;
  }
  // ---------------------------------------------------------------- Gemeinsame Welten (getrennt von der eigenen Fabrik)
  async refreshShared() {
    if (!this.me) return;
    try { this.shared = await this.rpc<SharedWorld[]>('bm_shared_list', { p_token: this.me.token }); this.onChange(); } catch { /* später erneut */ }
  }
  async createShared(name: string): Promise<string> {
    const id = await this.rpc<string>('bm_shared_create', { p_token: this.me!.token, p_name: name });
    await this.refreshShared();
    return id;
  }
  async inviteShared(world: string, guest: string) {
    await this.rpc('bm_shared_invite', { p_token: this.me!.token, p_world: world, p_guest: guest });
    await this.refreshShared();
    this.lobby?.send({ type: 'broadcast', event: 'shared', payload: { to: guest } });
  }
  async leaveShared(world: string, member?: string) {
    await this.rpc('bm_shared_leave', { p_token: this.me!.token, p_world: world, p_member: member ?? this.me!.id });
    await this.refreshShared();
    if (member) this.lobby?.send({ type: 'broadcast', event: 'shared', payload: { to: member } });
  }
  sharedMembers(world: string) { return this.rpc<string[]>('bm_shared_members_of', { p_token: this.me!.token, p_world: world }); }
  loadShared(world: string) { return this.rpc<SaveData | null>('bm_shared_load', { p_token: this.me!.token, p_world: world }); }
  saveShared(world: string, data: SaveData) {
    return this.rpc('bm_shared_save', { p_token: this.me!.token, p_world: world, p_data: data, p_sold: data.stats.sold, p_revenue: data.stats.revenue });
  }
  /** Wer ist gerade in dieser Welt (laut Lobby)? */
  playersIn(world: string) { return [...this.users.values()].filter((u) => u.world === world); }

  leaderboard() { return this.rpc<LeaderRow[]>('bm_leaderboard'); }

  // ---------------------------------------------------------------- Fabriken
  loadWorld(owner: string) { return this.rpc<SaveData | null>('bm_world_load', { p_token: this.me!.token, p_owner: owner }); }
  saveWorld(data: SaveData, owner?: string) {
    if (owner && owner !== this.me!.id) return this.rpc('bm_world_save_for', { p_token: this.me!.token, p_owner: owner, p_data: data, p_sold: data.stats.sold, p_revenue: data.stats.revenue });
    return this.rpc('bm_world_save', { p_token: this.me!.token, p_data: data, p_sold: data.stats.sold, p_revenue: data.stats.revenue });
  }

  // ---------------------------------------------------------------- Lobby (wer ist online?)
  async joinLobby(world: string | null, host = false) {
    this.myWorld = world;
    this.myHost = host;
    if (this.lobby) { await this.track(); return; }
    const me = this.me!;
    const ch = this.sb.channel('bm-lobby', { config: { presence: { key: me.id } } });
    ch.on('presence', { event: 'sync' }, () => {
      this.users.clear();
      const state = ch.presenceState<OnlineUser>();
      for (const [id, metas] of Object.entries(state)) {
        const m = metas[metas.length - 1];
        if (m) this.users.set(id, { id, name: m.name, world: m.world, host: !!m.host });
      }
      this.onChange();
    });
    // Freundesliste aktualisieren, wenn jemand Anfragen schickt
    ch.on('broadcast', { event: 'friends' }, ({ payload }) => {
      if (payload?.to === me.id || payload?.all) this.refreshFriends();
    });
    ch.on('broadcast', { event: 'shared' }, ({ payload }) => {
      if (payload?.to === me.id) this.refreshShared();
    });
    // Beitritt nur auf Anfrage: der Gastgeber bekommt die Anfrage, der Gast die Antwort
    ch.on('broadcast', { event: 'joinreq' }, ({ payload }) => {
      if (payload?.to === me.id && typeof payload.from === 'string' && typeof payload.nonce === 'string') this.onJoinRequest({ from: payload.from, name: String(payload.name ?? '').slice(0, 24), nonce: payload.nonce, world: typeof payload.world === 'string' ? payload.world : undefined });
    });
    ch.on('broadcast', { event: 'joinans' }, ({ payload }) => {
      if (payload?.to !== me.id) return;
      const done = this.pendingJoin.get(String(payload.nonce));
      if (done) { this.pendingJoin.delete(String(payload.nonce)); done(!!payload.ok); }
    });
    this.lobby = ch;
    ch.subscribe((status) => { if (status === 'SUBSCRIBED') this.track(); });
    await this.refreshFriends();
    await this.refreshInvites();
    await this.refreshShared();
  }

  /** Beitritt bei einem Gastgeber anfragen: true = erlaubt, false = abgelehnt oder keine Antwort */
  requestJoin(owner: string, world?: string, timeoutMs = 45000): Promise<boolean> {
    const me = this.me!;
    const nonce = Math.random().toString(36).slice(2, 12);
    return new Promise((resolve) => {
      const t = setTimeout(() => { this.pendingJoin.delete(nonce); resolve(false); }, timeoutMs);
      this.pendingJoin.set(nonce, (ok) => { clearTimeout(t); resolve(ok); });
      this.lobby?.send({ type: 'broadcast', event: 'joinreq', payload: { to: owner, from: me.id, name: me.name, nonce, world } });
    });
  }
  answerJoin(to: string, nonce: string, ok: boolean) {
    this.lobby?.send({ type: 'broadcast', event: 'joinans', payload: { to, nonce, ok } });
  }

  async setWorld(world: string | null, host = false) {
    this.myWorld = world;
    this.myHost = host;
    await this.track();
  }

  private async track() {
    if (this.lobby && this.me) await this.lobby.track({ id: this.me.id, name: this.me.name, world: this.myWorld, host: this.myHost }).catch(() => {});
  }

  // Andere bitten, ihre Freundesliste neu zu laden
  private ping() { this.lobby?.send({ type: 'broadcast', event: 'friends', payload: { all: true } }); }

  private async leaveLobby() {
    if (this.lobby) { await this.sb.removeChannel(this.lobby); this.lobby = null; }
    this.users.clear();
  }

  isOnline(id: string) { return this.users.has(id); }
  worldOf(id: string) { return this.users.get(id)?.world ?? null; }

  // ---------------------------------------------------------------- Kanal einer Fabrik
  openWorld(owner: string, handlers: Record<string, (payload: any) => void>, onPlayers: (p: OnlineUser[]) => void, onReady: () => void): WorldLink {
    const me = this.me!;
    const ch = this.sb.channel('bm-world-' + owner, { config: { broadcast: { self: false, ack: false }, presence: { key: me.id } } });
    for (const [ev, fn] of Object.entries(handlers)) ch.on('broadcast', { event: ev }, ({ payload }) => fn(payload));
    ch.on('presence', { event: 'sync' }, () => {
      const list: OnlineUser[] = [];
      for (const [id, metas] of Object.entries(ch.presenceState<OnlineUser>())) {
        const m = metas[metas.length - 1];
        if (m) list.push({ id, name: m.name, world: owner });
      }
      onPlayers(list);
    });
    ch.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await ch.track({ id: me.id, name: me.name, world: owner });
        onReady();
      }
    });
    return new WorldLink(this.sb, ch, owner);
  }
}

export class WorldLink {
  constructor(private sb: SupabaseClient, private ch: RealtimeChannel, public owner: string) {}
  send(event: string, payload: unknown) {
    this.ch.send({ type: 'broadcast', event, payload }).catch(() => {});
  }
  async close() { await this.sb.removeChannel(this.ch); }
}
