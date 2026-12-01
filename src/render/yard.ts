/*
 * Das Fabrikgelände: Asphalt mit Fahrspuren und Markierungen, Ziegelmauer, Dschungel dahinter,
 * Flutlichtmasten, Hütten, kleine Arbeiter und Gabelstapler, die herumfahren.
 * Alles instanziert – kostet kaum Leistung.
 */
import * as THREE from 'three';
import { MAP_W, MAP_H } from '../sim/defs';
import { canvasTexture } from './assets';

export const WALL_H = 3.2;

function rng(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

// Asphalt mit Fahrspuren, Zebrastreifen und Absperrlinien als Decke über dem Boden
function markingsTexture() {
  const PX = 12; // Pixel pro Feld
  const W = MAP_W * PX, H = MAP_H * PX;
  const t = canvasTexture(W, H, (ctx) => {
    const r = rng(5);
    ctx.clearRect(0, 0, W, H);
    // dunkle Reifenspuren
    ctx.lineCap = 'round';
    for (let i = 0; i < 160; i++) {
      ctx.strokeStyle = `rgba(20,20,22,${0.03 + r() * 0.04})`;
      ctx.lineWidth = 4 + r() * 8;
      const x = r() * W, y = r() * H, a = r() * Math.PI * 2, l = 200 + r() * 700;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (r() - 0.5) * 140, y + Math.sin(a) * l * 0.5 + (r() - 0.5) * 140, x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    }
    // Ölflecken und Schmutz
    for (let i = 0; i < 90; i++) {
      const x = r() * W, y = r() * H, rad = 10 + r() * 50;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, `rgba(10,10,12,${0.07 + r() * 0.1})`); g.addColorStop(1, 'rgba(10,10,12,0)');
      ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // Fahrbahn rund um die Anlage: gestrichelte Mittellinie und Randlinien
    const road = 7 * PX, m = 4 * PX;
    ctx.strokeStyle = 'rgba(240,240,235,0.55)'; ctx.lineWidth = 5; ctx.setLineDash([]);
    ctx.strokeRect(m, m, W - m * 2, H - m * 2);
    ctx.strokeRect(m + road, m + road, W - (m + road) * 2, H - (m + road) * 2);
    ctx.strokeStyle = 'rgba(245,215,80,0.7)'; ctx.lineWidth = 5; ctx.setLineDash([46, 34]);
    ctx.strokeRect(m + road / 2, m + road / 2, W - (m + road / 2) * 2, H - (m + road / 2) * 2);
    ctx.setLineDash([]);
    // Zebrastreifen quer über die Fahrbahn
    const zebra = (cx: number, cy: number, horizontal: boolean) => {
      ctx.fillStyle = 'rgba(245,245,240,0.8)';
      for (let k = -3; k <= 3; k++) {
        if (horizontal) ctx.fillRect(cx + k * 14 - 4, cy - road / 2 + 6, 8, road - 12);
        else ctx.fillRect(cx - road / 2 + 6, cy + k * 14 - 4, road - 12, 8);
      }
    };
    zebra(W * 0.5, m + road / 2, true); zebra(W * 0.5, H - m - road / 2, true);
    zebra(m + road / 2, H * 0.5, false); zebra(W - m - road / 2, H * 0.5, false);
    // Gelb-schwarze Absperrlinien an den Ecken
    ctx.fillStyle = 'rgba(240,200,40,0.55)';
    for (const [cx, cy] of [[m + road + 20, m + road + 20], [W - m - road - 120, m + road + 20], [m + road + 20, H - m - road - 40], [W - m - road - 120, H - m - road - 40]]) ctx.fillRect(cx, cy, 100, 6);
  }, false);
  t.anisotropy = 8;
  return t;
}

function lowPoly(geo: THREE.BufferGeometry, color: string, rough = 0.8) {
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.05 }));
}

interface Agent { x: number; z: number; tx: number; tz: number; speed: number; phase: number; kind: 0 | 1 | 2; dir: number }

export class Yard {
  group = new THREE.Group();
  private agents: Agent[] = [];
  private workerBody: THREE.InstancedMesh;
  private workerHead: THREE.InstancedMesh;
  private forkBody: THREE.InstancedMesh;
  private forkMast: THREE.InstancedMesh;
  private forkCab: THREE.InstancedMesh;
  private truckCab: THREE.InstancedMesh;
  private truckBox: THREE.InstancedMesh;
  private birds: THREE.InstancedMesh;
  private readonly NT = 5;
  private readonly NB = 16;
  private lampMat = new THREE.MeshStandardMaterial({ color: '#fff6dc', emissive: '#ffe2a0', emissiveIntensity: 0.4 });
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);
  private up = new THREE.Vector3(0, 1, 0);
  private rand = rng(99);
  private readonly NW = 46;
  private readonly NF = 7;

  constructor() {
    const r = this.rand;
    // Fahrbahn-Decke
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W, MAP_H).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: markingsTexture(), transparent: true, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    decal.position.set(MAP_W / 2, 0.004, MAP_H / 2);
    decal.receiveShadow = true;
    this.group.add(decal);

    // Ziegelmauer mit Zaun statt Hallenwänden
    const brickTex = canvasTexture(256, 64, (ctx) => {
      const rr = rng(3);
      ctx.fillStyle = '#b4825f'; ctx.fillRect(0, 0, 256, 64);
      for (let y = 0; y < 64; y += 8) for (let x = (y / 8) % 2 ? -16 : 0; x < 256; x += 32) {
        const c = 150 + rr() * 40; ctx.fillStyle = `rgb(${c},${c * 0.66},${c * 0.5})`; ctx.fillRect(x + 1, y + 1, 30, 6);
      }
    });
    const walls: [number, number, number, number][] = [
      [MAP_W / 2, -0.5, MAP_W + 2, 1], [MAP_W / 2, MAP_H + 0.5, MAP_W + 2, 1],
      [-0.5, MAP_H / 2, 1, MAP_H], [MAP_W + 0.5, MAP_H / 2, 1, MAP_H],
    ];
    for (const [x, z, w, d] of walls) {
      const t = brickTex.clone(); t.needsUpdate = true; t.repeat.set(Math.max(w, d) / 6, 1);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, WALL_H, d), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
      wall.position.set(x, WALL_H / 2, z); wall.castShadow = true; wall.receiveShadow = true;
      this.group.add(wall);
    }

    // Hütten, Lager und Container am Rand
    const hutGeo = new THREE.BoxGeometry(1, 1, 1);
    const huts = new THREE.InstancedMesh(hutGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), 40);
    const roofs = new THREE.InstancedMesh(hutGeo, new THREE.MeshStandardMaterial({ color: '#6a6e74', roughness: 0.6, metalness: 0.4 }), 40);
    huts.castShadow = roofs.castShadow = true;
    let n = 0;
    const col = new THREE.Color();
    const hutCols = ['#caa66f', '#b88a55', '#8a97a6', '#c4553a', '#4a7a9a', '#d8c9a8'];
    const place = (x: number, z: number, w: number, d: number, h: number, ry: number) => {
      this.q.setFromAxisAngle(this.up, ry);
      this.m4.compose(this.v.set(x, h / 2, z), this.q, this.s.set(w, h, d)); huts.setMatrixAt(n, this.m4);
      this.m4.compose(this.v.set(x, h + 0.12, z), this.q, this.s.set(w + 0.5, 0.25, d + 0.5)); roofs.setMatrixAt(n, this.m4);
      huts.setColorAt(n, col.set(hutCols[Math.floor(r() * hutCols.length)]));
      n++;
    };
    for (let x = 14; x < MAP_W - 10; x += 14 + r() * 12) { place(x, 4.2 + r() * 1.2, 3 + r() * 3, 2.4 + r() * 1.5, 2.2 + r() * 0.8, 0); place(x + r() * 4, MAP_H - 4.2 - r() * 1.2, 3 + r() * 3, 2.4 + r() * 1.5, 2.2 + r() * 0.8, 0); }
    for (let z = 20; z < MAP_H - 16; z += 18 + r() * 14) { place(4.2 + r() * 1.2, z, 2.4 + r() * 1.5, 3 + r() * 3, 2.2 + r() * 0.8, 0); place(MAP_W - 4.2 - r() * 1.2, z, 2.4 + r() * 1.5, 3 + r() * 3, 2.2 + r() * 0.8, 0); }
    huts.count = roofs.count = n;
    this.group.add(huts, roofs);

    // Flutlichtmasten
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.18, 12, 8);
    const headGeo = new THREE.BoxGeometry(1.8, 0.7, 0.5);
    const masts: [number, number][] = [];
    for (const x of [3, MAP_W / 2, MAP_W - 3]) for (const z of [3, MAP_H - 3]) masts.push([x, z]);
    for (const z of [MAP_H / 2]) for (const x of [3, MAP_W - 3]) masts.push([x, z]);
    const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: '#4a4f57', roughness: 0.5, metalness: 0.6 }), masts.length);
    const heads = new THREE.InstancedMesh(headGeo, this.lampMat, masts.length);
    masts.forEach(([x, z], i) => {
      const ry = Math.atan2(MAP_W / 2 - x, MAP_H / 2 - z);
      this.q.setFromAxisAngle(this.up, ry);
      this.m4.compose(this.v.set(x, 6, z), new THREE.Quaternion(), this.s.set(1, 1, 1)); poles.setMatrixAt(i, this.m4);
      this.m4.compose(this.v.set(x, 12.2, z), this.q, this.s.set(1, 1, 1)); heads.setMatrixAt(i, this.m4);
    });
    poles.castShadow = true;
    this.group.add(poles, heads);

    // Dschungel hinter der Mauer: Palmen und Büsche
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4d6b34', roughness: 1 }));
    ground.position.set(MAP_W / 2, -0.05, MAP_H / 2);
    this.group.add(ground);
    const NP = 520;
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.4, 1, 6).translate(0, 0.5, 0);
    const FR = 7;
    const crownGeo = new THREE.BoxGeometry(3.4, 0.07, 0.85).translate(1.7, 0, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: '#6b4f33', roughness: 0.9 }), NP);
    const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }), NP * FR);
    let cn = 0;
    for (let i = 0; i < NP; i++) {
      // Ring außerhalb der Mauer, nach außen dichter
      let x = 0, z = 0;
      for (let tries = 0; tries < 20; tries++) {
        x = -12 - r() * 90 + (r() < 0.5 ? 0 : MAP_W + 24 + r() * 90 + 90 - 90);
        z = -90 + r() * (MAP_H + 180);
        if (r() < 0.35) { x = -20 + r() * (MAP_W + 40); z = r() < 0.5 ? -8 - r() * 80 : MAP_H + 8 + r() * 80; }
        if (x < -4 || x > MAP_W + 4 || z < -4 || z > MAP_H + 4) break;
      }
      const h = 5 + r() * 9, lean = (r() - 0.5) * 0.25;
      this.q.setFromEuler(new THREE.Euler(lean, r() * 6, lean));
      this.m4.compose(this.v.set(x, 0, z), this.q, this.s.set(1, h, 1)); trunks.setMatrixAt(i, this.m4);
      const sc = 0.8 + r() * 0.7, hue = 0.27 + r() * 0.06, lum = 0.17 + r() * 0.08;
      for (let k = 0; k < FR; k++) {
        this.q.setFromEuler(new THREE.Euler(0, (k / FR) * Math.PI * 2 + r() * 0.5, -0.25 - r() * 0.35, 'YXZ'));
        this.m4.compose(this.v.set(x + lean * h, h, z - lean * h), this.q, this.s.set(sc, 1, sc)); crowns.setMatrixAt(cn, this.m4);
        crowns.setColorAt(cn, col.setHSL(hue, 0.55, lum + (k % 2) * 0.04));
        cn++;
      }
    }
    trunks.count = NP; crowns.count = cn;
    trunks.castShadow = crowns.castShadow = true;
    this.group.add(trunks, crowns);

    // Arbeiter und Gabelstapler
    const bodyGeo = new THREE.CapsuleGeometry(0.13, 0.34, 3, 6).translate(0, 0.45, 0);
    const headGeo2 = new THREE.SphereGeometry(0.115, 8, 6).translate(0, 0.9, 0);
    this.workerBody = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ color: '#ff8a1f', roughness: 0.7 }), this.NW);
    this.workerHead = new THREE.InstancedMesh(headGeo2, new THREE.MeshStandardMaterial({ color: '#ffd21f', roughness: 0.5 }), this.NW);
    this.forkBody = new THREE.InstancedMesh(new THREE.BoxGeometry(1.0, 0.5, 1.5).translate(0, 0.45, 0), new THREE.MeshStandardMaterial({ color: '#f26a1b', roughness: 0.6 }), this.NF);
    this.forkMast = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 1.7, 0.14).translate(0, 0.9, 0.85), new THREE.MeshStandardMaterial({ color: '#2d3036', roughness: 0.5, metalness: 0.5 }), this.NF);
    this.forkCab = new THREE.InstancedMesh(new THREE.BoxGeometry(0.8, 0.9, 0.12).translate(0, 1.25, -0.3), new THREE.MeshStandardMaterial({ color: '#2d3036', roughness: 0.6 }), this.NF);
    // Lastwagen mit Ladefläche, fahren die Fahrbahn rund um die Anlage ab
    this.truckCab = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 1.5, 1.4).translate(0, 1.0, 2.6), new THREE.MeshStandardMaterial({ color: '#d93a2b', roughness: 0.5 }), this.NT);
    this.truckBox = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 1.9, 4.2).translate(0, 1.25, -0.3), new THREE.MeshStandardMaterial({ color: '#e9ecef', roughness: 0.6 }), this.NT);
    // Vögel kreisen über dem Berg
    this.birds = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.05, 0.35), new THREE.MeshStandardMaterial({ color: '#2a2a2e', roughness: 0.9 }), this.NB);
    for (const m of [this.workerBody, this.workerHead, this.forkBody, this.forkMast, this.forkCab, this.truckCab, this.truckBox, this.birds]) { m.castShadow = m !== this.birds; m.frustumCulled = false; this.group.add(m); }
    for (let i = 0; i < this.NW + this.NF + this.NT; i++) {
      const kind: 0 | 1 | 2 = i < this.NW ? 0 : i < this.NW + this.NF ? 1 : 2;
      const a: Agent = { x: 0, z: 0, tx: 0, tz: 0, speed: kind === 2 ? 4.2 : kind ? 2.6 : 1.1, phase: r() * 10, kind, dir: 0 };
      this.pickStart(a); this.pickTarget(a);
      this.agents.push(a);
    }
  }

  // Wege liegen auf der Fahrbahn rund um die Anlage (Streifen 3–10 Felder vom Rand)
  private pickStart(a: Agent) {
    const p = this.randomRoadPoint(); a.x = p[0]; a.z = p[1];
  }
  private randomRoadPoint(): [number, number] {
    const r = this.rand, band = 3.5 + r() * 6;
    const side = Math.floor(r() * 4);
    if (side === 0) return [8 + r() * (MAP_W - 16), band];
    if (side === 1) return [8 + r() * (MAP_W - 16), MAP_H - band];
    if (side === 2) return [band, 8 + r() * (MAP_H - 16)];
    return [MAP_W - band, 8 + r() * (MAP_H - 16)];
  }
  private pickTarget(a: Agent) {
    // Ziel in der Nähe, auf derselben Seite
    const r = this.rand, nearX = Math.min(a.x, MAP_W - a.x) < Math.min(a.z, MAP_H - a.z);
    const len = a.kind === 2 ? 50 + r() * 60 : a.kind ? 30 + r() * 50 : 6 + r() * 16;
    if (nearX) { a.tx = a.x; a.tz = Math.max(6, Math.min(MAP_H - 6, a.z + (r() < 0.5 ? -len : len))); }
    else { a.tz = a.z; a.tx = Math.max(6, Math.min(MAP_W - 6, a.x + (r() < 0.5 ? -len : len))); }
  }

  /** Tag/Nacht: Flutlichter gehen nachts an */
  setNight(night: number) { this.lampMat.emissiveIntensity = 0.4 + night * 3.5; }

  update(dt: number, time: number) {
    let w = 0, f = 0, tk = 0;
    for (const a of this.agents) {
      const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
      if (d < 0.4) { this.pickTarget(a); if (this.rand() < 0.3) this.pickStart(a); }
      else { a.x += dx / d * a.speed * dt; a.z += dz / d * a.speed * dt; a.dir = Math.atan2(dx, dz); }
      this.q.setFromAxisAngle(this.up, a.dir);
      if (a.kind === 0) {
        const bob = Math.abs(Math.sin(time * 7 + a.phase)) * 0.05;
        this.m4.compose(this.v.set(a.x, bob, a.z), this.q, this.s.set(1, 1, 1));
        this.workerBody.setMatrixAt(w, this.m4); this.workerHead.setMatrixAt(w, this.m4); w++;
      } else if (a.kind === 2) {
        this.m4.compose(this.v.set(a.x, 0, a.z), this.q, this.s.set(1, 1, 1));
        this.truckCab.setMatrixAt(tk, this.m4); this.truckBox.setMatrixAt(tk, this.m4); tk++;
      } else {
        this.m4.compose(this.v.set(a.x, 0, a.z), this.q, this.s.set(1, 1, 1));
        this.forkBody.setMatrixAt(f, this.m4); this.forkMast.setMatrixAt(f, this.m4); this.forkCab.setMatrixAt(f, this.m4); f++;
      }
    }
    // Vögel: kreisen in Gruppen um den Berg und schlagen mit den Flügeln
    for (let i = 0; i < this.NB; i++) {
      const ang = time * (0.12 + (i % 4) * 0.02) * (i % 2 ? 1 : -1) + i * 1.7, rad = 26 + (i % 5) * 7, h = 20 + (i % 4) * 4 + Math.sin(time * 0.4 + i) * 1.5;
      const x = MAP_W / 2 + Math.cos(ang) * rad, z = 70 + Math.sin(ang) * rad;
      this.q.setFromEuler(new THREE.Euler(0, -ang + (i % 2 ? 0 : Math.PI), Math.sin(time * 9 + i * 2) * 0.45, 'YXZ'));
      this.m4.compose(this.v.set(x, h, z), this.q, this.s.set(1, 1, 1));
      this.birds.setMatrixAt(i, this.m4);
    }
    this.birds.instanceMatrix.needsUpdate = true;
    for (const m of [this.workerBody, this.workerHead, this.forkBody, this.forkMast, this.forkCab, this.truckCab, this.truckBox]) m.instanceMatrix.needsUpdate = true;
    this.truckCab.count = this.truckBox.count = tk;
    this.workerBody.count = this.workerHead.count = w;
    this.forkBody.count = this.forkMast.count = this.forkCab.count = f;
  }
}
void lowPoly;
