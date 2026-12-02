/*
 * Konto im claude.ai-Link: Wer die Seite in Claude öffnet, ist mit seinem Claude-Konto angemeldet.
 * Die Fabrik wird in Claudes Datenbank der Seite gespeichert (privat, nur für dich),
 * Spielername, Rangliste und Freundesliste liegen ebenfalls dort.
 * Ein eigener Server ist von einem claude.ai-Link aus nicht erreichbar – deshalb dieser Weg.
 *
 * Alles aus der Datenbank ist nicht vertrauenswürdig: Namen nur als Text, Spielstände werden geprüft.
 */
import type { SaveData } from '../sim/sim';
import { clean } from './room';

/* eslint-disable @typescript-eslint/no-explicit-any */
function use(name: string): Promise<any | null> {
  const c = (window as any).claude;
  if (!c || typeof c.use !== 'function') return Promise.resolve(null);
  return Promise.resolve(c.use(name)).catch(() => null);
}

export interface CloudPlayer { id: string; name: string; sold: number; revenue: number; seen: number }

const PART = 90_000; // Zeichen pro Teil-Dokument (Grenze 256 KiB, Anführungszeichen werden doppelt gezählt)

export class Cloud {
  db: any = null;
  user: any = null;
  id: string | null = null;
  /** Datenbank erreichbar (mit Claude-Konto angemeldet) */
  available = false;
  /** darf speichern (Besitzer, Bearbeiter oder Mitwirkender der Seite) */
  writable = false;
  friends: string[] = [];
  players: CloudPlayer[] = [];
  private busy = false;

  async init(): Promise<boolean> {
    const [db, user] = await Promise.all([use('db'), use('user')]);
    this.db = db; this.user = user;
    if (!db || !user) return false;
    try { this.id = await user.id(); } catch { this.id = null; }
    if (!this.id) return false;
    this.available = true;
    let can: boolean | null = null;
    try { can = await user.can('data.write'); } catch { can = null; }
    this.writable = can !== false;
    await this.loadFriends();
    return true;
  }

  private me(path: string) { return this.db.doc(`data/users/${this.id}/${path}`); }

  // ---------------------------------------------------------------- Spielstand
  async saveWorld(data: SaveData, name: string): Promise<boolean> {
    if (!this.available || !this.writable || this.busy) return false;
    this.busy = true;
    try {
      const json = JSON.stringify(data);
      const n = Math.ceil(json.length / PART);
      for (let i = 0; i < n; i++) await this.me('w' + i).set({ s: json.slice(i * PART, (i + 1) * PART) });
      await this.me('meta').set({ parts: n, time: data.stats.time, saved: Date.now() });
      await this.db.doc('players/' + this.id).set({ name: clean(name), sold: data.stats.sold | 0, revenue: Math.floor(data.stats.revenue || 0), seen: Date.now() });
      return true;
    } catch (e) {
      // Nur Leserechte: ab jetzt nicht mehr versuchen
      if ((e as any)?.code === 'invalid_argument' || (e as any)?.code === 'permission_denied') this.writable = false;
      console.warn('Online-Speichern fehlgeschlagen', e);
      return false;
    } finally { this.busy = false; }
  }

  async loadWorld(): Promise<{ data: SaveData; time: number } | null> {
    if (!this.available) return null;
    try {
      const meta = await this.me('meta').get();
      if (!meta.exists) return null;
      const m = meta.data() as { parts?: number; time?: number };
      const n = Math.min(200, Math.max(0, Number(m.parts) | 0));
      if (!n) return null;
      let json = '';
      for (let i = 0; i < n; i++) {
        const p = await this.me('w' + i).get();
        if (!p.exists) return null;
        json += String((p.data() as { s?: string }).s ?? '');
      }
      return { data: JSON.parse(json) as SaveData, time: Number(m.time) || 0 };
    } catch (e) {
      console.warn('Online-Spielstand nicht lesbar', e);
      return null;
    }
  }

  // ---------------------------------------------------------------- Spieler & Freunde
  async loadPlayers(): Promise<CloudPlayer[]> {
    if (!this.available) return [];
    try {
      const snap = await this.db.collection('players').get();
      this.players = snap.docs.filter((d: any) => d.exists).map((d: any) => {
        const x = d.data() || {};
        return { id: d.id, name: clean(x.name) || 'Spieler', sold: Number(x.sold) || 0, revenue: Number(x.revenue) || 0, seen: Number(x.seen) || 0 };
      });
    } catch { /* später erneut */ }
    return this.players;
  }

  async loadFriends() {
    try {
      const d = await this.me('friends').get();
      const ids = d.exists ? (d.data() as { ids?: unknown }).ids : [];
      this.friends = Array.isArray(ids) ? ids.filter((x) => typeof x === 'string').slice(0, 200) : [];
    } catch { this.friends = []; }
  }

  private async writeFriends() {
    if (!this.writable) return;
    try { await this.me('friends').set({ ids: this.friends }); } catch (e) { console.warn(e); }
  }
  async addFriend(id: string) { if (id === this.id || this.friends.includes(id)) return; this.friends = [...this.friends, id]; await this.writeFriends(); }
  async removeFriend(id: string) { this.friends = this.friends.filter((x) => x !== id); await this.writeFriends(); }
}
