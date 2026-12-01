/*
 * Test-Ersatz für @supabase/supabase-js: leitet alles an die Testumgebung (Node) weiter,
 * die Datenbank-Funktionen und Echtzeit-Kanäle nachbildet. Nur für Mehrspieler-Tests.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
const W: any = window;
export type SupabaseClient = any;
export type RealtimeChannel = any;

class Chan {
  handlers: { type: string; event?: string; cb: (p: any) => void }[] = [];
  state: Record<string, any[]> = {};
  key: string;
  constructor(public name: string, cfg: any) { this.key = cfg?.config?.presence?.key ?? Math.random().toString(36).slice(2); }
  on(type: string, filter: any, cb: (p: any) => void) { this.handlers.push({ type, event: filter?.event, cb }); return this; }
  subscribe(cb?: (s: string) => void) {
    (W.__chans ||= {})[this.name] = this;
    W.__mockSend({ op: 'join', name: this.name, key: this.key });
    setTimeout(() => cb && cb('SUBSCRIBED'), 5);
    return this;
  }
  track(meta: any) { return W.__mockSend({ op: 'track', name: this.name, key: this.key, meta }).then(() => 'ok'); }
  presenceState() { return this.state; }
  send(msg: any) { return W.__mockSend({ op: 'bc', name: this.name, event: msg.event, payload: msg.payload }).then(() => 'ok'); }
  leave() { W.__mockSend({ op: 'leave', name: this.name, key: this.key }); delete (W.__chans || {})[this.name]; }
}

W.__mockRecv = (m: any) => {
  const ch: Chan | undefined = (W.__chans || {})[m.name];
  if (!ch) return;
  if (m.op === 'bc') for (const h of ch.handlers) if (h.type === 'broadcast' && h.event === m.event) h.cb({ payload: m.payload });
  if (m.op === 'presence') { ch.state = m.state; for (const h of ch.handlers) if (h.type === 'presence') h.cb({}); }
};

class Client {
  async rpc(fn: string, args: any) {
    const r = await W.__mockRpc(fn, args);
    return r && r.__error ? { data: null, error: { message: r.__error } } : { data: r, error: null };
  }
  channel(name: string, cfg: any) { return new Chan(name, cfg); }
  removeChannel(ch: Chan) { ch.leave(); return Promise.resolve('ok'); }
}
export function createClient(_url: string, _key: string, _opts?: any) { return new Client(); }
