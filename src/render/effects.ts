/*
 * Kleine Effekte: fliegende Bananen (Greifen), Geld-Anzeigen (+$), Dampf.
 * Alles in Pools, damit nichts ständig neu erzeugt wird.
 */
import * as THREE from 'three';
import { bananaGeometry, softDotTexture } from './assets';
import { isEn } from '../i18n';
import { VISUAL as V } from './visualConfig';

interface Flyer { from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; spin: number; arc: number }
interface Popup { sprite: THREE.Sprite; t: number; base: THREE.Vector3; active: boolean; mul: number }
interface Puff { sprite: THREE.Sprite; t: number; life: number; vel: THREE.Vector3; active: boolean; size?: number }

export function formatMoney(v: number): string {
  if (isEn()) {
    if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'bn';
    if (v >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
    if (v >= 1000) return '$' + Math.floor(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (v >= 100) return '$' + Math.floor(v);
    return '$' + v.toFixed(2);
  }
  if (v >= 1e9) return '$' + (v / 1e9).toFixed(2).replace('.', ',') + ' Mrd.';
  if (v >= 1e6) return '$' + (v / 1e6).toFixed(2).replace('.', ',') + ' Mio.';
  if (v >= 1000) return '$' + Math.floor(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (v >= 100) return '$' + Math.floor(v);
  return '$' + v.toFixed(2).replace('.', ',');
}

export class Effects {
  group = new THREE.Group();
  private flyers: Flyer[] = [];
  private flyMesh: THREE.InstancedMesh;
  private popups: Popup[] = [];
  private puffs: Puff[] = [];
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);
  private texCache = new Map<string, THREE.CanvasTexture>();
  private steamMat: THREE.SpriteMaterial;

  constructor() {
    this.flyMesh = new THREE.InstancedMesh(
      bananaGeometry({ len: 0.45, radius: 0.06, bend: 0.12, seg: 9 }),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }),
      160,
    );
    this.flyMesh.count = 0;
    this.flyMesh.frustumCulled = false;
    this.flyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.flyMesh);
    for (let i = 0; i < 64; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false }));
      sprite.visible = false;
      sprite.renderOrder = 20;
      this.group.add(sprite);
      this.popups.push({ sprite, t: 0, base: new THREE.Vector3(), active: false, mul: 1 });
    }
    this.steamMat = new THREE.SpriteMaterial({ map: softDotTexture(), color: '#ffffff', transparent: true, depthWrite: false, opacity: 0.5 });
    for (let i = 0; i < 380; i++) {
      const sprite = new THREE.Sprite(this.steamMat.clone());
      sprite.visible = false;
      this.group.add(sprite);
      this.puffs.push({ sprite, t: 0, life: 1, vel: new THREE.Vector3(), active: false });
    }
  }

  // Kullernde Bananen: rutschen den Hang hinab, hüpfen kurz und bleiben liegen
  private rollers: { p: THREE.Vector3; v: THREE.Vector3; t: number; spin: number; yaw: number; ground: (x: number, z: number) => number }[] = [];
  private rollMesh: THREE.InstancedMesh | null = null;
  roll(from: THREE.Vector3, vel: THREE.Vector3, ground: (x: number, z: number) => number) {
    if (this.rollers.length >= 30) this.rollers.shift();
    this.rollers.push({ p: from.clone(), v: vel.clone().setY(1.2), t: 0, spin: 0, yaw: Math.atan2(-vel.z, vel.x) + Math.PI / 2, ground });
  }
  private updateRollers(dt: number) {
    if (!this.rollMesh) {
      this.rollMesh = new THREE.InstancedMesh(this.flyMesh.geometry, this.flyMesh.material, 30);
      this.rollMesh.frustumCulled = false;
      this.rollMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.rollMesh.castShadow = true;
      this.group.add(this.rollMesh);
    }
    let n = 0;
    for (let i = this.rollers.length - 1; i >= 0; i--) {
      const r = this.rollers[i];
      r.t += dt;
      if (r.t > 3.2) { this.rollers.splice(i, 1); continue; }
      r.v.y -= 14 * dt;
      r.p.addScaledVector(r.v, dt);
      const g = r.ground(r.p.x, r.p.z) + 0.1;
      if (r.p.y < g) {
        r.p.y = g;
        if (r.v.y < -1.5) r.v.y *= -0.3; else r.v.y = 0;
        // am Hang weiter rutschen, auf dem Boden ausrollen
        const slope = r.ground(r.p.x + r.v.x * 0.05, r.p.z + r.v.z * 0.05) - (g - 0.1);
        const f = slope < -0.01 ? 0.995 : Math.exp(-3.5 * dt);
        r.v.x *= f; r.v.z *= f;
        if (slope < -0.01) { const k = 1 + dt * 2; r.v.x *= k; r.v.z *= k; }
      }
      const speed = Math.hypot(r.v.x, r.v.z);
      r.spin += speed * dt * 4;
      this.e.set(r.spin, r.yaw, 0, 'YXZ');
      this.q.setFromEuler(this.e);
      const fade = r.t > 2.7 ? Math.max(0.01, (3.2 - r.t) / 0.5) : 1;
      this.s.set(fade, fade, fade);
      this.m4.compose(r.p, this.q, this.s);
      this.rollMesh.setMatrixAt(n++, this.m4);
    }
    this.s.set(1, 1, 1);
    this.rollMesh.count = n;
    this.rollMesh.instanceMatrix.needsUpdate = true;
  }

  fly(from: THREE.Vector3, to: THREE.Vector3, dur = 0.45, arc = 1.2) {
    if (this.flyers.length >= 160) return;
    this.flyers.push({ from: from.clone(), to: to.clone(), t: 0, dur, spin: Math.random() * 6, arc });
  }

  private moneyTexture(text: string, color = '#9dffa8', outline = 'rgba(8,30,12,0.75)') {
    const key = text + '|' + color;
    let t = this.texCache.get(key);
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = 384;
    c.height = 80;
    const ctx = c.getContext('2d')!;
    ctx.font = '800 44px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 7;
    ctx.strokeStyle = outline;
    ctx.strokeText(text, 192, 42);
    ctx.fillStyle = color;
    ctx.fillText(text, 192, 42);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (this.texCache.size > 200) this.texCache.clear();
    this.texCache.set(key, t);
    return t;
  }

  money(pos: THREE.Vector3, value: number) { this.text(pos, '+' + formatMoney(value), 'money'); }

  /** Schwebende Zahl/Meldung mit Pop-in. Farben: money grün, bonus gold, power blau, warn rot, info weiß, items cyan */
  text(pos: THREE.Vector3, text: string, kind: 'money' | 'bonus' | 'power' | 'warn' | 'info' | 'items' = 'money') {
    const p = this.popups.find((x) => !x.active);
    if (!p) return;
    const C = { money: ['#9dffa8', 'rgba(8,30,12,0.75)', 1], bonus: ['#ffd21f', 'rgba(50,28,0,0.85)', 1.35], power: ['#7fd4ff', 'rgba(5,25,45,0.8)', 1.1], warn: ['#ff6b5a', 'rgba(50,5,0,0.85)', 1.25], info: ['#ffffff', 'rgba(10,10,20,0.8)', 1], items: ['#7ff3e0', 'rgba(0,35,35,0.8)', 0.9] } as const;
    const [col, out, mul] = C[kind];
    p.active = true;
    p.t = 0;
    p.mul = mul;
    p.base.copy(pos);
    const mat = p.sprite.material as THREE.SpriteMaterial;
    mat.map = this.moneyTexture(text, col, out);
    mat.needsUpdate = true;
    p.sprite.visible = true;
  }

  steam(pos: THREE.Vector3, color = '#ffffff', size = 1) {
    const p = this.puffs.find((x) => !x.active);
    if (!p) return;
    p.active = true;
    p.t = 0;
    p.life = (1.2 + Math.random() * 0.8) * (size > 1 ? 2.2 : 1);
    p.size = size;
    p.vel.set((Math.random() - 0.5) * 0.3 * size + (size > 1 ? 0.35 : 0), (0.7 + Math.random() * 0.4) * Math.sqrt(size), (Math.random() - 0.5) * 0.3 * size);
    // Winddrift: großer Dampf zieht deutlich, kleiner nur leicht
    p.vel.x += V.particles.wind[0] * (size > 1 ? 0.9 : 0.12); p.vel.z += V.particles.wind[1] * (size > 1 ? 0.9 : 0.12);
    p.sprite.position.copy(pos);
    (p.sprite.material as THREE.SpriteMaterial).color.set(color);
    p.sprite.visible = true;
  }

  /** Staub und kleine Bananenreste, wo ein Sammler in den Berg greift */
  dust(pos: THREE.Vector3) {
    const p = this.puffs.find((x) => !x.active);
    if (!p) return;
    p.active = true; p.t = 0; p.life = 0.9 + Math.random() * 0.7; p.size = 0.6;
    p.vel.set((Math.random() - 0.5) * 0.9 + V.particles.wind[0] * 0.2, 0.5 + Math.random() * 0.7, (Math.random() - 0.5) * 0.9 + V.particles.wind[1] * 0.2);
    p.sprite.position.copy(pos);
    (p.sprite.material as THREE.SpriteMaterial).color.set(Math.random() < 0.3 ? '#9bbf5a' : '#d8c58a');
    p.sprite.visible = true;
  }

  // Boden-Ringe: kurzes Aufleuchten beim Bauen, Aufrüsten und Auswählen
  private rings: { mesh: THREE.Mesh; t: number; size: number; active: boolean }[] = [];
  pulse(pos: THREE.Vector3, color: string, size: number) {
    if (V.particles.pulse <= 0) return;
    if (!this.rings.length) {
      const geo = new THREE.RingGeometry(0.88, 1, 56).rotateX(-Math.PI / 2);
      for (let i = 0; i < 10; i++) {
        const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
        mesh.visible = false; mesh.renderOrder = 8; this.group.add(mesh);
        this.rings.push({ mesh, t: 0, size: 1, active: false });
      }
    }
    const r = this.rings.find((x) => !x.active) ?? this.rings[0];
    r.active = true; r.t = 0; r.size = size * V.particles.pulse;
    r.mesh.position.copy(pos);
    (r.mesh.material as THREE.MeshBasicMaterial).color.set(color);
    r.mesh.visible = true;
  }

  /** Schneeflocke: fällt langsam, schwankt leicht */
  flake(pos: THREE.Vector3) {
    const p = this.puffs.find((x) => !x.active);
    if (!p) return;
    p.active = true; p.t = 0; p.life = 4.5 + Math.random() * 2; p.size = 0.22;
    p.vel.set((Math.random() - 0.5) * 0.8, -(1.6 + Math.random() * 1.2), (Math.random() - 0.5) * 0.8);
    p.sprite.position.copy(pos);
    (p.sprite.material as THREE.SpriteMaterial).color.set('#ffffff');
    p.sprite.visible = true;
  }

  update(dt: number, camDist: number) {
    this.updateRollers(dt);
    for (const r of this.rings) {
      if (!r.active) continue;
      r.t += dt;
      const k = r.t / 0.7;
      if (k >= 1) { r.active = false; r.mesh.visible = false; continue; }
      const s = r.size * (0.4 + 1.4 * (1 - Math.pow(1 - k, 3)));
      r.mesh.scale.set(s, 1, s);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k) * (1 - k);
    }
    // Fliegende Bananen
    let n = 0;
    this.flyers = this.flyers.filter((f) => (f.t += dt) < f.dur);
    for (const f of this.flyers) {
      const k = f.t / f.dur;
      this.v.lerpVectors(f.from, f.to, k);
      this.v.y += Math.sin(k * Math.PI) * f.arc;
      this.e.set(k * 6 + f.spin, k * 4, f.spin);
      this.q.setFromEuler(this.e);
      const sc = 1 - k * 0.3;
      this.s.set(sc, sc, sc);
      this.m4.compose(this.v, this.q, this.s);
      this.flyMesh.setMatrixAt(n++, this.m4);
    }
    this.s.set(1, 1, 1);
    this.flyMesh.count = n;
    this.flyMesh.instanceMatrix.needsUpdate = true;

    // Geld-Anzeigen
    const scale = Math.max(1.0, camDist * 0.03);
    for (const p of this.popups) {
      if (!p.active) continue;
      p.t += dt;
      const k = p.t / 1.3;
      if (k >= 1) { p.active = false; p.sprite.visible = false; continue; }
      p.sprite.position.set(p.base.x, p.base.y + k * 1.2 * scale, p.base.z);
      const pop = k < 0.12 ? 0.6 + (k / 0.12) * 0.7 : k < 0.22 ? 1.3 - ((k - 0.12) / 0.1) * 0.3 : 1; // Pop-in mit Überschwingen
      p.sprite.scale.set(scale * 2.4 * p.mul * pop, scale * 0.5 * p.mul * pop, 1);
      (p.sprite.material as THREE.SpriteMaterial).opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
    }

    // Dampf
    for (const p of this.puffs) {
      if (!p.active) continue;
      p.t += dt;
      const k = p.t / p.life;
      if (k >= 1) { p.active = false; p.sprite.visible = false; continue; }
      p.sprite.position.addScaledVector(p.vel, dt);
      const s = p.size === 0.22 ? 0.22 : (0.25 + k * 0.8) * (p.size ?? 1);
      p.sprite.scale.set(s, s, 1);
      (p.sprite.material as THREE.SpriteMaterial).opacity = (p.size && p.size > 1 ? 0.92 : p.size === 0.22 ? 0.85 : 0.45) * Math.min(1, k * 6) * (1 - k * k);
    }
  }
}
