/*
 * Siegesfeier: Raketen steigen auf und zerplatzen zu bunten Feuerwerken über der Halle (Punkte mit additivem Licht).
 */
import * as THREE from 'three';

const N = 2600;
const COLORS = ['#ffd21f', '#ff5a4a', '#4ad0ff', '#7dff9a', '#ff7bd5', '#ffffff'];

export class Victory {
  group = new THREE.Group();
  private pos = new Float32Array(N * 3);
  private col = new Float32Array(N * 3);
  private vel = new Float32Array(N * 3);
  private life = new Float32Array(N);
  private max = new Float32Array(N);
  private grav = new Float32Array(N).fill(9);
  private confAcc = 0;
  private geo = new THREE.BufferGeometry();
  private rockets: { p: THREE.Vector3; vy: number; tx: number; color: THREE.Color }[] = [];
  private next = 0;
  private cursor = 0;
  time = 0;
  active = false;
  center = new THREE.Vector3(128, 0, 90);

  constructor() {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const pts = new THREE.Points(this.geo, new THREE.PointsMaterial({ size: 1.9, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    pts.frustumCulled = false;
    this.group.add(pts);
    this.life.fill(0);
    for (let i = 0; i < N; i++) this.pos[i * 3 + 1] = -100;
  }

  start(cx: number, cz: number) { this.active = true; this.time = 0; this.next = 0; this.center.set(cx, 0, cz); }

  private burst(p: THREE.Vector3, color: THREE.Color) {
    const n = 110;
    for (let k = 0; k < n; k++) {
      const i = this.cursor; this.cursor = (this.cursor + 1) % N;
      const a = Math.random() * Math.PI * 2, b = Math.acos(2 * Math.random() - 1), s = 6 + Math.random() * 7;
      this.pos.set([p.x, p.y, p.z], i * 3);
      this.vel.set([Math.sin(b) * Math.cos(a) * s, Math.cos(b) * s, Math.sin(b) * Math.sin(a) * s], i * 3);
      const c = Math.random() < 0.08 ? new THREE.Color('#ffffff') : color;
      this.col.set([c.r, c.g, c.b], i * 3);
      this.life[i] = this.max[i] = 1.4 + Math.random() * 0.9;
      this.grav[i] = 9;
    }
  }

  update(dt: number) {
    if (!this.active && !this.rockets.length) return;
    this.time += dt;
    if (this.active) {
      this.next -= dt;
      if (this.next <= 0) {
        this.next = 0.18 + Math.random() * 0.3;
        const ang = Math.random() * Math.PI * 2, r = 12 + Math.random() * 55;
        this.rockets.push({ p: new THREE.Vector3(this.center.x + Math.cos(ang) * r, 0.5, this.center.z + Math.sin(ang) * r * 0.7), vy: 34 + Math.random() * 12, tx: 0, color: new THREE.Color(COLORS[Math.floor(Math.random() * COLORS.length)]) });
      }
      if (this.time > 28) this.active = false;
    }
    // Konfetti: bunte Schnipsel regnen langsam und flatternd über der ganzen Halle herab
    if (this.active) {
      this.confAcc += dt * 70;
      while (this.confAcc >= 1) {
        this.confAcc -= 1;
        const i = this.cursor; this.cursor = (this.cursor + 1) % N;
        this.pos.set([this.center.x + (Math.random() - 0.5) * 150, 28 + Math.random() * 14, this.center.z + (Math.random() - 0.5) * 100], i * 3);
        this.vel.set([(Math.random() - 0.5) * 2, -1 - Math.random() * 1.5, (Math.random() - 0.5) * 2], i * 3);
        const c = new THREE.Color(COLORS[Math.floor(Math.random() * COLORS.length)]);
        this.col.set([c.r, c.g, c.b], i * 3);
        this.life[i] = this.max[i] = 9 + Math.random() * 3;
        this.grav[i] = 0.15;
      }
    }
    for (let k = this.rockets.length - 1; k >= 0; k--) {
      const r = this.rockets[k];
      r.p.y += r.vy * dt; r.vy -= 22 * dt;
      // Funkenschweif
      const i = this.cursor; this.cursor = (this.cursor + 1) % N;
      this.pos.set([r.p.x, r.p.y, r.p.z], i * 3); this.vel.set([0, -2, 0], i * 3);
      this.col.set([1, 0.85, 0.5], i * 3); this.life[i] = this.max[i] = 0.5; this.grav[i] = 9;
      if (r.vy <= 3) { this.burst(r.p, r.color); this.rockets.splice(k, 1); }
    }
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -100; continue; }
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      if (this.grav[i] < 1) { this.vel[i * 3] += Math.sin(this.time * 3 + i) * dt * 2.5; this.vel[i * 3 + 2] += Math.cos(this.time * 2.5 + i) * dt * 2.5; this.vel[i * 3 + 1] = Math.max(this.vel[i * 3 + 1], -2.2); } // flattern
      for (let a = 0; a < 3; a++) this.pos[i * 3 + a] += this.vel[i * 3 + a] * dt;
      this.vel[i * 3] *= 1 - dt * 0.6; this.vel[i * 3 + 2] *= 1 - dt * 0.6;
      const f = Math.max(0, this.life[i] / this.max[i]);
      // Farbe verblasst mit der Zeit (additiv → dunkler = unsichtbar)
      this.col[i * 3] *= 1 - dt * 0.4 * (1 - f); this.col[i * 3 + 1] *= 1 - dt * 0.4 * (1 - f); this.col[i * 3 + 2] *= 1 - dt * 0.4 * (1 - f);
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }
}
