/*
 * Förderbänder (instanziert, wenige Draw-Calls) und alle Bananen darauf.
 * Die Bananen werden jeden Frame aus der Simulation gelesen und zwischen
 * zwei Simulationstakten weich interpoliert.
 */
import * as THREE from 'three';
import { BELT_TIERS, STAGES, NODE_TYPES, DX, DY } from '../sim/defs';
import type { Belt, Building, Sim } from '../sim/sim';
import { straightBelt, curveBelt, beltTexture, stageVisuals, beltPath, BELT_Y } from './assets';

const SHAPES = [0, 1, 3]; // gerade, Kurve von oben, Kurve von unten
const NODE_Y = 0.27;      // Höhe des Kreuzungs-Decks
const BRIDGE_H = 2.6;     // Höhe einer Bandbrücke über einer LKW-Straße (LKW, 2,2 hoch, fahren darunter durch)

interface TierMeshes {
  tex: THREE.Texture;
  texCurve: THREE.Texture;
  surface: THREE.InstancedMesh[];
  frame: THREE.InstancedMesh[];
}

export class BeltView {
  group = new THREE.Group();
  private tiers: TierMeshes[] = [];
  private capacity = 0;
  private stageMeshes: THREE.InstancedMesh[] = [];
  private stageCap: number[] = [];
  private version = -1;
  private belts: Belt[] = [];
  private nodes: Building[] = [];
  private tmp = { x: 0, z: 0, tx: 1, tz: 0 };
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);
  private yAxis = new THREE.Vector3(0, 1, 0);
  private zAxis = new THREE.Vector3(0, 0, 1);
  private qp = new THREE.Quaternion();
  // Brücken: Höhe am Bandanfang/-ende je Band (nur für erhöhte Bänder eingetragen)
  private elev = new Map<Belt, { a: number; b: number }>();
  private girders!: THREE.InstancedMesh;
  private pillars!: THREE.InstancedMesh;
  private footings!: THREE.InstancedMesh;

  constructor() {
    BELT_TIERS.forEach((tier) => {
      const geos = SHAPES.map((sh) => (sh === 0 ? straightBelt(tier.color) : curveBelt(sh, tier.color)));
      const tex = beltTexture(tier.color);
      const texCurve = beltTexture(tier.color, false); // in Kurven ohne Pfeile (würden verzerrt)
      const surfMat = new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 1.5, roughness: 0.82, metalness: 0.02, side: THREE.DoubleSide });
      const curveMat = new THREE.MeshStandardMaterial({ map: texCurve, bumpMap: texCurve, bumpScale: 1.5, roughness: 0.82, metalness: 0.02, side: THREE.DoubleSide });
      // Rahmen: Farben (Wangen in Stufenfarbe, Stahlkante, dunkles Bett) stecken in den Vertex-Farben
      const frameMat = new THREE.MeshStandardMaterial({
        color: '#ffffff', vertexColors: true, roughness: 0.35, metalness: 0.45,
        emissive: BELT_TIERS.indexOf(tier) >= 4 ? tier.color : '#000000', emissiveIntensity: 0.18,
      });
      this.tiers.push({
        tex, texCurve,
        surface: geos.map((g, i) => this.instanced(g.surface, i === 0 ? surfMat : curveMat, false)),
        frame: geos.map((g) => this.instanced(g.frame, frameMat, true)),
      });
    });
    for (const sv of stageVisuals()) {
      const mesh = new THREE.InstancedMesh(sv.geo, sv.mat, 256);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      this.stageMeshes.push(mesh);
      this.stageCap.push(256);
      this.group.add(mesh);
    }
    void STAGES;
    // Brückenteile: Stahlträger unter dem Band, Stützen und Betonfundamente neben der Straße
    const girderGeo = new THREE.BoxGeometry(1.0, 0.22, 0.86).translate(0, -0.13, 0);
    this.girders = this.instanced(girderGeo, new THREE.MeshStandardMaterial({ color: '#e0a91c', roughness: 0.45, metalness: 0.5 }), true);
    this.pillars = this.instanced(new THREE.BoxGeometry(0.2, 1, 0.2).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#8f99a4', roughness: 0.4, metalness: 0.7 }), true);
    this.footings = this.instanced(new THREE.BoxGeometry(0.9, 0.3, 0.9).translate(0, 0.15, 0), new THREE.MeshStandardMaterial({ color: '#b9b4aa', roughness: 0.9, metalness: 0 }), true);
  }

  /** Höhen der Bänder: auf Straßen BRIDGE_H, davor/dahinter je 3 Rampenfelder */
  private computeElevation(sim: Sim) {
    this.elev.clear();
    const at = new Map<number, Belt>();
    for (const b of this.belts) at.set(b.y * 100000 + b.x, b);
    const get = (x: number, y: number) => at.get(y * 100000 + x);
    const next = (b: Belt) => get(b.x + DX[b.dir], b.y + DY[b.dir]);
    const prev = (b: Belt) => { for (let d = 0; d < 4; d++) { const o = get(b.x + DX[d], b.y + DY[d]); if (o && o.x + DX[o.dir] === b.x && o.y + DY[o.dir] === b.y) return o; } return undefined; };
    const road = (b: Belt | undefined) => !!b && sim.onRoad(b.x, b.y);
    const h = new Map<Belt, number>();
    for (const b of this.belts) {
      if (road(b)) { h.set(b, BRIDGE_H); continue; }
      // Rampe: bis zu 3 Felder vor/nach der Straße steigt das Band gleichmäßig an
      let k = 0, n: Belt | undefined = b, p: Belt | undefined = b;
      for (let i = 1; i <= 3 && !k; i++) { n = n && next(n); p = p && prev(p); if (road(n) || road(p)) k = i; }
      if (k) h.set(b, BRIDGE_H * (4 - k) / 4);
    }
    for (const [b, hc] of h) {
      const n = next(b), p = prev(b);
      const hn = n ? (h.get(n) ?? 0) : hc, hp = p ? (h.get(p) ?? 0) : hc;
      this.elev.set(b, b.curve ? { a: hc, b: hc } : { a: (hp + hc) / 2, b: (hc + hn) / 2 });
    }
  }

  private instanced(geo: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean) {
    const m = new THREE.InstancedMesh(geo, mat, 16);
    m.count = 0;
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.castShadow = shadow;
    this.group.add(m);
    return m;
  }

  private grow(mesh: THREE.InstancedMesh, need: number): THREE.InstancedMesh {
    const n = new THREE.InstancedMesh(mesh.geometry, mesh.material, need);
    n.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    n.frustumCulled = false;
    n.receiveShadow = mesh.receiveShadow;
    n.castShadow = mesh.castShadow;
    n.count = 0;
    this.group.remove(mesh);
    this.group.add(n);
    mesh.dispose();
    return n;
  }

  // Bandpositionen neu aufbauen (nur nach Umbauten)
  private rebuild(sim: Sim) {
    this.belts = [];
    this.nodes = [];
    for (const e of sim.ents.values()) {
      if (e.kind === 'belt') this.belts.push(e);
      else if (NODE_TYPES.has(e.type)) this.nodes.push(e);
    }
    const counts = this.tiers.map(() => SHAPES.map(() => 0));
    for (const b of this.belts) counts[b.tier][SHAPES.indexOf(b.curve)]++;
    this.tiers.forEach((t, ti) => {
      SHAPES.forEach((_, si) => {
        const need = counts[ti][si];
        if (need > t.surface[si].instanceMatrix.count) {
          const cap = Math.max(16, need * 2);
          t.surface[si] = this.grow(t.surface[si], cap);
          t.frame[si] = this.grow(t.frame[si], cap);
        }
        t.surface[si].count = 0;
        t.frame[si].count = 0;
      });
    });
    this.computeElevation(sim);
    let ng = 0, np = 0, nf = 0;
    const need = this.elev.size;
    if (need > this.girders.instanceMatrix.count) { this.girders = this.grow(this.girders, need * 2); this.pillars = this.grow(this.pillars, need * 2); this.footings = this.grow(this.footings, need * 2); }
    for (const b of this.belts) {
      const t = this.tiers[b.tier];
      const si = SHAPES.indexOf(b.curve);
      const e = this.elev.get(b);
      const hc = e ? (e.a + e.b) / 2 : 0, slope = e ? e.b - e.a : 0;
      this.q.setFromAxisAngle(this.yAxis, -b.dir * Math.PI / 2);
      if (slope) this.q.multiply(this.qp.setFromAxisAngle(this.zAxis, Math.atan(slope)));
      this.v.set(b.x + 0.5, hc, b.y + 0.5);
      this.s.set(Math.hypot(1, slope), 1, 1);
      this.m4.compose(this.v, this.q, this.s);
      if (e) {
        this.girders.setMatrixAt(ng++, this.m4);
        if (!sim.onRoad(b.x, b.y)) {
          // Stütze vom Boden bis unter den Träger, am Rampenfuß neben der Straße ein Betonfundament
          this.s.set(1, Math.max(0.05, hc - 0.24), 1);
          this.q.identity();
          this.m4.compose(this.v.set(b.x + 0.5, 0, b.y + 0.5), this.q, this.s);
          this.pillars.setMatrixAt(np++, this.m4);
          this.s.set(1, 1, 1);
          this.m4.compose(this.v, this.q, this.s);
          this.footings.setMatrixAt(nf++, this.m4);
          // Matrix für das Band selbst wiederherstellen
          this.q.setFromAxisAngle(this.yAxis, -b.dir * Math.PI / 2);
          if (slope) this.q.multiply(this.qp.setFromAxisAngle(this.zAxis, Math.atan(slope)));
          this.s.set(Math.hypot(1, slope), 1, 1);
          this.m4.compose(this.v.set(b.x + 0.5, hc, b.y + 0.5), this.q, this.s);
        }
      }
      this.s.set(1, 1, 1);
      const k = t.surface[si].count++;
      t.frame[si].count++;
      t.surface[si].setMatrixAt(k, this.m4);
      t.frame[si].setMatrixAt(k, this.m4);
    }
    for (const t of this.tiers) for (let si = 0; si < SHAPES.length; si++) {
      t.surface[si].instanceMatrix.needsUpdate = true;
      t.frame[si].instanceMatrix.needsUpdate = true;
    }
    this.girders.count = ng; this.pillars.count = np; this.footings.count = nf;
    for (const m of [this.girders, this.pillars, this.footings]) m.instanceMatrix.needsUpdate = true;
    this.capacity = this.belts.length;
  }

  update(sim: Sim, time: number, alpha: number, view: { x0: number; y0: number; x1: number; y1: number }) {
    if (sim.structVersion !== this.version) {
      this.version = sim.structVersion;
      this.rebuild(sim);
    }
    // Band-Textur läuft mit der Geschwindigkeit der Stufe
    this.tiers.forEach((t, i) => { t.tex.offset.x = t.texCurve.offset.x = -((time * BELT_TIERS[i].speed) % 1); });

    // Bananen auf den Bändern
    const counts = new Array(this.stageMeshes.length).fill(0);
    const c = Math.cos, sn = Math.sin;
    for (const b of this.belts) {
      if (!b.items.length || b.x < view.x0 || b.x > view.x1 || b.y < view.y0 || b.y > view.y1) continue;
      const rot = -b.dir * Math.PI / 2;
      const cr = c(rot), sr = sn(rot);
      const lanes = BELT_TIERS[b.tier].cap > 6;
      const step = Math.max(1, Math.ceil(b.items.length / 24)); // sehr volle Bänder: nur jede n-te Banane zeichnen (sieht gleich voll aus)
      for (let k = 0; k < b.items.length; k += step) {
        const it = b.items[k];
        const p = Math.max(0, Math.min(1, it.p - it.dp * (1 - alpha)));
        beltPath(b.curve, p, this.tmp);
        // Bei breiten Bändern zwei Spuren
        let lx = this.tmp.x, lz = this.tmp.z;
        if (lanes) { const off = (k % 2 ? 0.17 : -0.17); lx += -this.tmp.tz * off; lz += this.tmp.tx * off; }
        if (it.o) { lx += -this.tmp.tz * it.o; lz += this.tmp.tx * it.o; } // gleitet beim Einfädeln von der Seite herein
        // lokal -> Welt (Drehung um y)
        const wx = b.x + 0.5 + lx * cr + lz * sr;
        const wz = b.y + 0.5 - lx * sr + lz * cr;
        const yaw = Math.atan2(-this.tmp.tz, this.tmp.tx) + rot;
        const s = it.s;
        let mesh = this.stageMeshes[s];
        if (counts[s] >= this.stageCap[s]) {
          this.stageCap[s] *= 2;
          mesh = this.stageMeshes[s] = this.grow(mesh, this.stageCap[s]);
        }
        this.q.setFromAxisAngle(this.yAxis, yaw);
        const el = this.elev.get(b);
        this.v.set(wx, BELT_Y + (el ? el.a + (el.b - el.a) * p : 0), wz);
        this.m4.compose(this.v, this.q, this.s);
        mesh.setMatrixAt(counts[s]++, this.m4);
      }
    }
    // Bananen auf Teilern, Verbindern, Filtern und Kreuzungen (Rand -> Mitte -> Rand)
    for (const b of this.nodes) {
      if (b.x < view.x0 || b.x > view.x1 || b.y < view.y0 || b.y > view.y1) continue;
      const cx = b.x + 0.5, cz = b.y + 0.5;
      for (let li = 0; li < 8; li++) {
        const lane = b.lanes[li];
        if (!lane || !lane.length) continue;
        const inLane = li < 4;
        const side = li % 4;
        const moveDir = inLane ? (side + 2) % 4 : side;
        const yaw = -moveDir * Math.PI / 2;
        for (const it of lane) {
          const p = Math.max(0, Math.min(1, it.p - it.dp * 2 * (1 - alpha)));
          // Einfahrt: vom Rand der Seite zur Mitte · Ausfahrt: von der Mitte zum Rand
          const f = inLane ? 0.5 * (1 - p) : 0.5 * p;
          const wx = cx + DX[side] * f, wz = cz + DY[side] * f;
          const s = it.s;
          let mesh = this.stageMeshes[s];
          if (counts[s] >= this.stageCap[s]) {
            this.stageCap[s] *= 2;
            mesh = this.stageMeshes[s] = this.grow(mesh, this.stageCap[s]);
          }
          this.q.setFromAxisAngle(this.yAxis, yaw);
          this.v.set(wx, NODE_Y, wz);
          this.m4.compose(this.v, this.q, this.s);
          mesh.setMatrixAt(counts[s]++, this.m4);
        }
      }
    }
    this.stageMeshes.forEach((m, i) => {
      m.count = counts[i];
      m.instanceMatrix.needsUpdate = true;
    });
  }

  setShadows(on: boolean) {
    for (const t of this.tiers) t.frame.forEach((f) => { f.castShadow = on; });
  }

  get count() { return this.capacity; }
}
