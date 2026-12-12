/*
 * Das Fabrikgelände: Asphalt mit Fahrspuren und Markierungen, Ziegelmauer, Dschungel dahinter,
 * Flutlichtmasten, Hütten, kleine Arbeiter und Gabelstapler, die herumfahren.
 * Alles instanziert – kostet kaum Leistung.
 */
import * as THREE from 'three';
import { MAP_W, MAP_H, PILE_CY } from '../sim/defs';
import { canvasTexture } from './assets';
import { VISUAL as V } from './visualConfig';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ---- Fahrzeuge aus Einzelteilen (Karosserie, Kabine, Räder …) zu einer Form mit Vertex-Farben verschmolzen.
// Vorwärts ist +z, Boden bei y = 0, 1 Einheit = 1 Feld.
function part(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const c = new THREE.Color(color), n = g.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  const out = g.index ? g.toNonIndexed() : g;
  out.setAttribute('color', new THREE.BufferAttribute(new Float32Array(out.attributes.position.count * 3).map((_, i) => arr[i % 3]), 3));
  return out;
}
const bx = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => part(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const wheel = (r: number, w: number, x: number, y: number, z: number) => [
  part(new THREE.CylinderGeometry(r, r, w, 16).rotateZ(Math.PI / 2).translate(x, y, z), '#1c1d20'),
  part(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 12).rotateZ(Math.PI / 2).translate(x, y, z), '#aab2bb'),
];
function forkliftGeometry(): THREE.BufferGeometry {
  const P: THREE.BufferGeometry[] = [];
  P.push(bx(0.95, 0.38, 1.35, 0, 0.5, -0.05, '#f2701c'));            // Chassis
  P.push(bx(0.95, 0.5, 0.45, 0, 0.62, -0.62, '#2f3338'));            // Gegengewicht hinten
  P.push(bx(0.8, 0.12, 0.9, 0, 0.74, 0.1, '#f2701c'));               // Motorhaube
  P.push(bx(0.5, 0.08, 0.5, 0, 0.82, -0.2, '#1d1f22'));              // Sitz
  P.push(bx(0.5, 0.45, 0.08, 0, 1.0, -0.42, '#1d1f22'));             // Sitzlehne
  for (const sx of [-0.4, 0.4]) { P.push(bx(0.06, 0.95, 0.06, sx, 1.2, 0.3, '#2f3338')); P.push(bx(0.06, 0.95, 0.06, sx, 1.2, -0.5, '#2f3338')); }
  P.push(bx(0.95, 0.07, 0.9, 0, 1.7, -0.1, '#2f3338'));              // Schutzdach
  P.push(part(new THREE.SphereGeometry(0.07, 8, 6).translate(0, 1.8, -0.4), '#ffb020')); // Warnlicht
  P.push(bx(0.55, 0.06, 0.06, 0, 0.98, 0.42, '#1d1f22'));            // Lenkrad
  for (const sx of [-0.28, 0.28]) P.push(bx(0.1, 2.0, 0.1, sx, 1.0, 0.82, '#3c4148')); // Hubmast
  P.push(bx(0.8, 0.08, 0.1, 0, 1.95, 0.82, '#3c4148'));
  P.push(bx(0.8, 0.3, 0.08, 0, 0.55, 0.9, '#f2c230'));              // Gabelträger
  for (const sx of [-0.25, 0.25]) P.push(bx(0.1, 0.06, 1.0, sx, 0.2, 1.35, '#c2c8cf')); // Gabelzinken
  for (const sx of [-0.25, 0.25]) P.push(bx(0.1, 0.55, 0.07, sx, 0.46, 0.88, '#c2c8cf'));
  for (const sx of [-0.52, 0.52]) { P.push(...wheel(0.26, 0.2, sx, 0.26, 0.5)); P.push(...wheel(0.2, 0.18, sx, 0.2, -0.5)); }
  return mergeGeometries(P)!;
}
function truckGeometry(): THREE.BufferGeometry {
  const P: THREE.BufferGeometry[] = [];
  P.push(bx(1.3, 0.25, 5.2, 0, 0.55, -0.2, '#2a2d31'));              // Rahmen
  P.push(bx(1.6, 1.45, 1.5, 0, 1.45, 2.05, '#d93a2b'));              // Fahrerhaus
  P.push(bx(1.62, 0.4, 1.3, 0, 2.05, 1.95, '#c0301f'));              // Dachhaube
  P.push(bx(1.4, 0.7, 0.06, 0, 1.75, 2.82, '#9fcfe8'));              // Frontscheibe
  for (const sx of [-0.81, 0.81]) P.push(bx(0.04, 0.6, 0.8, sx, 1.75, 2.2, '#9fcfe8')); // Seitenfenster
  P.push(bx(1.2, 0.5, 0.08, 0, 1.0, 2.82, '#26282c'));               // Kühlergrill
  P.push(bx(1.7, 0.2, 0.15, 0, 0.62, 2.85, '#c2c8cf'));              // Stoßstange
  for (const sx of [-0.55, 0.55]) P.push(bx(0.28, 0.16, 0.06, sx, 1.1, 2.84, '#fff2b0')); // Scheinwerfer
  P.push(bx(1.8, 2.1, 4.1, 0, 1.85, -0.9, '#eef0f2'));               // Ladekoffer
  P.push(bx(1.84, 0.28, 4.1, 0, 2.2, -0.9, '#f2c230'));              // gelber Streifen
  P.push(bx(1.84, 0.1, 4.1, 0, 2.95, -0.9, '#c8cdd2'));              // Dach
  P.push(bx(1.6, 1.9, 0.06, 0, 1.85, -2.97, '#b9bfc6'));             // Hecktür
  for (const z of [2.1, -1.4, -2.3]) for (const sx of [-0.78, 0.78]) P.push(...wheel(0.42, 0.3, sx, 0.42, z));
  return mergeGeometries(P)!;
}

export const WALL_H = 3.2;

const LAKE = { x: -44, z: 34, r: 17 };
function rng(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

// Asphalt mit Fahrspuren, Zebrastreifen und Absperrlinien als Decke über dem Boden
function markingsTexture() {
  const PX = 12; // Pixel pro Feld
  const W = MAP_W * PX, H = MAP_H * PX;
  const t = canvasTexture(W, H, (ctx) => {
    const r = rng(5);
    ctx.clearRect(0, 0, W, H);
    // Außenstraße als echter Asphalt-Ring (4–11 Felder vom Rand)
    {
      const m0 = 4 * PX, rw = 7 * PX;
      ctx.fillStyle = 'rgba(54,57,63,0.96)';
      ctx.fillRect(m0, m0, W - m0 * 2, H - m0 * 2);
      ctx.clearRect(m0 + rw, m0 + rw, W - (m0 + rw) * 2, H - (m0 + rw) * 2);
      // Zufahrt vom Ring zum Tor in der Südmauer
      ctx.fillRect((MAP_W / 2 - 3) * PX, H - m0 - 2, 7 * PX, m0 + 2);
      for (let i = 0; i < 26000; i++) { // Körnung
        const x = r() * W, y = r() * H;
        const inBand = x > m0 && y > m0 && x < W - m0 && y < H - m0 && !(x > m0 + rw && y > m0 + rw && x < W - m0 - rw && y < H - m0 - rw);
        if (!inBand) continue;
        const c = 60 + r() * 40; ctx.fillStyle = `rgba(${c},${c},${c + 4},0.5)`; ctx.fillRect(x, y, 2, 2);
      }
    }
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
    void zebra; // echte Zebrastreifen gibt es jetzt an den Ampelkreuzungen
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

// ---- Ampeln: Gruppe 0 = Zufahrtsstraßen der Stände, Gruppe 1 = Außenstraße (Ring)
export const LIGHT_CYCLE = 14;
/** 0 = rot, 1 = gelb, 2 = grün */
export function lightState(time: number, group: 0 | 1): 0 | 1 | 2 {
  const t = (time + (group ? LIGHT_CYCLE / 2 : 0)) % LIGHT_CYCLE;
  return t < 5.5 ? 2 : t < 6.5 ? 1 : 0;
}
export interface Crossing { x: number; z: number; ux: number; uz: number }

// Mittellinie der Außenstraße (Felder vom Rand)
export const RING_C = 7.5;
/** Weg auf der Außenstraße von a nach b (beide auf der Mittellinie), kürzere Richtung, mit Ecken */
export function ringWay(ax: number, az: number, bx: number, bz: number): [number, number][] {
  const L = RING_C, R = MAP_W - RING_C, T = RING_C, B = MAP_H - RING_C;
  const w = R - L, h = B - T, per = 2 * (w + h);
  // Position auf dem Umfang (im Uhrzeigersinn ab oben links)
  const pos = (x: number, z: number) => {
    x = Math.max(L, Math.min(R, x)); z = Math.max(T, Math.min(B, z));
    const d = [z - T, R - x, B - z, x - L], s = d.indexOf(Math.min(...d));
    return s === 0 ? x - L : s === 1 ? w + (z - T) : s === 2 ? w + h + (R - x) : 2 * w + h + (B - z);
  };
  const corners: [number, number, number][] = [[0, L, T], [w, R, T], [w + h, R, B], [2 * w + h, L, B]];
  const pa = pos(ax, az), pb = pos(bx, bz);
  const fwd = (pb - pa + per) % per, cw = fwd <= per / 2;
  const out: [number, number][] = [[ax, az]];
  const dist = cw ? fwd : per - fwd;
  const cs = corners.map(([p, x, z]) => ({ x, z, d: cw ? (p - pa + per) % per : (pa - p + per) % per })).filter((c) => c.d > 0.01 && c.d < dist).sort((a, b) => a.d - b.d);
  for (const c of cs) out.push([c.x, c.z]);
  out.push([bx, bz]);
  return out;
}

interface Agent { x: number; z: number; tx: number; tz: number; speed: number; phase: number; kind: 0 | 1 | 2; dir: number; trip?: number; wait?: number }
// Tor in der Südmauer: Lastwagen fahren hier hinaus in die Welt und kommen wieder zurück
const GATE_X = MAP_W / 2, GATE_HALF = 7;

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
  private readonly NT = V.props.trucks;
  private readonly NB = V.props.birds;
  private winMat = new THREE.MeshStandardMaterial({ color: '#d8c9a0', emissive: '#ffcf70', emissiveIntensity: 0.12, roughness: 0.3 });
  private coneMat: THREE.MeshBasicMaterial | null = null;
  private poolMat: THREE.MeshBasicMaterial | null = null;
  private lampMat = new THREE.MeshStandardMaterial({ color: '#fff6dc', emissive: '#ffe2a0', emissiveIntensity: 0.4 });
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);
  private up = new THREE.Vector3(0, 1, 0);
  private rand = rng(99);
  private readonly NW = V.props.workers;
  private readonly NF = V.props.forklifts;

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
      [MAP_W / 2, -0.5, MAP_W + 2, 1],
      // Südmauer mit Toröffnung für die Lastwagen
      [(GATE_X - GATE_HALF - 1) / 2, MAP_H + 0.5, GATE_X - GATE_HALF + 1, 1], [(GATE_X + GATE_HALF + MAP_W + 1) / 2, MAP_H + 0.5, MAP_W + 1 - GATE_X - GATE_HALF, 1],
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
    // Satteldach: dreieckiges Prisma, First entlang x, Unterkante bei y = 0
    const tri = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)]);
    const roofGeo = new THREE.ExtrudeGeometry(tri, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(Math.PI / 2);
    const roofs = new THREE.InstancedMesh(roofGeo, new THREE.MeshStandardMaterial({ color: '#8a3b2c', roughness: 0.75, metalness: 0.05 }), 40);
    const doors = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 1.55, 0.08), new THREE.MeshStandardMaterial({ color: '#3a2b20', roughness: 0.8 }), 40);
    huts.castShadow = roofs.castShadow = true;
    let n = 0;
    // Beleuchtete Fenster an den Hütten (leuchten bei Dämmerung)
    const wins = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.75, 0.55), this.winMat, 160);
    let wn = 0;
    const col = new THREE.Color();
    const hutCols = ['#caa66f', '#b88a55', '#8a97a6', '#c4553a', '#4a7a9a', '#d8c9a8'];
    const place = (x: number, z: number, w: number, d: number, h: number, ry: number) => {
      if (z > MAP_H / 2 && Math.abs(x - GATE_X) < GATE_HALF + 4 + w / 2) return; // Torzufahrt frei lassen
      this.q.setFromAxisAngle(this.up, ry);
      this.m4.compose(this.v.set(x, h / 2, z), this.q, this.s.set(w, h, d)); huts.setMatrixAt(n, this.m4);
      // Satteldach etwas überstehend (First entlang der langen Seite), Tür zur Hallenmitte hin
      const lat = x < 10 || x > MAP_W - 10;
      const longX = w >= d;
      this.q.setFromAxisAngle(this.up, longX ? 0 : Math.PI / 2);
      this.m4.compose(this.v.set(x, h, z), this.q, this.s.set((longX ? w : d) + 0.4, Math.min(w, d) * 0.45, (longX ? d : w) + 0.5)); roofs.setMatrixAt(n, this.m4);
      this.q.setFromAxisAngle(this.up, lat ? Math.PI / 2 : 0);
      const dfx = lat ? (x < MAP_W / 2 ? 1 : -1) : 0, dfz = lat ? 0 : (z < MAP_H / 2 ? 1 : -1);
      this.m4.compose(this.v.set(x + dfx * (w / 2 + 0.03), 0.78, z + dfz * (d / 2 + 0.03)), this.q, this.s.set(1, 1, 1)); doors.setMatrixAt(n, this.m4);
      this.q.setFromAxisAngle(this.up, ry);
      huts.setColorAt(n, col.set(hutCols[Math.floor(r() * hutCols.length)]));
      // Fenster zur Anlagenmitte hin
      const lateral = x < 10 || x > MAP_W - 10;
      const fx = lateral ? (x < MAP_W / 2 ? 1 : -1) : 0, fz = lateral ? 0 : (z < MAP_H / 2 ? 1 : -1);
      const half = lateral ? w / 2 : d / 2, wry = lateral ? (fx > 0 ? Math.PI / 2 : -Math.PI / 2) : (fz > 0 ? 0 : Math.PI);
      for (const off of [-1.2, 1.2]) {
        if (wn >= 160) break;
        this.q.setFromAxisAngle(this.up, wry);
        this.m4.compose(this.v.set(x + fx * (half + 0.02) + (lateral ? 0 : off), h * 0.55, z + fz * (half + 0.02) + (lateral ? off : 0)), this.q, this.s.set(1, 1, 1));
        wins.setMatrixAt(wn++, this.m4);
      }
      n++;
    };
    // Hütten stehen am Gehweg zwischen Mauer und Außenstraße (nicht auf der Fahrbahn)
    for (let x = 22; x < MAP_W - 16; x += 40 + r() * 22) {
      const d1 = 2.2 + r() * 1.2, d2 = 2.2 + r() * 1.2;
      place(x, 0.3 + d1 / 2, 3 + r() * 3, d1, 2.2 + r() * 0.8, 0); place(x + r() * 4, MAP_H - 0.3 - d2 / 2, 3 + r() * 3, d2, 2.2 + r() * 0.8, 0);
    }
    for (let z = 34; z < MAP_H - 24; z += 44 + r() * 20) {
      const w1 = 2.2 + r() * 1.2, w2 = 2.2 + r() * 1.2;
      place(0.3 + w1 / 2, z, w1, 3 + r() * 3, 2.2 + r() * 0.8, 0); place(MAP_W - 0.3 - w2 / 2, z, w2, 3 + r() * 3, 2.2 + r() * 0.8, 0);
    }
    huts.count = roofs.count = doors.count = n;
    doors.castShadow = false;
    wins.count = wn;
    this.group.add(huts, roofs, doors, wins);

    // Flutlichtmasten
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.18, 12, 8);
    const headGeo = new THREE.BoxGeometry(1.8, 0.7, 0.5);
    const masts: [number, number][] = [];
    for (const x of [3, MAP_W / 2, MAP_W - 3]) for (const z of [3, MAP_H - 3]) masts.push([x === MAP_W / 2 && z > 10 ? x + GATE_HALF + 6 : x, z]);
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
    // Sichtbare Lichtkegel und Lichtpfützen der Flutlichter (bei Dämmerung und Nacht)
    if (V.props.lightCones) {
      const grad = canvasTexture(4, 128, (ctx) => { const g = ctx.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#000000'); ctx.fillStyle = g; ctx.fillRect(0, 0, 4, 128); }, false);
      const pool = canvasTexture(128, 128, (ctx) => { const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#000000'); ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128); }, false);
      this.coneMat = new THREE.MeshBasicMaterial({ color: '#ffe2a8', alphaMap: grad, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      this.poolMat = new THREE.MeshBasicMaterial({ color: '#ffd890', alphaMap: pool, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const cones = new THREE.InstancedMesh(new THREE.ConeGeometry(6.5, 12, 28, 1, true).translate(0, -6, 0), this.coneMat, masts.length);
      const pools = new THREE.InstancedMesh(new THREE.CircleGeometry(6.5, 32).rotateX(-Math.PI / 2), this.poolMat, masts.length);
      masts.forEach(([x, z], i) => {
        this.m4.compose(this.v.set(x, 12, z), new THREE.Quaternion(), this.s.set(1, 1, 1)); cones.setMatrixAt(i, this.m4);
        this.m4.compose(this.v.set(x, 0.04, z), new THREE.Quaternion(), this.s.set(1, 1, 1)); pools.setMatrixAt(i, this.m4);
      });
      cones.frustumCulled = pools.frustumCulled = false; cones.renderOrder = pools.renderOrder = 7;
      this.group.add(cones, pools);
    }

    // Dschungel hinter der Mauer: Palmen und Büsche
    // Tropischer Boden: Gras, Erde und Laub in großen Flecken
    const grass = canvasTexture(512, 512, (ctx) => {
      const gr = rng(77);
      ctx.fillStyle = '#4f6e2e'; ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 260; i++) {
        const x = gr() * 512, y = gr() * 512, rad = 10 + gr() * 46, k = gr();
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
        const c = k < 0.45 ? '70,110,40' : k < 0.75 ? '48,86,36' : k < 0.9 ? '108,92,52' : '150,130,60';
        g.addColorStop(0, `rgba(${c},0.55)`); g.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      for (let i = 0; i < 9000; i++) { const v = 40 + gr() * 80; ctx.fillStyle = `rgba(${v * 0.6},${v + 30},${v * 0.4},0.35)`; ctx.fillRect(gr() * 512, gr() * 512, 1.5, 3); }
    });
    grass.repeat.set(60, 60);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: grass, roughness: 1 }));
    ground.position.set(MAP_W / 2, -0.06, MAP_H / 2);
    this.group.add(ground);
    const NP = V.props.trees;
    const trunkGeo = new THREE.CylinderGeometry(0.3, 0.5, 1, 8).translate(0, 0.5, 0);
    const FR = 7;
    const crownGeo = new THREE.BoxGeometry(3.2, 0.22, 1.25).translate(1.6, 0, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: '#6b4f33', roughness: 0.9 }), NP);
    const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }), NP * FR);
    let cn = 0;
    for (let i = 0; i < NP; i++) {
      // Ring außerhalb der Mauer, nach außen dichter
      let x = 0, z = 0;
      for (let tries = 0; tries < 20; tries++) {
        x = r() < 0.5 ? -10 - r() * 100 : MAP_W + 10 + r() * 100;
        z = -100 + r() * (MAP_H + 200);
        if (r() < 0.4) { x = -40 + r() * (MAP_W + 80); z = r() < 0.5 ? -8 - r() * 100 : MAP_H + 8 + r() * 100; }
        if ((x < -4 || x > MAP_W + 4 || z < -4 || z > MAP_H + 4) && !(z > MAP_H && Math.abs(x - GATE_X) < 14) && Math.hypot(x - LAKE.x, (z - LAKE.z) / 0.7) > LAKE.r + 3) break; // nicht auf die Zufahrtsstraße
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
    trunks.castShadow = crowns.castShadow = false;
    this.group.add(trunks, crowns);

    // Bewuchs und Felsen rund um die Anlage, dazu ein kleiner See mit Schilf
    const outside = (x: number, z: number) => (x < -5 || x > MAP_W + 5 || z < -5 || z > MAP_H + 5) && !(z > MAP_H && Math.abs(x - GATE_X) < 12) && Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r + 4;
    const spot = (): [number, number] => {
      for (let k = 0; k < 40; k++) {
        const x = -110 + r() * (MAP_W + 220), z = -110 + r() * (MAP_H + 220);
        if (outside(x, z)) return [x, z];
      }
      return [-20, -20];
    };
    const NB = 380, NR = 110, NF = 900;
    const bushes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), NB);
    const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0).translate(0, 0.35, 0), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), NR);
    const flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 6, 4).translate(0, 0.35, 0), new THREE.MeshStandardMaterial({ roughness: 0.8 }), NF);
    for (let i = 0; i < NB; i++) { const [x, z] = spot(); const sc = 0.8 + r() * 1.6; this.q.setFromEuler(new THREE.Euler(0, r() * 6, 0)); this.m4.compose(this.v.set(x, 0, z), this.q, this.s.set(sc * 1.3, sc * (0.7 + r() * 0.5), sc * 1.3)); bushes.setMatrixAt(i, this.m4); bushes.setColorAt(i, col.setHSL(0.25 + r() * 0.08, 0.5, 0.18 + r() * 0.1)); }
    for (let i = 0; i < NR; i++) { const [x, z] = spot(); const sc = 0.6 + r() * 2.2; this.q.setFromEuler(new THREE.Euler(r() * 3, r() * 6, r() * 3)); this.m4.compose(this.v.set(x, 0, z), this.q, this.s.set(sc * 1.2, sc * 0.8, sc)); rocks.setMatrixAt(i, this.m4); rocks.setColorAt(i, col.setHSL(0.1, 0.06, 0.34 + r() * 0.16)); }
    const fcol = ['#ffd21f', '#ffffff', '#ff6b6b', '#ff9ad5', '#ffe9a0'];
    for (let i = 0; i < NF; i++) { const [cx0, cz0] = spot(); for (let k = 0; k < 1; k++) { this.q.identity(); this.m4.compose(this.v.set(cx0 + (r() - 0.5) * 3, 0, cz0 + (r() - 0.5) * 3), this.q, this.s.set(1, 0.6 + r() * 0.6, 1)); flowers.setMatrixAt(i, this.m4); flowers.setColorAt(i, col.set(fcol[Math.floor(r() * fcol.length)])); } }
    bushes.castShadow = rocks.castShadow = true; bushes.frustumCulled = rocks.frustumCulled = flowers.frustumCulled = false;
    this.group.add(bushes, rocks, flowers);
    // See
    const lakeMat = new THREE.MeshStandardMaterial({ color: '#2f8fb8', roughness: 0.12, metalness: 0.25, emissive: '#0a3550', emissiveIntensity: 0.35 });
    const lake = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r, 40).rotateX(-Math.PI / 2).scale(1, 1, 0.7), lakeMat);
    lake.position.set(LAKE.x, -0.03, LAKE.z);
    const shore = new THREE.Mesh(new THREE.RingGeometry(LAKE.r * 0.98, LAKE.r * 1.12, 40).rotateX(-Math.PI / 2).scale(1, 1, 0.7), new THREE.MeshStandardMaterial({ color: '#b9a36a', roughness: 1 }));
    shore.position.set(LAKE.x, -0.04, LAKE.z);
    const reedGeo = new THREE.CylinderGeometry(0.03, 0.05, 1.6, 4).translate(0, 0.8, 0);
    const reeds = new THREE.InstancedMesh(reedGeo, new THREE.MeshStandardMaterial({ color: '#5f8a3a', roughness: 0.9 }), 120);
    for (let i = 0; i < 120; i++) { const a = r() * Math.PI * 2, rr = LAKE.r * (1.0 + r() * 0.16); this.q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3)); this.m4.compose(this.v.set(LAKE.x + Math.cos(a) * rr, 0, LAKE.z + Math.sin(a) * rr * 0.7), this.q, this.s.set(1, 0.6 + r() * 0.9, 1)); reeds.setMatrixAt(i, this.m4); }
    reeds.frustumCulled = false;
    this.group.add(lake, shore, reeds);

    // Arbeiter und Gabelstapler
    const bodyGeo = new THREE.CapsuleGeometry(0.13, 0.34, 3, 6).translate(0, 0.45, 0);
    const headGeo2 = new THREE.SphereGeometry(0.115, 8, 6).translate(0, 0.9, 0);
    this.workerBody = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ color: '#ff8a1f', roughness: 0.7 }), this.NW);
    this.workerHead = new THREE.InstancedMesh(headGeo2, new THREE.MeshStandardMaterial({ color: '#ffd21f', roughness: 0.5 }), this.NW);
    const vcMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15 });
    this.forkBody = new THREE.InstancedMesh(forkliftGeometry(), vcMat(), this.NF);
    this.forkMast = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 1.7, 0.14).translate(0, 0.9, 0.85), new THREE.MeshStandardMaterial({ color: '#2d3036', roughness: 0.5, metalness: 0.5 }), this.NF);
    this.forkCab = new THREE.InstancedMesh(new THREE.BoxGeometry(0.8, 0.9, 0.12).translate(0, 1.25, -0.3), new THREE.MeshStandardMaterial({ color: '#2d3036', roughness: 0.6 }), this.NF);
    // Lastwagen mit Ladefläche, fahren die Fahrbahn rund um die Anlage ab
    this.truckCab = new THREE.InstancedMesh(truckGeometry(), vcMat(), this.NT + 16);
    this.truckBox = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 1.9, 4.2).translate(0, 1.25, -0.3), new THREE.MeshStandardMaterial({ color: '#e9ecef', roughness: 0.6 }), this.NT + 16);
    // Vögel kreisen über dem Berg
    this.birds = new THREE.InstancedMesh(new THREE.BoxGeometry(1.0, 0.04, 0.22), new THREE.MeshStandardMaterial({ color: '#3a3330', roughness: 0.9 }), this.NB);
    for (const m of [this.workerBody, this.workerHead, this.forkBody, this.forkMast, this.forkCab, this.truckCab, this.truckBox, this.birds]) { m.castShadow = m !== this.birds; m.frustumCulled = false; this.group.add(m); }
    for (let i = 0; i < this.NW + this.NF + this.NT; i++) {
      const kind: 0 | 1 | 2 = i < this.NW ? 0 : i < this.NW + this.NF ? 1 : 2;
      const a: Agent = { x: 0, z: 0, tx: 0, tz: 0, speed: kind === 2 ? 4.2 : kind ? 2.6 : 1.1, phase: r() * 10, kind, dir: 0 };
      this.pickStart(a); this.pickTarget(a);
      this.agents.push(a);
    }
  }

  // Wege liegen auf der Fahrbahn rund um die Anlage (Streifen 3–10 Felder vom Rand)
  // Gesperrt: Bananenhaufen oder Gebäude (wird von der Welt gesetzt) – dort fährt und läuft niemand
  blocked: (x: number, z: number) => boolean = () => false;
  /** Ampelkreuzungen (von der Welt gesetzt) */
  crossings: Crossing[] = [];
  private time = 0;
  /** Steht vor mir (Fahrtrichtung dir) eine rote Ampel? ring = ich fahre auf der Außenstraße */
  private redAhead(x: number, z: number, dir: number, ring: boolean): boolean {
    if (!this.crossings.length) return false;
    const hx = Math.sin(dir), hz = Math.cos(dir);
    for (const c of this.crossings) {
      const dx = c.x - x, dz = c.z - z, d = Math.hypot(dx, dz);
      if (d < 2.6 || d > 5.2) continue;
      if ((dx * hx + dz * hz) / d < 0.8) continue;
      // Fahre ich entlang der Zufahrt (parallel zu u) oder quer (Ring)?
      const along = Math.abs(hx * c.ux + hz * c.uz) > 0.7;
      if (along === ring) continue;
      if (lightState(this.time, ring ? 1 : 0) !== 2) return true;
    }
    return false;
  }
  private free(x: number, z: number, r: number) {
    for (const [ox, oz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (this.blocked(x + ox, z + oz)) return false;
    return true;
  }
  private pickStart(a: Agent) {
    for (let k = 0; k < 20; k++) {
      const p = this.randomRoadPoint();
      if (this.free(p[0], p[1], a.kind === 2 ? 3 : 1.5)) { a.x = p[0]; a.z = p[1]; return; }
    }
    a.x = -50; a.z = -50; a.tx = a.x; a.tz = a.z; // kein Platz: unsichtbar parken
  }
  private randomRoadPoint(): [number, number] {
    const r = this.rand, band = 7 + r() * 3;
    const side = Math.floor(r() * 4);
    if (side === 0) return [8 + r() * (MAP_W - 16), band];
    if (side === 1) return [8 + r() * (MAP_W - 16), MAP_H - band];
    if (side === 2) return [band, 8 + r() * (MAP_H - 16)];
    return [MAP_W - band, 8 + r() * (MAP_H - 16)];
  }
  private pickTarget(a: Agent) {
    // Immer parallel zur nächsten Hallenwand fahren – so bleiben alle auf der Fahrbahn am Rand
    const r = this.rand;
    const len = a.kind === 2 ? 50 + r() * 60 : a.kind ? 30 + r() * 50 : 6 + r() * 16;
    const dx = Math.min(a.x, MAP_W - a.x), dz = Math.min(a.z, MAP_H - a.z);
    if (dz <= dx) { a.tz = a.z; a.tx = Math.max(8, Math.min(MAP_W - 8, a.x + (r() < 0.5 ? -len : len))); }
    else { a.tx = a.x; a.tz = Math.max(8, Math.min(MAP_H - 8, a.z + (r() < 0.5 ? -len : len))); }
  }

  /** Tag/Nacht: Flutlichter gehen nachts an */
  setNight(night: number) {
    this.lampMat.emissiveIntensity = 0.4 + night * 3.5;
    this.winMat.emissiveIntensity = 0.12 + night * 2.4;
    // Lichtkegel erst ab der Dämmerung sichtbar
    const k = Math.max(0, night - 0.15);
    if (this.coneMat) this.coneMat.opacity = k * 0.42;
    if (this.poolMat) this.poolMat.opacity = k * 0.5;
  }

  // ---------------------------------------------------------------- Abholung am Verkaufsstand
  private pickups: { x: number; z: number; path: [number, number][]; k: number; ph: number; w: number; dir: number }[] = [];
  /** Ein LKW kommt durch das Tor, fährt über die Südspur zum Stand (x, z = Südkante), lädt kurz und fährt denselben Weg zurück */
  callTruck(x: number, z: number, route?: [number, number][] | null) {
    if (this.pickups.length >= 14) return;
    if (route && route.length > 1) {
      // Straße vom Stand zur Außenstraße (Mittelfelder) → umgedreht; davor: durchs Tor herein und über die Außenstraße bis zur Einmündung
      const pts: [number, number][] = route.map(([rx, ry]) => [rx + 0.5, ry + 0.5] as [number, number]).reverse();
      const gx = Math.floor(MAP_W / 2) + 0.5;
      const path: [number, number][] = [[gx, MAP_H + 14], ...ringWay(gx, MAP_H - RING_C, pts[0][0], pts[0][1])];
      for (let k = 0; k < pts.length; k++) {
        const p = pts[k], a = pts[k - 1], b = pts[k + 1];
        if (!a || !b || (a[0] - p[0]) * (b[1] - p[1]) - (a[1] - p[1]) * (b[0] - p[0]) !== 0) path.push(p);
      }
      this.pickups.push({ x: path[0][0], z: path[0][1], path, k: 1, ph: 0, w: 0, dir: Math.PI });
      return;
    }
    const gx = Math.floor(MAP_W / 2) + 0.5, lane = MAP_H - 5.5, tz = Math.min(lane, z + 2.5); // fährt auf der Zufahrtsstraße (Mitte der 3 Felder)
    const path: [number, number][] = [[gx, MAP_H + 14], [gx, lane], [x, lane], [x, tz]];
    this.pickups.push({ x: gx, z: MAP_H + 14, path, k: 1, ph: 0, w: 0, dir: Math.PI });
  }
  private stepPickups(dt: number) {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (p.ph === 1) { p.w -= dt; if (p.w <= 0) { p.ph = 2; p.path.reverse(); p.k = 1; } }
      else {
        const [tx, tz] = p.path[p.k];
        const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
        const v = (p.ph === 0 ? 6 : 7) * dt;
        const blocked = p.ph === 0 && p.k === p.path.length - 1 && this.blocked(p.x + Math.sin(p.dir) * 3.5, p.z + Math.cos(p.dir) * 3.5);
        if (d > 0.05) p.dir = Math.atan2(dx, dz);
        if (!blocked && (this.redAhead(p.x, p.z, p.dir, false) || this.redAhead(p.x, p.z, p.dir, true))) { /* wartet an der Ampel */ }
        else if (blocked) { p.ph = 1; p.w = 1.6; }
        else if (d <= v) {
          p.x = tx; p.z = tz;
          if (p.k === p.path.length - 1) { if (p.ph === 0) { p.ph = 1; p.w = 1.6; } else { this.pickups.splice(i, 1); continue; } }
          else p.k++;
        } else { p.x += dx / d * v; p.z += dz / d * v; }
      }
      this.q.setFromAxisAngle(this.up, p.dir);
      this.m4.compose(this.v.set(p.x, 0, p.z), this.q, this.s.set(1, 1, 1));
      this.truckCab.setMatrixAt(this.tk, this.m4); this.truckBox.setMatrixAt(this.tk, this.m4); this.tk++;
    }
  }

  // ---------------------------------------------------------------- Auslieferung durch das Tor
  private tk = 0;
  private drawTruck(a: Agent) {
    if (a.wait && a.wait > 0) return; // gerade draußen in der Welt unterwegs
    this.q.setFromAxisAngle(this.up, a.dir);
    this.m4.compose(this.v.set(a.x, 0, a.z), this.q, this.s.set(1, 1, 1));
    this.truckCab.setMatrixAt(this.tk, this.m4); this.truckBox.setMatrixAt(this.tk, this.m4); this.tk++;
  }
  private drive(a: Agent, tx: number, tz: number, dt: number): boolean {
    const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
    if (d < 0.3) { a.x = tx; a.z = tz; return true; }
    const step = Math.min(d, a.speed * dt);
    a.x += dx / d * step; a.z += dz / d * step; a.dir = Math.atan2(dx, dz);
    return false;
  }
  /** Fahrt durch das Tor: 1 zur Torzufahrt · 2 hinaus · 3 draußen · 4 zurück herein. true = Fahrt läuft */
  private tripStep(a: Agent, dt: number): boolean {
    const OUT = GATE_X + 2.2, IN = GATE_X - 2.2, ROAD = MAP_H - 8.5, FAR = MAP_H + 190;
    if (!a.trip) {
      // Lastwagen auf der Südstraße in der Nähe des Tors: ab und zu hinaus zur Auslieferung
      if (a.z > MAP_H - 12 && Math.abs(a.x - GATE_X) < 30 && this.rand() < dt * 0.25) a.trip = 1;
      else return false;
    }
    if (a.trip === 1) { if (this.drive(a, OUT, ROAD, dt)) a.trip = 2; }
    else if (a.trip === 2) { a.speed = 7; if (this.drive(a, OUT, FAR, dt)) { a.trip = 3; a.wait = 15 + this.rand() * 25; } }
    else if (a.trip === 3) { a.wait! -= dt; if (a.wait! <= 0) { a.wait = 0; a.x = IN; a.z = FAR; a.trip = 4; } }
    else if (a.trip === 4) { if (this.drive(a, IN, ROAD, dt)) { a.trip = 0; a.speed = 4.2; a.tz = a.z; a.tx = Math.max(8, Math.min(MAP_W - 8, a.x + (this.rand() < 0.5 ? -60 : 60))); } }
    return true;
  }

  update(dt: number, time: number) {
    this.time = time;
    let w = 0, f = 0, tk = 0;
    for (const a of this.agents) {
      const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
      if (a.x < 0) { if (this.rand() < dt) { this.pickStart(a); this.pickTarget(a); } continue; }
      if (a.kind === 2 && this.tripStep(a, dt)) { this.drawTruck(a); continue; }
      if (d < 0.4) { if (this.rand() < 0.3) this.pickStart(a); this.pickTarget(a); }
      else {
        if (a.kind && this.redAhead(a.x, a.z, Math.atan2(dx, dz), true)) { a.dir = Math.atan2(dx, dz); }
        else {
        const step = a.speed * dt, nx = a.x + dx / d * step, nz = a.z + dz / d * step;
        // Vorausschauen: steht vorne Bananenhaufen oder ein Gebäude, wird umgedreht
        const look = a.kind === 2 ? 3.2 : a.kind ? 1.6 : 0.6;
        if (this.blocked(nx + dx / d * look, nz + dz / d * look) || this.blocked(nx, nz)) {
          a.tx = a.x - (a.tx - a.x); a.tz = a.z - (a.tz - a.z);
          a.tx = Math.max(6, Math.min(MAP_W - 6, a.tx)); a.tz = Math.max(6, Math.min(MAP_H - 6, a.tz));
          if (this.blocked(a.x, a.z)) { this.pickStart(a); this.pickTarget(a); }
        } else { a.x = nx; a.z = nz; a.dir = Math.atan2(dx, dz); }
        }
      }
      this.q.setFromAxisAngle(this.up, a.dir);
      if (a.kind === 0) {
        const bob = Math.abs(Math.sin(time * 7 + a.phase)) * 0.05;
        this.m4.compose(this.v.set(a.x, bob, a.z), this.q, this.s.set(1, 1, 1));
        this.workerBody.setMatrixAt(w, this.m4); this.workerHead.setMatrixAt(w, this.m4); w++;
      } else if (a.kind === 2) {
        this.drawTruck(a);
      } else {
        this.m4.compose(this.v.set(a.x, 0, a.z), this.q, this.s.set(1, 1, 1));
        this.forkBody.setMatrixAt(f, this.m4); this.forkMast.setMatrixAt(f, this.m4); this.forkCab.setMatrixAt(f, this.m4); f++;
      }
    }
    // Vögel: kreisen in Gruppen um den Berg und schlagen mit den Flügeln
    for (let i = 0; i < this.NB; i++) {
      const ang = time * (0.12 + (i % 4) * 0.02) * (i % 2 ? 1 : -1) + i * 1.7, rad = 26 + (i % 5) * 7, h = 20 + (i % 4) * 4 + Math.sin(time * 0.4 + i) * 1.5;
      const x = MAP_W / 2 + Math.cos(ang) * rad, z = PILE_CY + Math.sin(ang) * rad;
      this.q.setFromEuler(new THREE.Euler(0, -ang + (i % 2 ? 0 : Math.PI), Math.sin(time * 9 + i * 2) * 0.45, 'YXZ'));
      this.m4.compose(this.v.set(x, h, z), this.q, this.s.set(1, 1, 1));
      this.birds.setMatrixAt(i, this.m4);
    }
    this.birds.instanceMatrix.needsUpdate = true;
    for (const m of [this.workerBody, this.workerHead, this.forkBody, this.forkMast, this.forkCab, this.truckCab, this.truckBox]) m.instanceMatrix.needsUpdate = true;
    this.stepPickups(dt);
    for (const m of [this.truckCab, this.truckBox]) m.instanceMatrix.needsUpdate = true;
    this.truckCab.count = this.tk;
    this.truckBox.count = 0;
    this.tk = 0;
    void tk;
    this.workerBody.count = this.workerHead.count = w;
    this.forkBody.count = f;
    this.forkMast.count = this.forkCab.count = 0;
  }
}
void lowPoly;
