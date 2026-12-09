/*
 * 3D-Modelle aller Gebäude mit Animationen.
 * Lokales Koordinatensystem: Ausgang zeigt nach +x, Eingang ist bei −x,
 * Mittelpunkt der Grundfläche liegt im Ursprung.
 */
import * as THREE from 'three';
import { t } from '../i18n';
import { BUILDINGS, STAGES, BELT_TIERS, RESIZED, outputRows, inputRows } from '../sim/defs';
import { INGREDIENTS, RECIPES, ING_BASE, FUSION, AIRPORT } from '../sim/recipes';
import type { Status } from '../sim/sim';
import { bananaGeometry, gearGeometry, hazardTexture, dripTexture, labelTexture, canvasTexture, rbox, rboxCopy, paintTexture, brushedTexture, treadTexture, ventTexture } from './assets';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface ModelCtx {
  t: number;
  dt: number;
  status: Status;
  speed: number;
  fill: number;        // 0..1 Füllstand (Lager)
  target: { x: number; z: number } | null; // lokale Richtung zum Ziel (Sammler)
  filterStage: number;   // Filter: Bitmaske der Zustände
  outMask?: number;      // Teiler/Filter: aktive Ausgänge (1 vorne, 2 rechts, 4 links)
  tier?: number;         // Knoten: Band-Stufe
  prio?: boolean;
  air?: { phase: number; t: number };  // Flughafen: 0 Beladen · 1 Start · 2 unterwegs · 3 Landung
  burn?: number;         // Fusionsreaktor: Restbrenndauer des Kerns (0..1)
}

export interface Model {
  group: THREE.Group;
  detail: THREE.Group;
  lod: THREE.Mesh;
  lamp: THREE.Mesh;
  emitters: THREE.Object3D[];
  height: number;      // Höhe des Aufbaus (für Dachaufbauten)
  update: (c: ModelCtx) => void;
}

// ---------------------------------------------------------------- Materialien
const std = (color: string, rough = 0.6, metal = 0.1, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });

let M: Record<string, THREE.MeshStandardMaterial> | null = null;
function mats() {
  if (M) return M;
  const hz = hazardTexture();
  const pt = paintTexture();
  const br = brushedTexture();
  const paintM = (c: string, rough = 0.5, metal = 0.15) => std(c, rough, metal, { map: pt });
  M = {
    steel: std('#a7b0ba', 0.38, 0.75, { roughnessMap: br }),
    tread: std('#ffffff', 0.45, 0.55, { map: treadTexture() }),
    vent: std('#ffffff', 0.6, 0.4, { map: ventTexture() }),
    dark: std('#3f4650', 0.5, 0.5, { map: pt }),
    darker: std('#262a30', 0.7, 0.3),
    panel: paintM('#d5dbe2', 0.55, 0.15),
    panelBlue: paintM('#5b7fa6', 0.5, 0.25),
    yellow: paintM('#f2c230', 0.45, 0.15),
    orange: paintM('#ff8a1f', 0.45, 0.1),
    red: paintM('#d94040', 0.5, 0.1),
    green: paintM('#3fae4b', 0.5, 0.1),
    blue: paintM('#3a7bd5', 0.45, 0.2),
    purple: paintM('#7b3fe4', 0.4, 0.3),
    white: paintM('#f2f2f2', 0.6),
    black: std('#1a1c20', 0.8),
    rubber: std('#22252a', 0.9),
    blueMark: std('#2fb4ff', 0.4, 0.1, { emissive: '#0a6aa0', emissiveIntensity: 0.6 }),
    copper: std('#c87533', 0.3, 0.85),
    gold: std('#ffcf40', 0.22, 0.95),
    brick: std('#9b4a32', 0.9),
    wood: std('#9a6a3c', 0.8),
    cardboard: std('#c49a6c', 0.85),
    chocolate: std('#5a321b', 0.25, 0.05),
    caramel: std('#e08a28', 0.18, 0.1, { emissive: '#3a1800', emissiveIntensity: 0.4 }),
    pink: std('#f27aa8', 0.2),
    cream: std('#f6eecb', 0.6),
    glass: std('#a8d8ff', 0.05, 0.1, { transparent: true, opacity: 0.35 }),
    hazard: std('#ffffff', 0.6, 0.1, { map: hz }),
    banana: std('#ffffff', 0.55, 0, { vertexColors: true }),
    screen: std('#0b2a1a', 0.3, 0, { emissive: '#2bff88', emissiveIntensity: 0.7 }),
  };
  return M;
}

export const LAMP_MATS: Record<Status, THREE.MeshStandardMaterial> = {
  working: std('#3dff6a', 0.3, 0, { emissive: '#22ff55', emissiveIntensity: 1.6 }),
  idle: std('#ffd21f', 0.3, 0, { emissive: '#ffcc00', emissiveIntensity: 1.4 }),
  blocked: std('#ff3b30', 0.3, 0, { emissive: '#ff2a1a', emissiveIntensity: 1.8 }),
  off: std('#8a8f96', 0.6, 0, { emissive: '#000000' }),
  nopower: std('#ff8c1a', 0.3, 0, { emissive: '#ff6a00', emissiveIntensity: 1.2 }),
};

// ---------------------------------------------------------------- Bausteine
function add<T extends THREE.Object3D>(parent: THREE.Object3D, o: T, x = 0, y = 0, z = 0): T {
  o.position.set(x, y, z);
  o.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  parent.add(o);
  return o;
}
// Alle Kästen mit abgerundeten Kanten
function box(p: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  return add(p, new THREE.Mesh(rbox(w, h, d), m), x, y, z);
}
// Zylinder: viele Segmente + abgerundete Kanten über eine kleine Fase
const CYL = new Map<string, THREE.BufferGeometry>();
function cyl(p: THREE.Object3D, rt: number, rb: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 16) {
  const segs = Math.max(12, Math.min(48, seg * 2));
  const k = `${rt},${rb},${h},${segs}`;
  let g = CYL.get(k);
  if (!g) {
    // Profil mit kleiner Rundung an Ober- und Unterkante (Drehkörper)
    const bev = Math.min(0.03, h * 0.2, Math.min(rt, rb) * 0.25);
    const pts: THREE.Vector2[] = [new THREE.Vector2(0, -h / 2)];
    const steps = 3;
    for (let i = 0; i <= steps; i++) { const a = (i / steps) * Math.PI / 2; pts.push(new THREE.Vector2(rb - bev + Math.sin(a) * bev, -h / 2 + bev - Math.cos(a) * bev)); }
    for (let i = 0; i <= steps; i++) { const a = (i / steps) * Math.PI / 2; pts.push(new THREE.Vector2(rt - bev + Math.cos(a) * bev, h / 2 - bev + Math.sin(a) * bev)); }
    pts.push(new THREE.Vector2(0, h / 2));
    g = bev > 0.002 ? new THREE.LatheGeometry(pts, segs) : new THREE.CylinderGeometry(rt, rb, h, segs);
    CYL.set(k, g);
  }
  return add(p, new THREE.Mesh(g, m), x, y, z);
}
function sphere(p: THREE.Object3D, r: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  return add(p, new THREE.Mesh(new THREE.SphereGeometry(r, 32, 22), m), x, y, z);
}
function group(p: THREE.Object3D, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  p.add(g);
  return g;
}

const GEARS = new Map<string, THREE.BufferGeometry>();
function gear(p: THREE.Object3D, r: number, m: THREE.Material, x: number, y: number, z: number) {
  const k = String(r);
  if (!GEARS.has(k)) GEARS.set(k, gearGeometry(r, Math.max(8, Math.round(r * 22)), 0.08));
  return add(p, new THREE.Mesh(GEARS.get(k)!, m), x, y, z);
}

let smallBanana: THREE.BufferGeometry | null = null;
function bananaMesh(scale = 1) {
  if (!smallBanana) smallBanana = bananaGeometry({ len: 0.38, radius: 0.05, bend: 0.1, seg: 9 });
  const m = new THREE.Mesh(smallBanana, mats().banana);
  m.scale.setScalar(scale);
  m.castShadow = true;
  return m;
}

// Beim Vergrößern eines Modells: Bodenplatte und Anschlüsse kommen in diese Gruppe (bleiben in Originalgröße)
let PLATE_TARGET: THREE.Group | null = null;

// Grundplatte: Sockel, Riffelblech oben, Warnstreifen rundum, Schrauben in den Ecken
const PLATE_BOLTS = new Map<string, THREE.BufferGeometry>();
function basePlate(p: THREE.Object3D, w: number, h: number, mat?: THREE.Material) {
  if (PLATE_TARGET) p = PLATE_TARGET;
  const m = mats();
  // Eigener Industrie-Sockel: Fundament, Riffelblech, Sicherheitsrahmen, Gitterstreifen, Stützfüße und Kabelkanal.
  // Rundum bleibt ein schmaler Spalt, damit Nachbargebäude klar getrennt wirken.
  const G = 0.14;
  box(p, w - G, 0.1, h - G, m.darker, 0, 0.05, 0);
  {
    // Riffelblech: Muster maßstabsgetreu kacheln (sonst wird es auf großen Gebäuden riesig)
    const geo = rboxCopy(w - G - 0.16, 0.06, h - G - 0.16);
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
    const kx = Math.max(1, (w - G) * 0.75), kz = Math.max(1, (h - G) * 0.75);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * kx, uv.getY(i) * kz);
    add(p, new THREE.Mesh(geo, mat || m.tread), 0, 0.12, 0);
    // Umlaufende Stahlkante (sauberer Übergang Platte -> Rahmen)
    const lip = 0.05;
    for (const sz of [-1, 1]) box(p, w - G - 0.1, 0.03, lip, m.steel, 0, 0.16, sz * ((h - G - 0.16) / 2 - lip / 2));
    for (const sx of [-1, 1]) box(p, lip, 0.03, h - G - 0.2, m.steel, sx * ((w - G - 0.16) / 2 - lip / 2), 0.16, 0);
  }
  const t = 0.07, e = G / 2;
  box(p, w - e * 2 - 0.02, 0.035, t, m.hazard, 0, 0.12, h / 2 - e - t / 2);
  box(p, w - e * 2 - 0.02, 0.035, t, m.hazard, 0, 0.12, -h / 2 + e + t / 2);
  box(p, t, 0.035, h - e * 2 - 0.16, m.hazard, w / 2 - e - t / 2, 0.12, 0);
  box(p, t, 0.035, h - e * 2 - 0.16, m.hazard, -w / 2 + e + t / 2, 0.12, 0);
  // Gitterstreifen (Entwässerung) längs der Seiten, Stützfüße in den Ecken
  for (const sz of [-1, 1]) {
    box(p, Math.max(0.2, w - 0.9), 0.02, 0.1, m.dark, 0, 0.158, sz * (h / 2 - 0.3));
    for (let i = 0; i < Math.max(2, Math.floor(w * 2) - 1); i++) box(p, 0.03, 0.025, 0.1, m.steel, -w / 2 + 0.55 + i * ((w - 1.1) / Math.max(1, Math.floor(w * 2) - 2)), 0.165, sz * (h / 2 - 0.3));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(p, 0.14, 0.22, 0.14, m.dark, sx * (w / 2 - 0.12), 0.11, sz * (h / 2 - 0.12));
    box(p, 0.08, 0.06, 0.08, m.yellow, sx * (w / 2 - 0.12), 0.25, sz * (h / 2 - 0.12));
  }
  // Geländer an den beiden Längsseiten (Streben + Handlauf), wo keine Anschlüsse sind
  if (w >= 2 && h >= 2 && w <= 6) {
    const n = Math.max(2, Math.round((w - 0.6) / 0.55));
    for (const sz of [-1, 1]) {
      const z = sz * (h / 2 - 0.13);
      for (let i = 0; i <= n; i++) box(p, 0.035, 0.34, 0.035, m.yellow, -w / 2 + 0.3 + i * ((w - 0.6) / n), 0.31, z);
      box(p, w - 0.56, 0.03, 0.035, m.yellow, 0, 0.47, z);
      box(p, w - 0.56, 0.025, 0.03, m.yellow, 0, 0.34, z);
    }
  }
  // Kabelkanal mit Anschlusskasten an einer Seite
  const duct = cyl(p, 0.035, 0.035, Math.max(0.3, w - 0.8), m.dark, 0, 0.19, -h / 2 + 0.2, 8);
  duct.rotation.z = Math.PI / 2;
  box(p, 0.16, 0.12, 0.1, m.panelBlue, w / 2 - 0.3, 0.21, -h / 2 + 0.2);
  const k = `${w},${h}`;
  let bolts = PLATE_BOLTS.get(k);
  if (!bolts) {
    const parts: THREE.BufferGeometry[] = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      parts.push(new THREE.CylinderGeometry(0.045, 0.05, 0.03, 6).translate(sx * (w / 2 - 0.17), 0.165, sz * (h / 2 - 0.17)));
    }
    bolts = mergeGeometries(parts)!;
    PLATE_BOLTS.set(k, bolts);
  }
  add(p, new THREE.Mesh(bolts, m.steel));
}

// Ein-/Ausgänge werden bei vergrößerten Modellen NICHT mitskaliert: sie werden gemerkt und danach in echter Größe
// (genau 1 Feld breit, auf der echten Bandreihe) an die Grundfläche gesetzt
let PORT_REQ: { input: boolean; output: boolean } | null = null;
let PORT_TYPE = '';
function ports(p: THREE.Object3D, w: number, h: number, input: boolean, output: boolean) {
  if (PLATE_TARGET) { PORT_REQ = { input, output }; return; }
  drawPorts(p, w, h, input, output, !!BUILDINGS[PORT_TYPE]?.recipes, BUILDINGS[PORT_TYPE]?.h === h ? outputRows(PORT_TYPE) : undefined, BUILDINGS[PORT_TYPE]?.h === h ? inputRows(PORT_TYPE) : undefined);
}
function drawPorts(p: THREE.Object3D, w: number, h: number, input: boolean, output: boolean, hoppers: boolean, outRows: number[] = [Math.floor(h / 2)], inRows: number[] = [Math.floor(h / 2)]) {
  const m = mats();
  for (const row of output ? outRows : []) {
    const oz = row + 0.5 - h / 2;
    // Ausgabe-Haube mit Gummilamellen und oranger Kante
    const g = group(p, w / 2 - 0.13, 0.16, oz);
    box(g, 0.26, 0.34, 0.68, m.steel, 0, 0.17, 0);
    box(g, 0.06, 0.24, 0.52, m.darker, 0.11, 0.12, 0);
    for (let i = 0; i < 5; i++) box(g, 0.02, 0.2, 0.09, m.rubber, 0.145, 0.12, -0.2 + i * 0.1);
    box(g, 0.28, 0.05, 0.72, m.orange, 0, 0.36, 0);
    const r = cyl(g, 0.045, 0.045, 0.56, m.steel, 0.1, 0.03, 0, 10);
    r.rotation.x = Math.PI / 2;
  }
  if (input) {
    // Zwei verschiedene Eingänge: der Haupt-Einlass liegt in einer Linie mit dem Ausgang
    // (breiter Bodentunnel, gelb-schwarzer Einzugsrahmen, Gummilamellen). Jeder weitere Einlass
    // ist ein erhöhter Trichter mit schräger Rampe, blauer Markierung und eigener Status-LED.
    for (let ly = 0; ly < h; ly++) {
      const isMain = inRows.includes(ly);
      if (!isMain && !hoppers) continue; // nur Rezept-Maschinen haben einen Zutaten-Trichter
      const z = ly + 0.5 - h / 2;
      const g = group(p, -w / 2 + 0.13, 0.16, z);
      if (isMain) {
        box(g, 0.28, 0.06, 0.74, m.steel, 0, 0.03, 0);                       // Schwelle
        box(g, 0.28, 0.34, 0.07, m.hazard, 0, 0.2, -0.33);                   // Rahmen links
        box(g, 0.28, 0.34, 0.07, m.hazard, 0, 0.2, 0.33);                    // Rahmen rechts
        box(g, 0.3, 0.08, 0.74, m.hazard, 0, 0.4, 0);                        // Sturz
        box(g, 0.06, 0.22, 0.58, m.darker, -0.1, 0.18, 0);                   // dunkler Tunnel
        for (let i = 0; i < 6; i++) box(g, 0.02, 0.2, 0.07, m.rubber, -0.14, 0.2, -0.25 + i * 0.1); // Gummilamellen
        box(g, 0.32, 0.03, 0.6, m.green, 0, 0.455, 0);                       // grüne Hauptmarkierung
        const led = sphere(g, 0.03, LAMP_MATS.working, -0.03, 0.47, 0.3); led.castShadow = false;
      } else {
        // Trichter: erhöht, leicht seitlich versetzt, mit Zuführrampe
        const hop = cyl(g, 0.24, 0.1, 0.3, m.steel, 0.02, 0.44, 0, 16);
        hop.castShadow = true;
        add(g, new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.025, 6, 20).rotateX(Math.PI / 2), m.blueMark), 0.02, 0.6, 0);
        cyl(g, 0.045, 0.045, 0.22, m.steel, 0.02, 0.22, 0, 8);               // Stütze
        const ramp = box(g, 0.34, 0.04, 0.4, m.steel, -0.2, 0.4, 0); ramp.rotation.z = 0.5; // schräge Rampe
        box(g, 0.3, 0.1, 0.03, m.panelBlue, -0.2, 0.46, 0.2); box(g, 0.3, 0.1, 0.03, m.panelBlue, -0.2, 0.46, -0.2);
        const led = sphere(g, 0.03, LAMP_MATS.idle, 0.14, 0.52, 0.18); led.castShadow = false;
      }
    }
  }
}

// Signalsäule: Fuß, Stange, Gehäuse, leuchtende Linse und Kappe
function lampAt(p: THREE.Object3D, x: number, y: number, z: number): THREE.Mesh {
  const m = mats();
  cyl(p, 0.07, 0.08, 0.04, m.darker, x, 0.18, z, 10);
  cyl(p, 0.022, 0.022, y - 0.1, m.steel, x, 0.2 + (y - 0.2) / 2, z, 8);
  cyl(p, 0.075, 0.075, 0.04, m.dark, x, y - 0.04, z, 14);
  const lamp = cyl(p, 0.068, 0.068, 0.16, LAMP_MATS.idle, x, y + 0.06, z, 14);
  lamp.castShadow = false;
  cyl(p, 0.078, 0.07, 0.035, m.dark, x, y + 0.155, z, 14);
  return lamp;
}

const LOD_COLORS: Record<string, string> = {
  collector: '#e8871e', machine: '#6c8db5', sell: '#3fae4b', storage: '#a0784a', logistic: '#8a929c', power: '#f2d33a', supply: '#e9d34a', export: '#4aa3df',
};

function finish(type: string, detail: THREE.Group, lamp: THREE.Mesh, height: number, update: (c: ModelCtx) => void, emitters: THREE.Object3D[] = []): Model {
  const def = BUILDINGS[type];
  const g = new THREE.Group();
  g.add(detail);
  const lod = new THREE.Mesh(rbox(def.w - 0.12, height, def.h - 0.12, 0.08), std(LOD_COLORS[def.category], 0.6, 0.2));
  lod.position.y = height / 2;
  lod.visible = false;
  lod.castShadow = true;
  g.add(lod);
  return { group: g, detail, lod, lamp, emitters, height, update };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);
const yawTo = (v: { x: number; z: number } | null) => (v ? Math.atan2(-v.z, v.x) : 0);
function dampAngle(cur: number, target: number, k: number, dt: number) {
  let d = target - cur;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return cur + d * (1 - Math.exp(-k * dt));
}

// ================================================================ Sammelmaschinen
function grabArm(p: THREE.Object3D, scale: number, color: THREE.Material) {
  const m = mats();
  const turret = group(p, 0, 0.16, 0);
  cyl(turret, 0.32 * scale, 0.38 * scale, 0.3, m.dark, 0, 0.15, 0, 20);
  cyl(turret, 0.2 * scale, 0.25 * scale, 0.25, color, 0, 0.42, 0, 16);
  const shoulder = group(turret, 0, 0.55, 0);
  const a1 = group(shoulder);
  box(a1, 0.9 * scale, 0.16, 0.16, color, 0.45 * scale, 0, 0);
  cyl(a1, 0.1, 0.1, 0.22, m.steel, 0, 0, 0, 12).rotation.x = Math.PI / 2;
  const elbow = group(a1, 0.9 * scale, 0, 0);
  cyl(elbow, 0.09, 0.09, 0.2, m.steel, 0, 0, 0, 12).rotation.x = Math.PI / 2;
  const a2 = group(elbow);
  box(a2, 0.75 * scale, 0.12, 0.12, m.steel, 0.37 * scale, 0, 0);
  const wrist = group(a2, 0.75 * scale, 0, 0);
  box(wrist, 0.12, 0.1, 0.25, m.dark, 0, -0.05, 0);
  const f1 = box(wrist, 0.05, 0.22, 0.05, m.darker, 0, -0.18, 0.1);
  const f2 = box(wrist, 0.05, 0.22, 0.05, m.darker, 0, -0.18, -0.1);
  const held = bananaMesh(0.8);
  held.position.set(0, -0.28, 0);
  wrist.add(held);
  return { turret, a1, a2, wrist, f1, f2, held };
}

function animateArm(arm: ReturnType<typeof grabArm>, c: ModelCtx, phaseOffset: number, rate: number) {
  const working = c.status === 'working';
  const ph = working ? (c.t * rate + phaseOffset) % 1 : 0.9;
  const targetYaw = yawTo(c.target);
  let yaw: number, reach: number, grip: number;
  if (ph < 0.35) { yaw = targetYaw; reach = ease(ph / 0.35); grip = 0; }
  else if (ph < 0.45) { yaw = targetYaw; reach = 1; grip = (ph - 0.35) / 0.1; }
  else if (ph < 0.8) { const k = ease((ph - 0.45) / 0.35); yaw = targetYaw * (1 - k); reach = 1 - k * 0.7; grip = 1; }
  else { yaw = 0; reach = 0.3; grip = 1 - (ph - 0.8) / 0.2; }
  arm.turret.rotation.y = dampAngle(arm.turret.rotation.y, working ? yaw : 0, 14, c.dt);
  arm.a1.rotation.z = lerp(0.9, 0.15, reach);
  arm.a2.rotation.z = lerp(-1.9, -1.35, reach);
  arm.wrist.rotation.z = -(arm.a1.rotation.z + arm.a2.rotation.z);
  arm.f1.position.z = lerp(0.12, 0.06, grip);
  arm.f2.position.z = -arm.f1.position.z;
  arm.held.visible = working && ph >= 0.42 && ph < 0.85;
}

function buildGrab1(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 2, 2);
  ports(d, 2, 2, false, true);
  const arm = grabArm(d, 1, m.orange);
  const lamp = lampAt(d, -0.75, 0.8, -0.75);
  return finish(type, d, lamp, 1.2, (c) => animateArm(arm, c, 0, Math.min(1.6, 0.5 + c.speed * 0.4)));
}

function buildGrab2(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 2, 2);
  ports(d, 2, 2, false, true);
  const g1 = group(d, -0.15, 0, -0.45);
  const g2 = group(d, -0.15, 0, 0.45);
  const a = grabArm(g1, 0.85, m.yellow);
  const b = grabArm(g2, 0.85, m.yellow);
  const lamp = lampAt(d, 0.75, 0.8, -0.75);
  return finish(type, d, lamp, 1.2, (c) => {
    const rate = Math.min(1.8, 0.6 + c.speed * 0.25);
    animateArm(a, c, 0, rate);
    animateArm(b, c, 0.5, rate);
  });
}

function buildVacuum(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 2, 2);
  ports(d, 2, 2, false, true);
  cyl(d, 0.55, 0.6, 1.1, m.green, -0.2, 0.7, 0, 24);
  cyl(d, 0.56, 0.56, 0.08, m.steel, -0.2, 0.95, 0, 24);
  cyl(d, 0.56, 0.56, 0.08, m.steel, -0.2, 0.45, 0, 24);
  const gauge = cyl(d, 0.14, 0.14, 0.04, m.white, 0.33, 0.8, 0, 16);
  gauge.rotation.z = Math.PI / 2;
  const fanG = group(d, -0.2, 1.3, 0);
  cyl(fanG, 0.12, 0.12, 0.12, m.dark, 0, 0, 0, 12);
  const blades: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const bl = box(fanG, 0.45, 0.02, 0.1, m.steel, 0, 0.07, 0);
    bl.rotation.y = (i * Math.PI) / 2;
    bl.geometry = bl.geometry.clone().translate(0.22, 0, 0);
    blades.push(bl);
  }
  const hoseYaw = group(d, -0.2, 1.05, 0);
  const curve = new THREE.CubicBezierCurve3(
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.8, 0.9, 0), new THREE.Vector3(1.8, 0.6, 0), new THREE.Vector3(2.3, -0.75, 0),
  );
  const hose = add(hoseYaw, new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.11, 10), m.rubber));
  const nozzle = cyl(hoseYaw, 0.17, 0.12, 0.3, m.steel, 2.3, -0.85, 0, 14);
  const lamp = lampAt(d, 0.75, 0.9, -0.75);
  return finish(type, d, lamp, 1.4, (c) => {
    const w = c.status === 'working';
    fanG.rotation.y += c.dt * (w ? 14 : 0.5);
    hoseYaw.rotation.y = dampAngle(hoseYaw.rotation.y, yawTo(c.target), 4, c.dt);
    const s = w ? 1 + Math.sin(c.t * 25) * 0.04 : 1;
    hose.scale.set(1, s, s);
    nozzle.rotation.z = w ? Math.sin(c.t * 18) * 0.08 : 0;
  });
}

function buildRobot(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 3, 3);
  ports(d, 3, 3, false, true);
  for (const z of [-0.8, 0.8]) box(d, 2.2, 0.35, 0.45, m.rubber, -0.1, 0.32, z);
  const body = group(d, -0.1, 0.5, 0);
  box(body, 1.4, 0.9, 1.3, m.panel, 0, 0.45, 0);
  box(body, 1.42, 0.12, 1.32, m.blue, 0, 0.75, 0);
  const head = group(body, 0, 1.05, 0);
  box(head, 0.7, 0.45, 0.6, m.panel, 0, 0.1, 0);
  const eyes = [sphere(head, 0.07, LAMP_MATS.working, 0.35, 0.15, 0.15), sphere(head, 0.07, LAMP_MATS.working, 0.35, 0.15, -0.15)];
  cyl(head, 0.02, 0.02, 0.4, m.dark, 0, 0.5, 0, 6);
  const ant = sphere(head, 0.06, LAMP_MATS.blocked, 0, 0.72, 0);
  const arms: THREE.Group[] = [];
  for (const [x, z] of [[0.4, 0.7], [0.4, -0.7], [-0.4, 0.7], [-0.4, -0.7]]) {
    const a = group(body, x, 0.6, z);
    box(a, 0.8, 0.12, 0.12, m.steel, 0.4, 0, 0);
    const claw = bananaMesh(0.6);
    claw.position.set(0.85, -0.1, 0);
    a.add(claw);
    arms.push(a);
  }
  const lamp = lampAt(d, -1.25, 1.4, -1.25);
  return finish(type, d, lamp, 1.8, (c) => {
    const w = c.status === 'working';
    head.rotation.y = dampAngle(head.rotation.y, w ? yawTo(c.target) : 0, 5, c.dt);
    arms.forEach((a, i) => {
      a.rotation.y = (i % 2 ? -1 : 1) * 0.5 + (w ? Math.sin(c.t * 6 + i * 1.6) * 0.7 : 0);
      a.rotation.z = w ? Math.sin(c.t * 6 + i) * 0.4 - 0.2 : -0.4;
      (a.children[1] as THREE.Mesh).visible = w && Math.sin(c.t * 6 + i * 1.6) > 0;
    });
    body.position.y = 0.5 + (w ? Math.abs(Math.sin(c.t * 8)) * 0.04 : 0);
    ant.material = Math.sin(c.t * 5) > 0 ? LAMP_MATS.blocked : LAMP_MATS.off;
    for (const e of eyes) e.scale.y = Math.sin(c.t * 1.3) > 0.97 ? 0.2 : 1;
  });
}

function buildDigger(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 3, 3);
  ports(d, 3, 3, false, true);
  for (const z of [-0.85, 0.85]) {
    box(d, 2.4, 0.45, 0.5, m.rubber, -0.1, 0.37, z);
    for (let i = 0; i < 6; i++) cyl(d, 0.16, 0.16, 0.52, m.dark, -1.1 + i * 0.4, 0.37, z, 10).rotation.x = Math.PI / 2;
  }
  const upper = group(d, -0.1, 0.65, 0);
  box(upper, 1.6, 0.6, 1.5, m.yellow, -0.2, 0.3, 0);
  box(upper, 0.7, 0.8, 0.7, m.yellow, 0.25, 0.95, -0.35);
  box(upper, 0.6, 0.5, 0.02, m.glass, 0.25, 1.05, -0.0);
  box(upper, 0.02, 0.5, 0.6, m.glass, 0.61, 1.05, -0.35);
  cyl(upper, 0.08, 0.08, 0.6, m.dark, -0.7, 0.9, 0.4, 8);
  const boom = group(upper, 0.5, 0.6, 0.35);
  box(boom, 1.8, 0.25, 0.25, m.yellow, 0.9, 0, 0);
  const stick = group(boom, 1.8, 0, 0);
  box(stick, 1.2, 0.2, 0.2, m.yellow, 0.6, 0, 0);
  const bucket = group(stick, 1.2, 0, 0);
  box(bucket, 0.5, 0.4, 0.6, m.dark, 0.1, -0.2, 0);
  const load: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const b = bananaMesh(0.7);
    b.position.set(0.1, 0.02, -0.15 + i * 0.15);
    b.rotation.y = i;
    bucket.add(b);
    load.push(b);
  }
  const exhaust = group(upper, -0.7, 1.25, 0.4);
  const lamp = lampAt(d, -1.25, 1.6, -1.25);
  return finish(type, d, lamp, 2, (c) => {
    const w = c.status === 'working';
    const ph = w ? (c.t * 0.6) % 1 : 0.95;
    const ty = yawTo(c.target);
    let yaw, dig;
    if (ph < 0.4) { yaw = ty; dig = ease(ph / 0.4); }
    else if (ph < 0.75) { const k = ease((ph - 0.4) / 0.35); yaw = ty * (1 - k); dig = 1 - k; }
    else { yaw = 0; dig = 0; }
    upper.rotation.y = dampAngle(upper.rotation.y, w ? yaw : 0, 6, c.dt);
    boom.rotation.z = lerp(0.55, -0.15, dig);
    stick.rotation.z = lerp(-1.1, -0.6, dig);
    bucket.rotation.z = lerp(0.6, -1.4, ph > 0.75 && w ? (ph - 0.75) * 4 : 0) - (ph < 0.4 ? dig * 0.6 : 0);
    for (const b of load) b.visible = w && ph > 0.35 && ph < 0.85;
  }, [exhaust]);
}

function buildMega(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 4, 4);
  ports(d, 4, 4, false, true);
  box(d, 3.4, 0.9, 3.0, m.orange, -0.2, 0.6, 0);
  box(d, 1.2, 1.0, 1.2, m.panel, -1.0, 1.5, -0.8);
  box(d, 1.0, 0.5, 0.02, m.glass, -0.8, 1.7, -0.19);
  const yawG = group(d, 0, 1.1, 0);
  box(yawG, 3.2, 0.35, 0.4, m.orange, 1.6, 0.6, 0).rotation.z = 0.35;
  const wheelG = group(yawG, 3.2, 1.2, 0);
  const wheel = group(wheelG);
  add(wheel, new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.09, 16, 64), m.dark));
  add(wheel, new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 16, 48), m.steel));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const sp = box(wheel, 1.1, 0.06, 0.06, m.steel, Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0);
    sp.rotation.z = a;
    const bk = box(wheel, 0.35, 0.3, 0.5, m.orange, Math.cos(a) * 1.15, Math.sin(a) * 1.15, 0);
    bk.rotation.z = a;
    const bn = bananaMesh(0.7);
    bn.position.set(Math.cos(a) * 1.2, Math.sin(a) * 1.2, 0);
    wheel.add(bn);
  }
  const g1 = gear(d, 0.45, m.steel, -1.4, 1.3, 1.52);
  const g2 = gear(d, 0.3, m.gold, -0.75, 1.0, 1.52);
  const lamp = lampAt(d, -1.7, 2.4, 1.7);
  return finish(type, d, lamp, 2.8, (c) => {
    const w = c.status === 'working';
    yawG.rotation.y = dampAngle(yawG.rotation.y, w ? yawTo(c.target) : 0, 2, c.dt);
    wheel.rotation.z -= c.dt * (w ? 2.2 : 0.1);
    g1.rotation.z += c.dt * (w ? 1.5 : 0);
    g2.rotation.z -= c.dt * (w ? 2.25 : 0);
  });
}

// ================================================================ Produktionsmaschinen
function machineBody(d: THREE.Group, w: number, h: number, height: number, color: THREE.Material) {
  const m = mats();
  basePlate(d, w, h);
  ports(d, w, h, true, true);
  const bw = w - 0.55, bd = h - 0.3, y0 = 0.15;
  // Sockelleiste + Gehäuse + Deckel
  box(d, bw + 0.06, 0.08, bd + 0.06, m.darker, 0, y0 + 0.04, 0);
  box(d, bw, height, bd, color, 0, y0 + height / 2 + 0.04, 0);
  box(d, bw + 0.05, 0.07, bd + 0.05, m.dark, 0, y0 + height + 0.07, 0);
  // Wartungsklappen vorn und hinten (Rahmen + Griff), Lüftungsgitter
  const ph = Math.max(0.2, height - 0.2);
  for (const sz of [1, -1]) {
    const zf = sz * (bd / 2 + 0.012);
    box(d, bw * 0.42, ph, 0.025, m.dark, -bw * 0.22, y0 + 0.04 + height / 2, zf);
    box(d, bw * 0.38, ph - 0.05, 0.03, color, -bw * 0.22, y0 + 0.04 + height / 2, zf + sz * 0.004);
    box(d, 0.03, Math.min(0.18, ph * 0.5), 0.04, m.steel, -bw * 0.06, y0 + 0.04 + height / 2, zf + sz * 0.02);
    const vent = add(d, new THREE.Mesh(new THREE.PlaneGeometry(bw * 0.3, Math.min(0.3, ph * 0.7)), m.vent), bw * 0.22, y0 + 0.04 + height / 2, zf + sz * 0.02);
    if (sz < 0) vent.rotation.y = Math.PI;
  }
  // kleines Bedienfeld mit Bildschirm und Knöpfen an der Ecke
  const cp = group(d, bw / 2 - 0.05, y0 + 0.04 + height * 0.55, bd / 2 + 0.05);
  box(cp, 0.22, 0.2, 0.08, m.darker, 0, 0, 0);
  box(cp, 0.15, 0.08, 0.01, m.screen, 0, 0.035, 0.042);
  sphere(cp, 0.018, m.red, -0.05, -0.05, 0.045);
  sphere(cp, 0.018, m.green, 0.0, -0.05, 0.045);
  sphere(cp, 0.018, m.yellow, 0.05, -0.05, 0.045);
  // Inneres Band (Eingang -> Ausgang)
  box(d, w - 0.3, 0.06, 0.5, m.darker, 0, 0.2, Math.floor(h / 2) + 0.5 - h / 2);
}

function buildPeeler(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  machineBody(d, 2, 2, 0.6, m.panel);
  const rollers: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const r = cyl(d, 0.13, 0.13, 1.1, m.yellow, -0.4 + i * 0.35, 0.95, -0.05, 14);
    r.rotation.x = Math.PI / 2;
    rollers.push(r);
  }
  box(d, 1.3, 0.25, 0.08, m.dark, -0.05, 0.95, 0.58);
  box(d, 1.3, 0.25, 0.08, m.dark, -0.05, 0.95, -0.66);
  const bin = group(d, 0.25, 0.14, -0.68);
  box(bin, 0.5, 0.3, 0.35, m.green, 0, 0.15, -0.1);
  const peels: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const pl = box(bin, 0.25, 0.03, 0.06, m.yellow, -0.1 + (i % 2) * 0.15, 0.31, -0.18 + Math.floor(i / 2) * 0.12);
    pl.rotation.y = i;
    peels.push(pl);
  }
  const g = gear(d, 0.25, m.steel, 0.55, 0.55, 0.86);
  const item = bananaMesh(0.9);
  item.position.set(-0.1, 1.15, -0.05);
  d.add(item);
  const lamp = lampAt(d, -0.75, 1.3, -0.75);
  return finish(type, d, lamp, 1.1, (c) => {
    const w = c.status === 'working';
    for (const r of rollers) r.rotation.y += c.dt * (w ? 10 : 0);
    g.rotation.z += c.dt * (w ? 3 : 0);
    item.visible = w;
    item.rotation.y = c.t * 3;
  });
}

function buildCutter(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  machineBody(d, 2, 2, 0.55, m.panelBlue);
  const arm = group(d, 0, 0.9, 0);
  box(arm, 0.2, 0.7, 0.2, m.dark, 0.1, 0.25, -0.55);
  box(arm, 0.2, 0.15, 1.05, m.dark, 0.1, 0.55, -0.1);
  const blade = add(arm, new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.025, 32), m.steel), 0.1, 0.25, 0.2);
  blade.rotation.x = Math.PI / 2;
  const teeth = add(blade, new THREE.Mesh(gearGeometry(0.44, 24, 0.02), m.steel));
  teeth.rotation.x = Math.PI / 2;
  const guard = add(arm, new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.15, 24, 1, true, 0, Math.PI), m.yellow), 0.1, 0.3, 0.2);
  guard.rotation.x = Math.PI / 2;
  guard.material = m.yellow;
  const slices: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const s = cyl(d, 0.08, 0.08, 0.03, m.cream, 0.3 + i * 0.12, 0.88, 0.2, 10);
    s.rotation.z = Math.PI / 2;
    slices.push(s);
  }
  const lamp = lampAt(d, -0.75, 1.3, -0.75);
  return finish(type, d, lamp, 1.1, (c) => {
    const w = c.status === 'working';
    blade.rotation.y += c.dt * (w ? 30 : 0);
    arm.position.y = 0.9 + (w ? Math.max(0, Math.sin(c.t * 8)) * -0.12 : 0);
    slices.forEach((s, i) => { s.visible = w; s.position.x = 0.3 + ((i * 0.12 + c.t * 0.5) % 0.5); });
  });
}

function buildOven(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  machineBody(d, 2, 2, 1.1, m.brick);
  const glowMat = std('#ff7a1a', 0.5, 0, { emissive: '#ff5a00', emissiveIntensity: 1.5 });
  const win = box(d, 0.9, 0.45, 0.04, glowMat, 0, 0.75, 0.86);
  box(d, 1.05, 0.06, 0.06, m.steel, 0, 1.02, 0.88);
  box(d, 1.05, 0.06, 0.06, m.steel, 0, 0.48, 0.88);
  box(d, 0.6, 0.05, 0.05, m.steel, 0, 1.12, 0.9);
  const chimney = cyl(d, 0.14, 0.17, 0.8, m.dark, -0.45, 1.65, -0.4, 12);
  const top = group(chimney, 0, 0.45, 0);
  const coils: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) coils.push(box(d, 0.8, 0.03, 0.03, glowMat, 0, 0.56 + i * 0.12, 0.83));
  // (kein Punktlicht: das Leuchten kommt nur aus dem Material – viel schneller)
  const lamp = lampAt(d, 0.75, 1.6, -0.75);
  return finish(type, d, lamp, 1.4, (c) => {
    const w = c.status === 'working';
    const flick = w ? 1.3 + Math.sin(c.t * 13) * 0.25 + Math.sin(c.t * 7.3) * 0.2 : 0.25;
    glowMat.emissiveIntensity = flick;

    void coils;
  }, [top]);
}

function buildCaramel(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 2, 2);
  ports(d, 2, 2, true, true);
  box(d, 1.5, 0.06, 0.5, m.darker, 0, 0.2, 0.5);
  const pts = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(0.15 + Math.sin(t * Math.PI * 0.55) * 0.6, t * 0.9)); }
  const kettle = add(d, new THREE.Mesh(new THREE.LatheGeometry(pts, 48), m.copper), -0.05, 0.25, -0.1);
  (kettle.material as THREE.Material).side = THREE.DoubleSide;
  const liquid = cyl(d, 0.58, 0.58, 0.04, m.caramel, -0.05, 1.05, -0.1, 28);
  for (const a of [0, 2.1, 4.2]) cyl(d, 0.04, 0.04, 0.3, m.dark, -0.05 + Math.cos(a) * 0.45, 0.2, -0.1 + Math.sin(a) * 0.45, 6);
  const stir = group(d, -0.05, 1.35, -0.1);
  cyl(stir, 0.03, 0.03, 0.7, m.steel, 0, -0.15, 0, 8);
  box(stir, 0.5, 0.15, 0.04, m.steel, 0.15, -0.45, 0);
  box(d, 0.15, 0.7, 0.15, m.dark, -0.7, 0.75, -0.1);
  box(d, 0.8, 0.12, 0.12, m.dark, -0.35, 1.5, -0.1);
  const top = group(d, -0.05, 1.15, -0.1);
  const lamp = lampAt(d, 0.75, 1.3, -0.75);
  return finish(type, d, lamp, 1.3, (c) => {
    const w = c.status === 'working';
    stir.rotation.y += c.dt * (w ? 4 : 0);
    liquid.scale.y = 1 + (w ? Math.sin(c.t * 6) * 0.4 : 0);
  }, [top]);
}

function buildChoco(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 2, 2);
  ports(d, 2, 2, true, true);
  box(d, 1.6, 0.06, 0.5, m.darker, 0, 0.2, 0.5);
  const dripTex = dripTexture('#7a4526', '#3e2010');
  dripTex.wrapS = dripTex.wrapT = THREE.RepeatWrapping;
  const flowMat = std('#ffffff', 0.25, 0.05, { map: dripTex, side: THREE.DoubleSide });
  const tiers = [[0.75, 0.25], [0.55, 0.75], [0.35, 1.15]];
  const flows: THREE.Mesh[] = [];
  for (const [r, y] of tiers) {
    cyl(d, r, r * 0.85, 0.12, m.steel, -0.1, y, -0.15, 24);
    cyl(d, r * 0.95, r * 0.95, 0.02, m.chocolate, -0.1, y + 0.065, -0.15, 24);
    const f = add(d, new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 1.02, 0.35, 24, 1, true), flowMat), -0.1, y - 0.2, -0.15);
    flows.push(f);
  }
  cyl(d, 0.06, 0.06, 1.3, m.steel, -0.1, 0.8, -0.15, 8);
  sphere(d, 0.12, m.chocolate, -0.1, 1.48, -0.15);
  const lamp = lampAt(d, 0.75, 1.3, -0.75);
  return finish(type, d, lamp, 1.5, (c) => {
    const w = c.status === 'working';
    if (w) dripTex.offset.y = (dripTex.offset.y - c.dt * 0.8) % 1;
    flows.forEach((f) => { f.visible = c.status !== 'off'; });
  });
}

function buildGlaze(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 2, 2);
  ports(d, 2, 2, true, true);
  box(d, 1.6, 0.06, 0.5, m.darker, 0, 0.2, 0.5);
  // Tunnel
  box(d, 1.2, 0.08, 1.4, m.white, 0, 1.2, 0);
  box(d, 1.2, 1.0, 0.08, m.white, 0, 0.7, -0.66);
  box(d, 1.2, 0.5, 0.08, m.white, 0, 0.95, 0.66);
  const tex = dripTexture('#ff9cc4', '#e85590');
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const curtain = add(d, new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.9), std('#ffffff', 0.15, 0, { map: tex, transparent: true, opacity: 0.9, side: THREE.DoubleSide })), 0, 0.7, 0.2);
  curtain.rotation.y = Math.PI / 2;
  for (let i = 0; i < 4; i++) cyl(d, 0.05, 0.03, 0.15, m.steel, 0, 1.1, -0.35 + i * 0.25, 8);
  cyl(d, 0.25, 0.25, 0.4, m.pink, -0.3, 1.45, -0.3, 16);
  const g = gear(d, 0.22, m.steel, 0.5, 0.9, 0.71);
  const lamp = lampAt(d, 0.75, 1.5, -0.75);
  return finish(type, d, lamp, 1.3, (c) => {
    const w = c.status === 'working';
    if (w) tex.offset.y = (tex.offset.y - c.dt * 1.2) % 1;
    curtain.visible = c.status !== 'off' && c.status !== 'idle';
    g.rotation.z += c.dt * (w ? 2 : 0);
  });
}

function buildRefine(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  machineBody(d, 2, 2, 0.5, m.purple);
  const core = sphere(d, 0.28, std('#fff2b0', 0.2, 0.3, { emissive: '#ffcf40', emissiveIntensity: 1.2 }), 0, 1.2, 0);
  const rings: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const r = add(d, new THREE.Mesh(new THREE.TorusGeometry(0.45 + i * 0.12, 0.03, 16, 80), m.gold), 0, 1.2, 0);
    rings.push(r);
  }
  for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) cyl(d, 0.04, 0.06, 0.8, m.gold, x, 1.0, z, 8);
  const sparks: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const s = sphere(d, 0.035, std('#ffffff', 0.2, 0, { emissive: '#fff2b0', emissiveIntensity: 2 }), 0, 1.2, 0);
    s.castShadow = false;
    sparks.push(s);
  }
  const lamp = lampAt(d, -0.75, 1.3, -0.75);
  return finish(type, d, lamp, 1.6, (c) => {
    const w = c.status === 'working';
    const sp = w ? 1 : 0.1;
    rings[0].rotation.x += c.dt * 1.5 * sp;
    rings[1].rotation.y += c.dt * 2 * sp;
    rings[2].rotation.x -= c.dt * 1.2 * sp;
    rings[2].rotation.z += c.dt * 0.8 * sp;
    core.scale.setScalar(1 + (w ? Math.sin(c.t * 6) * 0.1 : 0));
    sparks.forEach((s, i) => {
      s.visible = w;
      const a = c.t * 2 + i;
      s.position.set(Math.cos(a) * 0.7, 1.2 + Math.sin(a * 1.7) * 0.35, Math.sin(a) * 0.7);
    });
  });
}

function buildPack(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  machineBody(d, 2, 2, 0.5, m.panel);
  const frame = group(d, 0, 0.64, 0);
  for (const z of [-0.45, 0.45]) box(frame, 0.1, 0.9, 0.1, m.dark, -0.1, 0.45, z);
  box(frame, 0.12, 0.12, 1.0, m.dark, -0.1, 0.9, 0);
  const piston = group(frame, -0.1, 0.85, 0);
  cyl(piston, 0.06, 0.06, 0.5, m.steel, 0, -0.2, 0, 10);
  box(piston, 0.4, 0.06, 0.4, m.dark, 0, -0.45, 0);
  const boxMesh = box(d, 0.36, 0.25, 0.3, m.cardboard, -0.1, 0.77, 0);
  const tape = add(d, new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.05, 16, 40), m.cardboard), 0.6, 1.0, -0.4);
  const stack = group(d, 0.55, 0.64, 0.55);
  for (let i = 0; i < 3; i++) box(stack, 0.3, 0.2, 0.25, m.cardboard, 0, 0.1 + i * 0.21, 0);
  const lamp = lampAt(d, -0.75, 1.3, -0.75);
  return finish(type, d, lamp, 1.5, (c) => {
    const w = c.status === 'working';
    const ph = (c.t * 2.5) % 1;
    piston.position.y = 0.85 - (w ? Math.max(0, Math.sin(ph * Math.PI * 2)) * 0.12 : 0);
    boxMesh.scale.y = w ? 1 - Math.max(0, Math.sin(ph * Math.PI * 2)) * 0.15 : 1;
    tape.rotation.z += c.dt * (w ? 6 : 0);
  });
}

function buildPremium(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  machineBody(d, 3, 3, 1.0, m.purple);
  box(d, 2.5, 0.08, 2.75, m.gold, 0, 1.18, 0);
  const dome = add(d, new THREE.Mesh(new THREE.SphereGeometry(0.75, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), m.glass), 0, 1.22, 0);
  void dome;
  const prod = group(d, 0, 1.55, 0);
  box(prod, 0.4, 0.3, 0.35, m.purple, 0, 0, 0);
  box(prod, 0.42, 0.31, 0.08, m.gold, 0, 0, 0);
  box(prod, 0.08, 0.31, 0.37, m.gold, 0, 0, 0);
  const gears: THREE.Mesh[] = [];
  for (const [x, z, r] of [[-0.7, 1.39, 0.4], [0.05, 1.39, 0.28], [0.7, 1.39, 0.36]] as const) gears.push(gear(d, r, m.gold, x, 0.75, z));
  for (const [x, z, r] of [[-0.6, -1.39, 0.35], [0.4, -1.39, 0.45]] as const) gears.push(gear(d, r, m.steel, x, 0.75, z));
  const lights: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const l = sphere(d, 0.06, LAMP_MATS.idle, -1.0 + i * 0.28, 1.28, 1.25);
    l.castShadow = false;
    lights.push(l);
  }
  const lamp = lampAt(d, -1.25, 2.0, -1.25);
  return finish(type, d, lamp, 2, (c) => {
    const w = c.status === 'working';
    gears.forEach((g, i) => { g.rotation.z += c.dt * (w ? (i % 2 ? -2 : 2) : 0); });
    prod.rotation.y += c.dt * (w ? 2 : 0.3);
    prod.position.y = 1.55 + Math.sin(c.t * 2) * 0.06;
    lights.forEach((l, i) => { l.material = w && Math.floor(c.t * 8 + i) % 3 === 0 ? LAMP_MATS.working : LAMP_MATS.off; });
  });
}

// ================================================================ Verkaufsstationen
let dollarTex: THREE.Texture | null = null;
function dollarSign(p: THREE.Object3D, size: number, x: number, y: number, z: number) {
  if (!dollarTex) dollarTex = labelTexture('$', '#1a5c2a', '#7dff9a', 'bold 110px Arial', 128, 128);
  const mesh = add(p, new THREE.Mesh(new THREE.BoxGeometry(size, size, 0.08), [
    mats().green, mats().green, mats().green, mats().green,
    std('#ffffff', 0.5, 0, { map: dollarTex, emissive: '#2a8a3a', emissiveIntensity: 0.4 }),
    std('#ffffff', 0.5, 0, { map: dollarTex, emissive: '#2a8a3a', emissiveIntensity: 0.4 }),
  ]), x, y, z);
  return mesh;
}

function stripeTex() {
  return canvasTexture(128, 32, (ctx) => {
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? '#ffffff' : '#e23c3c';
      ctx.fillRect(i * 16, 0, 16, 32);
    }
  });
}


// ================================================================ Bananen-Base (Startgebäude, hier wird verkauft)
let baseSignTex: THREE.Texture | null = null;
let zoneTex: THREE.Texture | null = null;
function buildBase(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  const W = 4, D = 3;
  const concrete = std('#b9bec6', 0.85);
  const cream = std('#f4ead2', 0.8);
  const roofMat = std('#f2b705', 0.45, 0.1);
  const trim = std('#7a4a1c', 0.7);
  // Fundament
  box(d, W - 0.06, 0.16, D - 0.06, concrete, 0, 0.08, 0);
  box(d, W - 0.06, 0.03, 0.08, m.hazard, 0, 0.17, D / 2 - 0.07);
  // Haus hinten
  const house = group(d, -0.15, 0.16, -0.55);
  box(house, 3.2, 1.45, 1.6, cream, 0, 0.73, 0);
  box(house, 3.24, 0.12, 1.64, trim, 0, 0.06, 0);
  // Fenster mit warmem Licht
  const glow = std('#ffe7a0', 0.4, 0, { emissive: '#ffb84a', emissiveIntensity: 0.9 });
  for (const x of [-1.05, 1.05]) {
    box(house, 0.55, 0.45, 0.04, glow, x, 0.85, 0.81);
    box(house, 0.65, 0.06, 0.07, trim, x, 0.6, 0.82);
    box(house, 0.05, 0.45, 0.06, trim, x, 0.85, 0.82);
  }
  // Tür an der Seite
  box(house, 0.04, 1.0, 0.55, trim, 1.61, 0.55, 0.1);
  sphere(house, 0.035, m.gold, 1.64, 0.55, 0.28);
  // Satteldach
  const roofL = box(house, 3.5, 0.1, 1.15, roofMat, 0, 1.72, -0.42);
  roofL.rotation.x = 0.55;
  const roofR = box(house, 3.5, 0.1, 1.15, roofMat, 0, 1.72, 0.42);
  roofR.rotation.x = -0.55;
  box(house, 3.55, 0.08, 0.1, trim, 0, 2.02, 0);
  for (const x of [-1.6, 1.6]) {
    const gable = add(house, new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.04, 3, 1), cream), x * 0.99, 1.47, 0);
    gable.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    gable.scale.set(1, 1, 0.62);
  }
  cyl(house, 0.12, 0.14, 0.5, std('#8a5a3c', 0.8), 1.0, 2.0, -0.35, 12);
  // Schild auf dem Dach
  if (!baseSignTex) {
    baseSignTex = canvasTexture(512, 160, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 160);
      g.addColorStop(0, '#2a1f10'); g.addColorStop(1, '#14100a');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 160);
      ctx.strokeStyle = '#ffd21f'; ctx.lineWidth = 8; ctx.strokeRect(6, 6, 500, 148);
      ctx.fillStyle = '#ffd21f';
      ctx.font = '900 64px Inter, Arial Black, Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(t('BANANEN-BASE'), 256, 72);
      ctx.font = '700 26px Inter, Arial, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(t('ANKAUF · VERKAUF').replace(' · ', '  ·  '), 256, 126);
    }, false);
  }
  const signG = group(house, 0, 2.15, 0.15);
  for (const x of [-1.2, 1.2]) cyl(signG, 0.035, 0.035, 0.5, m.dark, x, 0.25, 0, 8);
  const sign = box(signG, 2.9, 0.9, 0.08, m.darker, 0, 0.85, 0);
  void sign;
  const face = add(signG, new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.85), std('#ffffff', 0.5, 0, { map: baseSignTex, emissive: '#ffffff', emissiveMap: baseSignTex, emissiveIntensity: 0.55 })), 0, 0.85, 0.045);
  void face;
  // Große Banane über dem Schild (dreht sich)
  const bigBanana = new THREE.Mesh(bananaGeometry({ len: 1.1, radius: 0.15, bend: 0.3, seg: 18 }), std('#ffffff', 0.4, 0, { vertexColors: true, emissive: '#3a2a00', emissiveIntensity: 0.4 }));
  bigBanana.castShadow = true;
  const spin = group(signG, 0, 1.65, 0);
  spin.add(bigBanana);
  // Vordach mit Streifen und Pfosten
  const aw = add(d, new THREE.Mesh(rbox(3.4, 0.06, 1.25, 0.02), std('#ffffff', 0.7, 0, { map: stripeTex() })), -0.1, 1.55, 0.72);
  aw.rotation.x = 0.22;
  for (const x of [-1.7, 1.5]) cyl(d, 0.05, 0.05, 1.35, trim, x, 0.84, 1.25, 10);
  // Theke mit Kasse und Waage
  const counter = group(d, -0.2, 0.16, 0.55);
  box(counter, 2.4, 0.78, 0.5, std('#9a6a3c', 0.7), 0, 0.39, 0);
  box(counter, 2.5, 0.07, 0.6, std('#d9c9a8', 0.5), 0, 0.81, 0);
  for (let i = 0; i < 5; i++) box(counter, 0.04, 0.6, 0.02, trim, -1.0 + i * 0.5, 0.4, 0.26);
  const reg = group(counter, 0.75, 0.85, 0);
  box(reg, 0.38, 0.18, 0.3, m.dark, 0, 0.09, 0);
  const drawer = box(reg, 0.34, 0.06, 0.28, m.steel, 0, 0.02, 0.06);
  box(reg, 0.24, 0.13, 0.03, m.screen, 0, 0.25, -0.08).rotation.x = -0.3;
  const scale = group(counter, -0.6, 0.85, 0);
  cyl(scale, 0.12, 0.14, 0.12, m.white, 0, 0.06, 0, 16);
  cyl(scale, 0.2, 0.2, 0.02, m.steel, 0, 0.14, 0, 20);
  for (let i = 0; i < 3; i++) { const b = bananaMesh(0.9); b.position.set(-0.06 + i * 0.05, 0.18, 0); b.rotation.y = i * 0.8; scale.add(b); }
  // Kisten voller Bananen
  const crate = (x: number, z: number, rot: number, stacked = false) => {
    const g = group(d, x, 0.16, z);
    g.rotation.y = rot;
    box(g, 0.55, 0.32, 0.4, std('#b5874e', 0.85), 0, 0.16, 0);
    for (const yy of [0.08, 0.24]) box(g, 0.57, 0.04, 0.42, std('#8a5f30', 0.85), 0, yy, 0);
    for (let i = 0; i < 4; i++) { const b = bananaMesh(0.85); b.position.set(-0.15 + i * 0.1, 0.36, (i % 2) * 0.08 - 0.04); b.rotation.y = i * 0.9; g.add(b); }
    if (stacked) { const top = group(g, 0, 0.32, 0); box(top, 0.55, 0.32, 0.4, std('#b5874e', 0.85), 0, 0.16, 0); }
    return g;
  };
  crate(1.55, 0.95, 0.2);
  crate(1.55, 0.4, -0.15, true);
  crate(-1.65, 0.3, 0.1);
  // Laternen
  const lampMat = std('#fff2c0', 0.3, 0, { emissive: '#ffcc66', emissiveIntensity: 1.6 });
  for (const x of [-1.7, 1.5]) {
    const l = sphere(d, 0.09, lampMat, x, 1.45, 1.25);
    l.castShadow = false;
  }

  // Verkaufszone vor der Theke
  if (!zoneTex) {
    zoneTex = canvasTexture(256, 128, (ctx) => {
      ctx.fillStyle = 'rgba(0,0,0,0)'; ctx.clearRect(0, 0, 256, 128);
      ctx.strokeStyle = '#ffd21f'; ctx.lineWidth = 10; ctx.setLineDash([22, 14]);
      ctx.strokeRect(8, 8, 240, 112);
      ctx.fillStyle = '#ffd21f'; ctx.font = '900 40px Inter, Arial Black, Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(t('VERKAUF'), 128, 66);
    }, false);
  }
  const zone = add(d, new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1), new THREE.MeshBasicMaterial({ map: zoneTex, transparent: true, depthWrite: false })), -0.2, 0.175, 2.05);
  zone.rotation.x = -Math.PI / 2;
  zone.castShadow = false;
  zone.receiveShadow = false;
  const lamp = lampAt(d, 1.8, 1.2, -1.3);
  return finish(type, d, lamp, 2.6, (c) => {
    const w = c.status === 'working';
    spin.rotation.y += c.dt * (w ? 2.5 : 0.8);
    spin.position.y = 1.65 + Math.sin(c.t * 2) * 0.06;
    drawer.position.z = 0.06 + (w ? Math.max(0, Math.sin(c.t * 10)) * 0.12 : 0);
    (zone.material as THREE.MeshBasicMaterial).opacity = 0.65 + Math.sin(c.t * 3) * 0.3;
  });
}

function buildSell1(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 2, 2, m.green);
  box(d, 1.4, 0.7, 0.5, m.wood, 0, 0.5, 0.45);
  box(d, 1.5, 0.06, 0.6, m.panel, 0, 0.88, 0.45);
  for (const [x, z] of [[-0.7, 0.7], [0.7, 0.7], [-0.7, -0.7], [0.7, -0.7]]) cyl(d, 0.04, 0.04, 1.6, m.steel, x, 0.95, z, 8);
  const aw = add(d, new THREE.Mesh(rbox(1.7, 0.05, 1.7, 0.02), std('#ffffff', 0.7, 0, { map: stripeTex() })), 0, 1.78, 0);
  aw.rotation.x = 0.12;
  const reg = group(d, 0.35, 0.92, 0.45);
  box(reg, 0.35, 0.2, 0.3, m.dark, 0, 0.1, 0);
  const drawer = box(reg, 0.3, 0.06, 0.28, m.steel, 0, 0.02, 0.05);
  box(reg, 0.2, 0.12, 0.02, m.screen, 0, 0.26, -0.08);
  const crates = group(d, -0.3, 0.14, -0.35);
  box(crates, 0.5, 0.35, 0.4, m.wood, 0, 0.18, 0);
  for (let i = 0; i < 3; i++) { const b = bananaMesh(0.8); b.position.set(-0.1 + i * 0.1, 0.4, 0); b.rotation.y = i; crates.add(b); }
  const sign = dollarSign(d, 0.5, 0, 2.25, 0);
  const lamp = lampAt(d, 0.8, 1.0, -0.2);
  return finish(type, d, lamp, 1.8, (c) => {
    const w = c.status === 'working';
    sign.rotation.y += c.dt * (w ? 3 : 0.6);
    drawer.position.z = 0.05 + (w ? Math.max(0, Math.sin(c.t * 10)) * 0.12 : 0);
  });
}

function buildSell2(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 3, 3, m.green);
  box(d, 2.4, 1.4, 1.6, m.panel, -0.1, 0.85, -0.55);
  const roof = add(d, new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 2.5, 3, 1), m.blue), -0.1, 1.55, -0.55);
  roof.rotation.z = Math.PI / 2;
  roof.scale.set(1, 1, 0.55);
  const door = box(d, 1.0, 0.9, 0.05, m.steel, -0.1, 0.6, 0.27);
  // Lastwagen
  const truck = group(d, 0.2, 0.14, 0.9);
  box(truck, 1.3, 0.55, 0.6, m.white, -0.2, 0.45, 0);
  box(truck, 0.45, 0.45, 0.58, m.red, 0.65, 0.38, 0);
  box(truck, 0.02, 0.2, 0.45, m.glass, 0.88, 0.5, 0);
  for (const x of [-0.6, 0.0, 0.6]) for (const z of [-0.3, 0.3]) cyl(truck, 0.13, 0.13, 0.08, m.rubber, x, 0.13, z, 12).rotation.x = Math.PI / 2;
  const sign = dollarSign(d, 0.6, 1.1, 1.9, -0.55);
  const lamp = lampAt(d, 1.2, 1.2, -1.2);
  return finish(type, d, lamp, 2.1, (c) => {
    const w = c.status === 'working';
    sign.rotation.y += c.dt * (w ? 2.5 : 0.5);
    door.position.y = 0.6 + (w ? 0.35 : 0);
    door.scale.y = w ? 0.25 : 1;
    truck.position.y = 0.14 + (w ? Math.abs(Math.sin(c.t * 14)) * 0.015 : 0);
  });
}

function buildSell3(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 3, 3, m.green);
  const colors = [m.red, m.blue, m.orange, m.green];
  for (let i = 0; i < 4; i++) {
    box(d, 1.1, 0.55, 0.55, colors[i], -0.6 + (i % 2) * 0.05, 0.42 + Math.floor(i / 2) * 0.56, -0.8 + (i % 2) * 0.6);
  }
  const crane = group(d, 0.7, 0.14, 0.6);
  box(crane, 0.2, 2.0, 0.2, m.yellow, 0, 1.0, 0);
  const jib = group(crane, 0, 2.0, 0);
  box(jib, 2.0, 0.15, 0.15, m.yellow, -0.5, 0, 0);
  box(jib, 0.3, 0.3, 0.3, m.dark, 0.5, 0.05, 0);
  const hook = group(jib, -1.2, 0, 0);
  cyl(hook, 0.01, 0.01, 0.8, m.dark, 0, -0.4, 0, 4);
  const cont = box(hook, 0.6, 0.3, 0.3, m.purple, 0, -0.9, 0);
  const sign = dollarSign(d, 0.5, -1.1, 1.75, 0.9);
  const lamp = lampAt(d, 1.2, 1.0, -1.2);
  return finish(type, d, lamp, 2.4, (c) => {
    const w = c.status === 'working';
    jib.rotation.y = Math.sin(c.t * (w ? 0.9 : 0.1)) * 1.2;
    cont.position.y = -0.9 + (w ? Math.sin(c.t * 1.8) * 0.3 : 0);
    sign.rotation.y += c.dt * (w ? 2 : 0.4);
  });
}

function buildSell4(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 4, 4, m.green);
  box(d, 3.2, 1.0, 3.2, m.panel, 0, 0.64, 0);
  box(d, 3.22, 0.25, 3.22, m.blue, 0, 1.0, 0);
  cyl(d, 0.8, 1.0, 1.6, m.white, 0, 1.95, 0, 24);
  for (let i = 0; i < 5; i++) cyl(d, 0.81 - i * 0.04, 0.81 - i * 0.04, 0.05, m.glass, 0, 1.4 + i * 0.25, 0, 24);
  const globe = group(d, 0, 3.4, 0);
  add(globe, new THREE.Mesh(new THREE.SphereGeometry(0.65, 36, 26), std('#2f7fd5', 0.4, 0.2)));
  add(globe, new THREE.Mesh(new THREE.SphereGeometry(0.66, 12, 8), std('#3fae4b', 0.6, 0, { wireframe: true })));
  add(globe, new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.035, 16, 80), m.gold)).rotation.x = 1.2;
  const dish = group(d, 1.2, 1.15, -1.2);
  add(dish, new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3), std('#e0e4ea', 0.4, 0.3, { side: THREE.DoubleSide })), 0, 0.5, 0).rotation.x = Math.PI * 0.8;
  cyl(dish, 0.04, 0.04, 0.5, m.dark, 0, 0.25, 0, 6);
  const sign = dollarSign(d, 0.6, -1.2, 1.6, 1.2);
  const lamp = lampAt(d, 1.6, 1.4, 1.6);
  return finish(type, d, lamp, 4, (c) => {
    const w = c.status === 'working';
    globe.rotation.y += c.dt * (w ? 1.2 : 0.2);
    dish.rotation.y += c.dt * 0.4;
    sign.rotation.y += c.dt * (w ? 2 : 0.4);
  });
}

// ================================================================ Lager
function fillBar(p: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number) {
  const g = group(p, x, y, z);
  const fill = box(g, w, h, d, std('#ffd21f', 0.6, 0, { emissive: '#5a4300', emissiveIntensity: 0.4 }), 0, h / 2, 0);
  fill.geometry = fill.geometry.clone().translate(0, -h / 2, 0);
  fill.position.y = 0;
  return fill;
}

function buildBuffer(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 1, 1);
  ports(d, 1, 1, true, true);
  box(d, 0.6, 0.06, 0.7, m.steel, 0, 0.17, 0);
  for (const [x, z, w2, d2] of [[0, 0.32, 0.6, 0.05], [0, -0.32, 0.6, 0.05], [0.28, 0, 0.05, 0.62], [-0.28, 0, 0.05, 0.62]]) box(d, w2, 0.6, d2, m.panelBlue, x, 0.5, z);
  const fill = fillBar(d, 0.52, 0.55, 0.58, 0, 0.2, 0);
  const lamp = lampAt(d, 0.32, 0.9, 0.32);
  return finish(type, d, lamp, 0.8, (c) => { fill.scale.y = Math.max(0.01, c.fill); });
}

function buildStorage(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 2, 2);
  ports(d, 2, 2, true, true);
  for (const x of [-0.55, 0.55]) for (const z of [-0.65, 0.65]) box(d, 0.08, 1.5, 0.08, m.orange, x, 0.9, z);
  const shelves: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    box(d, 1.2, 0.05, 1.4, m.blue, 0, 0.35 + i * 0.5, 0);
    for (let k = 0; k < 6; k++) {
      const cr = box(d, 0.32, 0.3, 0.38, m.cardboard, -0.38 + (k % 3) * 0.38, 0.53 + i * 0.5, -0.3 + Math.floor(k / 3) * 0.6);
      shelves.push(cr);
    }
  }
  const lamp = lampAt(d, 0.85, 1.8, -0.85);
  return finish(type, d, lamp, 1.7, (c) => {
    const n = Math.round(c.fill * shelves.length);
    shelves.forEach((s, i) => { s.visible = i < n; });
  });
}

function buildSilo(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 3, 3);
  ports(d, 3, 3, true, true);
  cyl(d, 1.1, 1.1, 2.6, m.steel, 0, 1.45, 0, 28);
  add(d, new THREE.Mesh(new THREE.ConeGeometry(1.15, 0.6, 28), m.dark), 0, 3.05, 0);
  for (let i = 0; i < 4; i++) cyl(d, 1.12, 1.12, 0.05, m.dark, 0, 0.5 + i * 0.65, 0, 28);
  const gauge = group(d, 0, 0.2, 1.12);
  box(gauge, 0.3, 2.5, 0.04, m.darker, 0, 1.25, 0);
  const fill = fillBar(gauge, 0.24, 2.4, 0.05, 0, 0.05, 0.01);
  const ladder = group(d, 1.12, 0, 0);
  for (let i = 0; i < 12; i++) box(ladder, 0.04, 0.03, 0.3, m.yellow, 0, 0.3 + i * 0.22, 0);
  const lamp = lampAt(d, -1.25, 1.2, -1.25);
  return finish(type, d, lamp, 3.2, (c) => { fill.scale.y = Math.max(0.01, c.fill); });
}

// ================================================================ Logistik
function arrow(p: THREE.Object3D, mat: THREE.Material, x: number, z: number, yaw: number) {
  const a = add(p, new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 12), mat), x, 0.36, z);
  a.rotation.set(0, yaw, -Math.PI / 2);
  return a;
}

// ---------------------------------------------------------------- Knoten: kleine Band-Kreuzungen
// Lokale Richtungen: 0 = vorne (+x), 1 = rechts (+z), 2 = hinten (−x), 3 = links (−z)
const NODE_ARROW = new THREE.ConeGeometry(0.075, 0.17, 12).rotateZ(-Math.PI / 2);
const ARROW_ON = new THREE.MeshBasicMaterial({ color: '#46ff7a' });
const ARROW_IN = new THREE.MeshBasicMaterial({ color: '#7fc8ff' });
const ARROW_OFF = new THREE.MeshBasicMaterial({ color: '#4a4f57' });
const ARROW_PRIO = new THREE.MeshBasicMaterial({ color: '#ffd21f' });

function edgeArrow(p: THREE.Object3D, k: number, outward: boolean, mat: THREE.Material) {
  const yaw = -k * Math.PI / 2 + (outward ? 0 : Math.PI);
  const r = outward ? 0.4 : 0.36;
  const a = new THREE.Mesh(NODE_ARROW, mat);
  a.position.set(Math.cos(-k * Math.PI / 2) * r, 0.26, -Math.sin(-k * Math.PI / 2) * r);
  a.rotation.y = yaw;
  p.add(a);
  return a;
}

// Rohrstutzen mit Farbring an einer Kachelkante (k: 0 vorne, 1 rechts, 2 hinten, 3 links): Förderbänder münden sauber hinein
function stub(d: THREE.Object3D, k: number, r: number, collar: THREE.Material, y = 0.3, len = 0.3) {
  const m = mats();
  const a = -k * Math.PI / 2, cx = Math.cos(a), cz = -Math.sin(a);
  const set = (o: THREE.Mesh) => { if (k % 2 === 0) o.rotation.z = Math.PI / 2; else o.rotation.x = Math.PI / 2; return o; };
  set(cyl(d, r, r, len, m.steel, cx * (0.5 - len / 2), y, cz * (0.5 - len / 2), 16));
  set(cyl(d, r + 0.035, r + 0.035, 0.07, collar, cx * 0.46, y, cz * 0.46, 16));
  set(cyl(d, r + 0.02, r + 0.02, 0.05, m.dark, cx * (0.5 - len + 0.04), y, cz * (0.5 - len + 0.04), 16));
}
// Weißes Kapselgehäuse mit orangem Band (Moon-Sweepers-Stil) in der Mitte eines Knotens
function nodeBody(d: THREE.Object3D, h = 0.26, w = 0.52) {
  const m = mats();
  box(d, w, h, w, m.white, 0, 0.2 + h / 2, 0);
  box(d, w + 0.03, 0.05, w + 0.03, m.orange, 0, 0.2 + h * 0.62, 0);
  box(d, w + 0.03, 0.03, w + 0.03, m.dark, 0, 0.2 + 0.02, 0);
}

function nodeDeck(d: THREE.Group) {
  const m = mats();
  basePlate(d, 1, 1);
  box(d, 0.94, 0.07, 0.6, m.rubber, 0, 0.2, 0);
  box(d, 0.6, 0.07, 0.94, m.rubber, 0, 0.2, 0);
  for (const [x, z] of [[-0.39, -0.39], [0.39, -0.39], [-0.39, 0.39], [0.39, 0.39]]) box(d, 0.16, 0.12, 0.16, m.dark, x, 0.22, z);
  const ringMat = std(BELT_TIERS[0].color, 0.4, 0.5);
  add(d, new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.022, 12, 64).rotateX(Math.PI / 2), ringMat), 0, 0.24, 0);
  let lastTier = 0;
  return (tier = 0) => {
    if (tier === lastTier) return;
    lastTier = tier;
    ringMat.color.set(BELT_TIERS[tier].color);
    ringMat.emissive.set(tier === 4 ? BELT_TIERS[tier].color : '#000000');
  };
}

function buildSplitter(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  const setTier = nodeDeck(d);
  nodeBody(d);
  stub(d, 2, 0.15, m.green); stub(d, 0, 0.12, m.orange); stub(d, 1, 0.12, m.orange); stub(d, 3, 0.12, m.orange);
  // Glaskuppel mit der Weiche darunter
  add(d, new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), m.glass), 0, 0.46, 0);
  const disc = cyl(d, 0.13, 0.13, 0.03, m.orange, 0, 0.5, 0, 16);
  box(disc, 0.26, 0.035, 0.05, m.dark, 0, 0.02, 0);
  edgeArrow(d, 2, false, ARROW_IN);
  const outs = [edgeArrow(d, 0, true, ARROW_ON), edgeArrow(d, 1, true, ARROW_ON), edgeArrow(d, 3, true, ARROW_ON)];
  const lamp = lampAt(d, -0.39, 0.55, -0.39);
  return finish(type, d, lamp, 0.4, (c) => {
    setTier(c.tier);
    const mask = c.outMask ?? 7;
    outs.forEach((a, i) => { a.material = !(mask & (1 << i)) ? ARROW_OFF : c.prio && i === 0 ? ARROW_PRIO : ARROW_ON; });
    disc.rotation.y += c.dt * (c.status === 'working' ? 9 : 0);
  });
}

function buildMerger(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  const setTier = nodeDeck(d);
  nodeBody(d, 0.22);
  stub(d, 2, 0.15, m.green); stub(d, 1, 0.1, m.blueMark); stub(d, 3, 0.1, m.blueMark); stub(d, 0, 0.13, m.orange);
  // Trichter-Einlauf oben: hier fließen die drei Ströme zusammen
  cyl(d, 0.3, 0.13, 0.22, m.steel, 0, 0.56, 0, 20);
  add(d, new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.025, 6, 28).rotateX(Math.PI / 2), m.orange), 0, 0.67, 0);
  const funnel = cyl(d, 0.12, 0.06, 0.05, m.dark, 0, 0.6, 0, 12);
  const ins = [edgeArrow(d, 2, false, ARROW_IN), edgeArrow(d, 1, false, ARROW_IN), edgeArrow(d, 3, false, ARROW_IN)];
  edgeArrow(d, 0, true, ARROW_ON);
  const lamp = lampAt(d, 0.39, 0.55, -0.39);
  return finish(type, d, lamp, 0.4, (c) => {
    setTier(c.tier);
    ins[0].material = c.prio ? ARROW_PRIO : ARROW_IN;
    funnel.rotation.y += c.dt * (c.status === 'working' ? 5 : 0);
  });
}

function buildFilter(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  const setTier = nodeDeck(d);
  nodeBody(d, 0.18);
  stub(d, 2, 0.15, m.green); stub(d, 0, 0.13, m.yellow); stub(d, 1, 0.1, m.orange); stub(d, 3, 0.1, m.orange);
  // Scanner-Bogen über dem Durchlauf mit Leuchtbalken
  for (const z of [-0.3, 0.3]) box(d, 0.07, 0.5, 0.07, m.steel, 0, 0.45, z);
  box(d, 0.1, 0.08, 0.7, m.yellow, 0, 0.72, 0);
  const scan = box(d, 0.06, 0.03, 0.55, std('#7df9ff', 0.3, 0, { emissive: '#19e3ff', emissiveIntensity: 1.4 }), 0, 0.67, 0); scan.castShadow = false;
  edgeArrow(d, 2, false, ARROW_IN);
  const outs = [edgeArrow(d, 0, true, ARROW_PRIO), edgeArrow(d, 1, true, ARROW_ON), edgeArrow(d, 3, true, ARROW_ON)];
  // Schild mit den Farben der durchgelassenen Zustände
  const sign = group(d, -0.39, 0.3, 0.39);
  cyl(sign, 0.02, 0.02, 0.5, m.dark, 0, 0.25, 0, 6);
  box(sign, 0.06, 0.24, 0.34, m.darker, 0, 0.55, 0);
  const swatches = STAGES.map((st, i) => {
    const sw = box(sign, 0.07, 0.04, 0.05, std(st.color, 0.4, 0, { emissive: st.color, emissiveIntensity: 0.6 }), 0.01, 0.46 + Math.floor(i / 5) * 0.08, -0.12 + (i % 5) * 0.06);
    sw.castShadow = false;
    return sw;
  });
  const lamp = lampAt(d, 0.39, 0.55, -0.39);
  let last = -1;
  return finish(type, d, lamp, 0.6, (c) => {
    setTier(c.tier);
    const mask = c.outMask ?? 7;
    outs.forEach((a, i) => { a.material = !(mask & (1 << i)) ? ARROW_OFF : i === 0 ? ARROW_PRIO : ARROW_ON; });
    if (c.filterStage !== last) {
      last = c.filterStage;
      swatches.forEach((sw, i) => { sw.visible = !!((c.filterStage >> i) & 1); });
    }
  });
}

function buildCrossing(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  const setTier = nodeDeck(d);
  // Brücke über der Kreuzung: zwei Ebenen – unten läuft die eine Richtung, oben auf einem Steg die andere
  nodeBody(d, 0.12, 0.5);
  for (const sx of [-0.2, 0.2]) for (const sz of [-0.4, 0.4]) box(d, 0.06, 0.26, 0.06, m.steel, sx, 0.33, sz);
  box(d, 0.5, 0.05, 1.0, m.darker, 0, 0.47, 0);
  box(d, 0.42, 0.015, 0.9, m.rubber, 0, 0.5, 0);
  for (const sx of [-0.24, 0.24]) { box(d, 0.03, 0.03, 1.0, m.yellow, sx, 0.64, 0); for (let i = 0; i < 5; i++) box(d, 0.03, 0.16, 0.03, m.yellow, sx, 0.56, -0.44 + i * 0.22); }
  for (const sz of [-0.5, 0.5]) { const ramp = box(d, 0.5, 0.04, 0.2, m.darker, 0, 0.4, sz * 0.92); ramp.rotation.x = sz > 0 ? 0.35 : -0.35; }
  for (let k = 0; k < 4; k += 2) { stub(d, k, 0.12, m.orange, 0.28); }
  for (let k = 0; k < 4; k++) edgeArrow(d, k, true, ARROW_ON);
  const lamp = lampAt(d, -0.39, 0.55, -0.39);
  return finish(type, d, lamp, 0.7, (c) => { setTier(c.tier); });
}

function buildTunnel(type: string, entrance: boolean): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 1, 1);
  const ramp = box(d, 0.9, 0.08, 0.8, m.darker, 0, 0.3, 0);
  ramp.rotation.z = entrance ? -0.35 : 0.35;
  box(d, 0.1, 0.6, 0.9, m.orange, entrance ? 0.4 : -0.4, 0.45, 0);
  box(d, 0.9, 0.08, 0.1, m.orange, 0, 0.72, 0.42);
  box(d, 0.9, 0.08, 0.1, m.orange, 0, 0.72, -0.42);
  box(d, 0.08, 0.45, 0.75, m.black, entrance ? 0.36 : -0.36, 0.4, 0);
  arrow(d, m.green, entrance ? -0.3 : 0.3, 0, 0);
  const lamp = lampAt(d, entrance ? -0.35 : 0.35, 0.8, -0.35);
  return finish(type, d, lamp, 0.8, () => {});
}

// ================================================================ Fabrik

// ================================================================ Großanlagen (Endgame)
/*
 * Verschmilzt alle unbeweglichen Teile unterhalb von `root` zu einem Objekt pro Material
 * (aus hunderten Draw-Calls werden wenige). Bewegliche Teile in `keep` bleiben einzeln.
 */
type FlatResult = { removed: THREE.Mesh[]; added: { mesh: THREE.Mesh; rep: THREE.Mesh }[] };
function flatten(root: THREE.Object3D, keep: Iterable<THREE.Object3D> = []): FlatResult {
  const res: FlatResult = { removed: [], added: [] };
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  // Gruppiert nach Material + Schattenwurf, damit sich das Aussehen nicht ändert
  const byKey = new Map<string, { mat: THREE.Material; cast: boolean; recv: boolean; list: { mesh: THREE.Mesh; g: THREE.BufferGeometry }[] }>();
  const skip = new Set(keep);
  const walk = (o: THREE.Object3D) => {
    for (const c of [...o.children]) {
      if (skip.has(c)) continue;
      const mesh = c as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      // Nur einfache, unbewegte Teile ohne Kinder; Durchsichtiges bleibt einzeln (Sortierung)
      if (mesh.isMesh && !(mesh as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(mesh.material) && !mesh.children.length
        && mesh.visible && !mat.transparent && !mesh.geometry.morphAttributes.position && mesh.geometry.attributes.position) {
        let g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
        const needUv = !!(mat.map || mat.roughnessMap || mat.bumpMap || mat.normalMap || mat.emissiveMap || mat.alphaMap || mat.metalnessMap);
        for (const name of Object.keys(g.attributes)) {
          if (name === 'position' || name === 'normal') continue;
          if (name === 'uv' && needUv) continue;
          if (name === 'color' && mat.vertexColors) continue;
          g.deleteAttribute(name);
        }
        g.clearGroups();
        if ((needUv && !g.attributes.uv) || !g.attributes.normal) { g.dispose(); walk(c); continue; } // passt nicht zusammen – einzeln lassen
        const key = mat.uuid + (mesh.castShadow ? 'c' : '') + (mesh.receiveShadow ? 'r' : '');
        let k = byKey.get(key);
        if (!k) byKey.set(key, k = { mat, cast: mesh.castShadow, recv: mesh.receiveShadow, list: [] });
        k.list.push({ mesh, g });
        continue;
      }
      walk(c);
    }
  };
  walk(root);
  for (const k of byKey.values()) {
    if (k.list.length < 2) { k.list.forEach((x) => x.g.dispose()); continue; } // lohnt nicht
    const merged = mergeGeometries(k.list.map((x) => x.g));
    k.list.forEach((x) => x.g.dispose());
    if (!merged) continue; // Original-Teile bleiben einfach stehen
    for (const x of k.list) { x.mesh.parent?.remove(x.mesh); res.removed.push(x.mesh); }
    const mesh = new THREE.Mesh(merged, k.mat);
    mesh.castShadow = k.cast; mesh.receiveShadow = k.recv;
    root.add(mesh);
    res.added.push({ mesh, rep: k.list[0].mesh });
  }
  return res;
}

/*
 * Automatisch für jedes Gebäude: findet heraus, welche Teile sich in update() bewegen,
 * ein-/ausblenden oder das Material wechseln (über viele Zustände probiert), und verschmilzt
 * alles andere. Sieht genauso aus, braucht aber nur einen Bruchteil der Draw-Calls.
 */
const PROBES: ModelCtx[] = (() => {
  const out: ModelCtx[] = [];
  const st: Status[] = ['working', 'idle', 'blocked', 'off', 'nopower'];
  let i = 0;
  for (const status of st) for (const t of [0, 0.37, 1.3, 2.9, 5.1, 7.7, 13.3]) {
    i++;
    out.push({ t, dt: 0.05 + (i % 3) * 0.1, status, speed: 1 + (i % 4), fill: (i % 5) / 4, target: i % 2 ? { x: 3 - (i % 7), z: 1 + (i % 3) } : null,
      filterStage: i % 3 === 0 ? 2 : (1 << (i % 12)) | 1, outMask: (i % 7) + 1, tier: i % 5, prio: i % 2 === 0,
      air: { phase: i % 4, t: (i % 9) / 3 }, burn: (i % 4) / 3 });
  }
  return out;
})();
// Pro Gebäudetyp gemerkt: welche Teile (Position in der Baumreihenfolge) verschmolzen wurden und die fertigen Geometrien.
// Die Modelle werden immer gleich aufgebaut – weitere Exemplare sparen sich Probelauf und Verschmelzen und teilen den Grafikspeicher.
const FLAT_CACHE = new Map<string, { count: number; removed: number[]; added: { geo: THREE.BufferGeometry; rep: number; cast: boolean; recv: boolean }[] }>();
function autoFlatten(m: Model, type: string) {
  const list: THREE.Object3D[] = [];
  m.detail.traverse((o) => list.push(o));
  const hit = FLAT_CACHE.get(type);
  if (hit && hit.count === list.length) {
    const reps = hit.added.map((a) => list[a.rep] as THREE.Mesh);
    if (hit.removed.every((i) => (list[i] as THREE.Mesh).isMesh) && reps.every((r) => r && r.isMesh)) {
      for (const i of hit.removed) list[i].parent?.remove(list[i]);
      hit.added.forEach((a, k) => { const mesh = new THREE.Mesh(a.geo, reps[k].material); mesh.castShadow = a.cast; mesh.receiveShadow = a.recv; m.detail.add(mesh); });
      return;
    }
  }
  const res = autoFlattenFull(m);
  if (!res) return;
  const idx = new Map(list.map((o, i) => [o, i]));
  FLAT_CACHE.set(type, { count: list.length, removed: res.removed.map((o) => idx.get(o)!),
    added: res.added.map((a) => ({ geo: a.mesh.geometry, rep: idx.get(a.rep)!, cast: a.mesh.castShadow, recv: a.mesh.receiveShadow })) });
}
function autoFlattenFull(m: Model): FlatResult | null {
  type Snap = { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3; v: boolean; mat: unknown };
  const snaps: Snap[] = [];
  m.detail.traverse((o) => snaps.push({ o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), v: o.visible, mat: (o as THREE.Mesh).material }));
  const moving = new Set<THREE.Object3D>([m.lamp, m.lod, ...m.emitters]);
  for (const c of PROBES) {
    try { m.update(c); } catch { return null; } // im Zweifel nichts verändern
    for (const sn of snaps) {
      const o = sn.o;
      if (moving.has(o)) continue;
      if (!o.position.equals(sn.p) || !o.quaternion.equals(sn.q) || !o.scale.equals(sn.s) || o.visible !== sn.v || (o as THREE.Mesh).material !== sn.mat) moving.add(o);
    }
  }
  // Neu dazugekommene Objekte (zur Laufzeit erzeugt) nicht anfassen
  m.detail.traverse((o) => { if (!snaps.some((sn) => sn.o === o)) moving.add(o); });
  // Zustand zurücksetzen (das erste update in der Welt setzt ohnehin alles neu)
  for (const sn of snaps) { sn.o.position.copy(sn.p); sn.o.quaternion.copy(sn.q); sn.o.scale.copy(sn.s); sn.o.visible = sn.v; }
  // Eltern bewegter Teile müssen als Knoten bleiben – sie werden nicht verschmolzen (nur Blätter werden verschmolzen)
  return flatten(m.detail, moving);
}

// Hilfen: Fachwerk-Träger (Gitterbalken) entlang x, Seil/Stab zwischen zwei Punkten
function truss(p: THREE.Object3D, len: number, hgt: number, wid: number, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const g = group(p, x, y, z);
  for (const sy of [-1, 1]) for (const sz of [-1, 1]) box(g, len, 0.12, 0.12, mat, 0, sy * hgt / 2, sz * wid / 2);
  const n = Math.max(2, Math.round(len / 0.8));
  for (let i = 0; i <= n; i++) {
    const xx = -len / 2 + (i / n) * len;
    for (const sz of [-1, 1]) box(g, 0.07, hgt, 0.07, mat, xx, 0, sz * wid / 2);
    box(g, 0.07, 0.07, wid, mat, xx, hgt / 2, 0);
    if (i < n) for (const sz of [-1, 1]) {
      const d = box(g, Math.hypot(len / n, hgt), 0.06, 0.06, mat, xx + len / n / 2, 0, sz * wid / 2);
      d.rotation.z = (i % 2 ? 1 : -1) * Math.atan2(hgt, len / n);
    }
  }
  return g;
}
function rod(p: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material) {
  const len = a.distanceTo(b);
  const m = add(p, new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), mat));
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}
function railing(p: THREE.Object3D, r: number, y: number, mat: THREE.Material, n = 16) {
  add(p, new THREE.Mesh(new THREE.TorusGeometry(r, 0.03, 6, 48).rotateX(Math.PI / 2), mat), 0, y + 0.45, 0);
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; cyl(p, 0.025, 0.025, 0.45, mat, Math.cos(a) * r, y + 0.22, Math.sin(a) * r, 6); }
}

// ---------------------------------------------------------------- Saugturm (4×4)
function buildTower(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 4, 4);
  ports(d, 4, 4, false, true);
  cyl(d, 1.35, 1.5, 0.6, m.dark, -0.2, 0.45, 0, 32);
  const H = 4.6;
  for (let i = 0; i < 5; i++) {
    const y = 0.75 + i * (H / 5);
    const r = 1.0 - i * 0.06;
    cyl(d, r - 0.03, r, H / 5 - 0.04, i % 2 ? m.white : m.panelBlue, -0.2, y + H / 10, 0, 32);
    add(d, new THREE.Mesh(new THREE.TorusGeometry(r + 0.02, 0.05, 8, 48).rotateX(Math.PI / 2), m.steel), -0.2, y, 0);
  }
  // Leiter und Plattform
  for (const s of [-1, 1]) box(d, 0.05, H, 0.05, m.steel, -0.2 - 1.05, 0.75 + H / 2, s * 0.2);
  for (let i = 0; i < 14; i++) box(d, 0.05, 0.04, 0.4, m.steel, -0.2 - 1.05, 0.9 + i * 0.32, 0);
  const top = 0.75 + H;
  cyl(d, 1.2, 1.2, 0.12, m.dark, -0.2, top, 0, 32);
  const rail = group(d, -0.2, top, 0);
  railing(rail, 1.15, 0.06, m.yellow);
  add(d, new THREE.Mesh(new THREE.SphereGeometry(0.75, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), m.orange), -0.2, top + 0.06, 0);
  // schwenkbarer Saugrüssel
  const yawG = group(d, -0.2, top + 0.3, 0);
  box(yawG, 1.6, 0.35, 0.45, m.orange, 0.9, 0.2, 0);
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(1.6, 0.2, 0), new THREE.Vector3(3.2, 0.1, 0), new THREE.Vector3(4.6, -1.6, 0), new THREE.Vector3(5.2, -3.6, 0)]);
  add(yawG, new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.22, 14, false), m.rubber));
  for (let i = 1; i < 10; i++) {
    const pt = curve.getPoint(i / 10), tg = curve.getTangent(i / 10);
    const ring = add(yawG, new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.035, 6, 20), m.steel), pt.x, pt.y, pt.z);
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tg);
  }
  cyl(yawG, 0.32, 0.22, 0.5, m.orange, 5.2, -3.9, 0, 16);
  const lamp = lampAt(d, 1.5, 1.2, 1.5);
  flatten(yawG);
  flatten(d, [yawG, lamp]);
  return finish(type, d, lamp, 5.6, (c) => {
    const w = c.status === 'working';
    yawG.rotation.y = dampAngle(yawG.rotation.y, w ? yawTo(c.target) : 0, 1.5, c.dt);
    yawG.rotation.z = w ? Math.sin(c.t * 3) * 0.03 : 0;
  });
}

// ---------------------------------------------------------------- Portalkran (5×5)
function buildCrane(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 5, 5);
  ports(d, 5, 5, false, true);
  const H = 6.2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(d, 0.45, H, 0.45, m.yellow, sx * 1.9, H / 2 + 0.15, sz * 1.9);
    box(d, 0.7, 0.3, 0.7, m.dark, sx * 1.9, 0.3, sz * 1.9);
  }
  for (const sz of [-1, 1]) truss(d, 4.3, 0.6, 0.35, m.yellow, 0, H - 0.2, sz * 1.9);
  for (const sx of [-1, 1]) truss(d, 0.35, 0.6, 3.9, m.yellow, sx * 1.9, H - 0.2, 0);
  // Drehkranz und Ausleger
  cyl(d, 1.1, 1.1, 0.35, m.dark, 0, H + 0.3, 0, 32);
  const yawG = group(d, 0, H + 0.5, 0);
  box(yawG, 2.2, 1.2, 1.6, m.orange, -0.8, 0.6, 0);               // Maschinenhaus
  box(yawG, 0.8, 0.8, 1.2, m.glass, 0.6, 0.4, 0.6);               // Kabine
  box(yawG, 1.4, 1.2, 1.4, m.darker, -2.4, 0.4, 0);               // Gegengewicht
  truss(yawG, 9, 0.8, 0.8, m.yellow, 4.2, 0.6, 0);
  const mast = new THREE.Vector3(-0.4, 3.2, 0);
  box(yawG, 0.3, 2.4, 0.3, m.yellow, -0.4, 2.0, 0);
  rod(yawG, mast, new THREE.Vector3(8.4, 1.0, 0), 0.03, m.steel);
  rod(yawG, mast, new THREE.Vector3(-2.8, 1.0, 0), 0.03, m.steel);
  const trolley = group(yawG, 6, 0.05, 0);
  box(trolley, 0.9, 0.35, 1.0, m.dark, 0, 0, 0);
  const cable = add(trolley, new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 6), m.darker));
  const claw = group(trolley, 0, -2, 0);
  box(claw, 0.7, 0.3, 0.7, m.orange, 0, 0, 0);
  const fingers: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) { const f = box(claw, 0.12, 0.7, 0.12, m.dark, Math.cos(i * Math.PI / 2) * 0.32, -0.45, Math.sin(i * Math.PI / 2) * 0.32); fingers.push(f); }
  const load = group(claw, 0, -0.55, 0);
  for (let i = 0; i < 5; i++) { const b = bananaMesh(1); b.position.set((i % 3 - 1) * 0.12, (i > 2 ? 0.08 : 0), (i % 2) * 0.1 - 0.05); b.rotation.y = i; load.add(b); }
  const lamp = lampAt(d, 1.4, 1.2, -1.4);
  flatten(load);
  flatten(yawG, [trolley]);
  flatten(d, [yawG, lamp]);
  return finish(type, d, lamp, 7.5, (c) => {
    const w = c.status === 'working';
    yawG.rotation.y = dampAngle(yawG.rotation.y, w ? yawTo(c.target) : 0, 0.8, c.dt);
    const ph = w ? (c.t * 0.35) % 1 : 0.5;
    // Laufkatze fährt raus, Greifer senkt sich, greift, fährt zurück
    const out = ph < 0.5 ? ease(ph * 2) : 1 - ease((ph - 0.5) * 2);
    trolley.position.x = 1.6 + out * 6.4;
    const drop = Math.max(0, Math.sin(Math.min(1, Math.max(0, (out - 0.75) / 0.25)) * Math.PI)) * 4.5;
    const len = 1.2 + drop;
    claw.position.y = -len - 0.2;
    cable.scale.y = len; cable.position.y = -len / 2;
    const closed = ph > 0.5 ? 1 : 0;
    fingers.forEach((f, i) => { f.rotation.x = (i % 2 ? 1 : -1) * (0.4 - closed * 0.35); });
    load.visible = w && ph > 0.5;
  });
}

// ---------------------------------------------------------------- Schaufelradbagger (6×6)
function buildWheel(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 6, 6);
  ports(d, 6, 6, false, true);
  // Raupenketten
  for (const sz of [-1, 1]) {
    box(d, 5.2, 0.9, 1.3, m.darker, -0.2, 0.65, sz * 2.0);
    for (let i = 0; i < 7; i++) cyl(d, 0.32, 0.32, 1.35, m.dark, -2.6 + i * 0.8, 0.6, sz * 2.0, 16).rotation.x = Math.PI / 2;
    for (let i = 0; i < 18; i++) box(d, 0.18, 0.06, 1.34, m.steel, -2.7 + i * 0.3, 1.12, sz * 2.0);
  }
  box(d, 3.6, 0.6, 3.0, m.dark, -0.2, 1.3, 0);
  cyl(d, 1.5, 1.6, 0.4, m.steel, -0.2, 1.8, 0, 40);
  // drehender Oberbau
  const yawG = group(d, -0.2, 2.0, 0);
  box(yawG, 3.4, 1.8, 2.6, m.yellow, -0.6, 0.9, 0);
  box(yawG, 3.5, 0.15, 2.7, m.dark, -0.6, 1.85, 0);
  box(yawG, 1.0, 1.0, 1.0, m.glass, 0.7, 2.3, 0.9);               // Fahrerkabine oben
  box(yawG, 1.1, 0.1, 1.1, m.dark, 0.7, 2.85, 0.9);
  for (let i = 0; i < 4; i++) box(yawG, 0.06, 0.6, 2.0, m.darker, -2.0 + i * 0.4, 0.9, 1.31);  // Lüftungsgitter
  // Mast mit Abspannseilen
  const mastTop = new THREE.Vector3(-0.6, 6.2, 0);
  for (const sz of [-1, 1]) rod(yawG, new THREE.Vector3(-1.4, 1.8, sz * 0.9), mastTop, 0.12, m.yellow);
  // Gegengewichtsausleger
  truss(yawG, 4.5, 0.7, 1.0, m.yellow, -4.0, 2.2, 0).rotation.z = 0.15;
  box(yawG, 1.6, 1.6, 1.6, m.darker, -6.0, 2.3, 0);
  // Hauptausleger (steigt zum Rad hin an)
  const boom = group(yawG, 0.8, 1.9, 0);
  boom.rotation.z = 0.16;
  truss(boom, 7.6, 0.9, 1.1, m.yellow, 3.8, 0, 0);
  box(boom, 7.4, 0.08, 0.7, m.rubber, 3.7, -0.3, 0);               // Förderband im Ausleger
  rod(yawG, mastTop, new THREE.Vector3(8.0, 3.4, 0), 0.04, m.steel);
  rod(yawG, mastTop, new THREE.Vector3(-6.2, 3.0, 0), 0.04, m.steel);
  // Schaufelrad
  const wheelG = group(boom, 7.8, 0, 0.75);
  const wheel = group(wheelG);
  add(wheel, new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.12, 12, 64), m.dark));
  add(wheel, new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.08, 12, 48), m.steel));
  cyl(wheel, 0.35, 0.35, 0.5, m.yellow, 0, 0, 0, 20).rotation.x = Math.PI / 2;
  const N = 14;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const sp = box(wheel, 1.9, 0.08, 0.08, m.steel, Math.cos(a) * 0.95, Math.sin(a) * 0.95, 0);
    sp.rotation.z = a;
    const bk = group(wheel, Math.cos(a) * 2.0, Math.sin(a) * 2.0, 0);
    bk.rotation.z = a;
    box(bk, 0.55, 0.5, 0.8, m.orange, 0.1, 0, 0);
    for (let k = 0; k < 3; k++) box(bk, 0.08, 0.14, 0.12, m.steel, 0.4, -0.18 + k * 0.18, 0.3);  // Zähne
    if (i % 2 === 0) { const b = bananaMesh(1.2); b.position.set(0.2, 0.05, 0); bk.add(b); }
  }
  const lamp = lampAt(d, 2.5, 1.6, 2.5);
  const beacon = sphere(yawG, 0.12, LAMP_MATS.idle, 0.7, 3.0, 0.9);
  flatten(wheel);
  flatten(boom, [wheelG]);
  flatten(yawG, [boom, beacon]);
  flatten(d, [yawG, lamp]);
  return finish(type, d, lamp, 7.5, (c) => {
    const w = c.status === 'working';
    yawG.rotation.y = dampAngle(yawG.rotation.y, w ? yawTo(c.target) : 0, 0.6, c.dt);
    boom.rotation.z = 0.16 + (w ? Math.sin(c.t * 0.4) * 0.06 : 0);
    wheel.rotation.z -= c.dt * (w ? 1.3 : 0.05);
    beacon.material = w && Math.floor(c.t * 2) % 2 ? LAMP_MATS.idle : LAMP_MATS.off;
  });
}

// ---------------------------------------------------------------- Werke (5×5): Fabrikhallen
const worksLabel = new Map<string, THREE.Texture>();
function buildWorks(type: string, wall: THREE.Material, accent: THREE.Material, label: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 5, 5);
  ports(d, 5, 5, true, true);
  // Halle mit Wellblech-Rippen
  box(d, 3.8, 2.6, 3.9, wall, -0.1, 1.45, 0);
  for (let i = 0; i < 12; i++) for (const sz of [-1, 1]) box(d, 0.08, 2.5, 0.04, m.steel, -1.9 + i * 0.33, 1.45, sz * 1.97);
  box(d, 3.9, 0.18, 4.0, m.dark, -0.1, 2.82, 0);
  // Sheddach (Sägezahn mit Oberlichtern)
  for (let i = 0; i < 4; i++) {
    const r = box(d, 0.95, 0.08, 3.8, accent, -1.5 + i * 0.95, 3.2, 0);
    r.rotation.z = 0.6;
    box(d, 0.05, 0.62, 3.7, m.glass, -1.5 + i * 0.95 + 0.38, 3.18, 0);
  }
  // Rolltor und Firmenschild
  box(d, 0.05, 1.5, 1.6, m.darker, 1.82, 0.95, -0.9);
  for (let i = 0; i < 8; i++) box(d, 0.06, 0.03, 1.55, m.steel, 1.85, 0.3 + i * 0.18, -0.9);
  if (!worksLabel.has(label)) worksLabel.set(label, labelTexture(label, '#ffd21f', '#1b1f27', 'bold 54px Inter, Arial, sans-serif', 512, 96));
  const sign = add(d, new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.6), std('#ffffff', 0.5, 0, { map: worksLabel.get(label)!, emissive: '#332200', emissiveIntensity: 0.3 })), -0.1, 2.45, 1.98);
  void sign;
  // Schornsteine, Silos, Rohre
  const ch1 = cyl(d, 0.22, 0.3, 2.6, m.brick, -1.5, 4.0, -1.5, 16);
  const ch2 = cyl(d, 0.18, 0.25, 2.1, m.brick, -0.6, 3.75, -1.5, 16);
  for (const c2 of [ch1, ch2]) add(c2, new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.05, 8, 24).rotateX(Math.PI / 2), m.steel), 0, 0.9, 0);
  const em1 = group(d, -1.5, 5.4, -1.5), em2 = group(d, -0.6, 4.9, -1.5);
  for (const [x, z] of [[1.2, 1.6], [0.4, 1.6]] as const) {
    cyl(d, 0.42, 0.42, 2.2, accent, x, 1.25, z + 0.55, 24);
    add(d, new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.4, 24), accent), x, 2.55, z + 0.55);
  }
  for (let i = 0; i < 3; i++) cyl(d, 0.08, 0.08, 3.6, m.steel, -0.1, 3.0 + i * 0.18, -2.05 + 0.0, 10).rotation.z = Math.PI / 2;
  // Lüfter auf dem Dach
  const fans: THREE.Object3D[] = [];
  for (const x of [-1.2, 0.6]) {
    cyl(d, 0.35, 0.35, 0.25, m.dark, x, 3.5, 0.9, 20);
    const f = group(d, x, 3.64, 0.9);
    for (let k = 0; k < 4; k++) box(f, 0.6, 0.02, 0.12, m.steel, 0, 0, 0).rotation.y = k * Math.PI / 4;
    fans.push(f);
  }
  const lamp = lampAt(d, 2.2, 1.4, 2.2);
  flatten(d, [lamp, em1, em2, ...fans]);
  return finish(type, d, lamp, 3.4, (c) => {
    const w = c.status === 'working';
    for (const f of fans) f.rotation.y += c.dt * (w ? 9 : 0.5);
  }, [em1, em2]);
}

// ---------------------------------------------------------------- Bananen-Fusionsreaktor (9×9): Kraftwerk
function hyperboloid(rBottom: number, rWaist: number, rTop: number, h: number, waistAt: number) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const y = (i / 24) * h;
    const t = (y - waistAt) / (y < waistAt ? waistAt : h - waistAt);
    const edge = y < waistAt ? rBottom : rTop;
    const r = Math.sqrt(rWaist * rWaist + (edge * edge - rWaist * rWaist) * t * t);
    pts.push(new THREE.Vector2(r, y));
  }
  return new THREE.LatheGeometry(pts, 48);
}
let concreteMat: THREE.MeshStandardMaterial | null = null;
function buildReactor(type: string): Model {
  const m = mats();
  if (!concreteMat) concreteMat = std('#c8c4bb', 0.9, 0, { map: (m.panel as THREE.MeshStandardMaterial).map, side: THREE.DoubleSide });
  const d = new THREE.Group();
  basePlate(d, 15, 15);
  ports(d, 15, 15, true, true);
  // zwei Kühltürme
  const emitters: THREE.Object3D[] = [];
  for (const z of [-2.3, 2.3]) {
    const t = add(d, new THREE.Mesh(hyperboloid(2.05, 1.3, 1.5, 13, 9.2), concreteMat!), 1.9, 0.15, z);
    void t;
    add(d, new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.07, 8, 48).rotateX(Math.PI / 2), m.dark), 1.9, 13.12, z);
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; box(d, 0.18, 0.5, 0.18, m.dark, 1.9 + Math.cos(a) * 1.9, 0.4, z + Math.sin(a) * 1.9); }
    // rot-weiße Warnstreifen oben
    add(d, new THREE.Mesh(new THREE.CylinderGeometry(1.51, 1.49, 0.5, 48, 1, true), m.red), 1.9, 12.55, z);
    emitters.push(group(d, 1.9, 13.4, z), group(d, 1.9, 14.2, z));
  }
  // Reaktorkuppel
  cyl(d, 1.7, 1.75, 2.2, m.white, -2.2, 1.25, -1.6, 48);
  add(d, new THREE.Mesh(new THREE.SphereGeometry(1.7, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), m.white), -2.2, 2.35, -1.6);
  add(d, new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.08, 8, 64).rotateX(Math.PI / 2), m.yellow), -2.2, 2.3, -1.6);
  const coreMat = std('#7df9ff', 0.2, 0, { emissive: '#19e3ff', emissiveIntensity: 1.6 });
  const core = add(d, new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.9, 32, 1, true, -0.6, 1.2), coreMat), -2.2, 1.4, -1.6);
  void core;
  // Turbinenhalle mit Generatoren
  box(d, 3.0, 2.0, 2.4, m.panelBlue, -2.4, 1.15, 2.0);
  box(d, 3.1, 0.15, 2.5, m.dark, -2.4, 2.2, 2.0);
  for (let i = 0; i < 6; i++) box(d, 0.06, 1.9, 0.04, m.steel, -3.8 + i * 0.55, 1.15, 3.22);
  if (!worksLabel.has('KRAFTWERK')) worksLabel.set('KRAFTWERK', labelTexture('BANANEN-KRAFTWERK', '#7df9ff', '#10161f', 'bold 46px Inter, Arial, sans-serif', 512, 80));
  add(d, new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.45), std('#ffffff', 0.4, 0, { map: worksLabel.get('KRAFTWERK')!, emissive: '#0a3a44', emissiveIntensity: 0.6 })), -2.4, 1.75, 3.23);
  const turb: THREE.Object3D[] = [];
  for (const x of [-3.2, -1.6]) {
    cyl(d, 0.45, 0.45, 0.9, m.steel, x, 2.75, 2.0, 24).rotation.z = Math.PI / 2;
    const g = gear(d, 0.4, m.gold, x + 0.5, 2.75, 2.0);
    g.rotation.y = Math.PI / 2;
    turb.push(g);
  }
  // Rohrleitungen Kuppel -> Türme, Turbine -> Türme
  const pipe = (a: THREE.Vector3, b: THREE.Vector3) => { rod(d, a, b, 0.16, m.steel); };
  pipe(new THREE.Vector3(-0.5, 1.6, -1.6), new THREE.Vector3(0.2, 1.6, -2.3));
  pipe(new THREE.Vector3(-0.9, 1.0, 2.0), new THREE.Vector3(0.2, 1.0, 2.3));
  pipe(new THREE.Vector3(-2.2, 2.0, 0.2), new THREE.Vector3(-2.2, 2.0, 0.8));
  for (const z of [-0.5, 0.5]) pipe(new THREE.Vector3(-4.0, 0.5, z), new THREE.Vector3(3.8, 0.5, z));
  // Hochspannungsmast
  for (const sx of [-1, 1]) rod(d, new THREE.Vector3(3.6 + sx * 0.35, 0.2, -4.0), new THREE.Vector3(3.6, 3.6, -4.0), 0.05, m.steel);
  box(d, 1.2, 0.08, 0.08, m.steel, 3.6, 3.2, -4.0);
  const lamp = lampAt(d, -4.0, 2.4, -4.0);
  const warn: THREE.Mesh[] = [];
  for (const [x, z] of [[-4, 4], [4, 4], [-4, -4]] as const) { const l = sphere(d, 0.12, LAMP_MATS.off, x, 2.6, z); l.castShadow = false; cyl(d, 0.03, 0.03, 2.4, m.dark, x, 1.3, z, 6); warn.push(l); }
  flatten(d, [lamp, ...warn, ...turb, ...emitters]);
  return finish(type, d, lamp, 14, (c) => {
    const w = c.status === 'working';
    coreMat.emissiveIntensity = w ? 1.4 + Math.sin(c.t * 4) * 0.6 : 0.4;
    for (const g of turb) g.rotation.x += c.dt * (w ? 6 : 0.3);
    warn.forEach((l, i) => { l.material = w && Math.floor(c.t * 1.5 + i) % 2 ? LAMP_MATS.blocked : LAMP_MATS.off; });
  }, emitters);
}

// ---------------------------------------------------------------- Bananen-Raumhafen (6×6)
// Solarpanel: glänzendes Silizium unter Glas mit Klarlack und Sonnen-Reflexion
// Solarzellen-Muster: dunkelblaue Zellen mit feinen Silberbahnen (Busbars), Zellfugen und Alurahmen
let solarTex: THREE.Texture | null = null;
function solarCells(): THREE.Texture {
  if (solarTex) return solarTex;
  solarTex = canvasTexture(512, 512, (ctx) => {
    ctx.fillStyle = '#8a94a3'; ctx.fillRect(0, 0, 512, 512);           // Rahmen / Fugen
    const cols = 6, rows = 8, pad = 14, gap = 5;
    const cw = (512 - pad * 2 - gap * (cols - 1)) / cols, ch = (512 - pad * 2 - gap * (rows - 1)) / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = pad + c * (cw + gap), y = pad + r * (ch + gap);
      const g = ctx.createLinearGradient(x, y, x + cw, y + ch);
      g.addColorStop(0, '#132c5e'); g.addColorStop(0.5, '#0c1f48'); g.addColorStop(1, '#16336c');
      ctx.fillStyle = g; ctx.fillRect(x, y, cw, ch);
      // abgeschrägte Ecken der monokristallinen Zellen
      ctx.fillStyle = '#8a94a3';
      const k = 6;
      for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + cw, y, -1, 1], [x, y + ch, 1, -1], [x + cw, y + ch, -1, -1]] as const) {
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + dx * k, cy); ctx.lineTo(cx, cy + dy * k); ctx.closePath(); ctx.fill();
      }
      // feine Leiterbahnen quer, zwei Busbars längs
      ctx.strokeStyle = 'rgba(200,215,235,0.28)'; ctx.lineWidth = 1;
      for (let i = 1; i < 9; i++) { ctx.beginPath(); ctx.moveTo(x, y + i * ch / 9); ctx.lineTo(x + cw, y + i * ch / 9); ctx.stroke(); }
      ctx.fillStyle = 'rgba(225,232,242,0.85)';
      ctx.fillRect(x + cw * 0.3 - 1.5, y, 3, ch); ctx.fillRect(x + cw * 0.7 - 1.5, y, 3, ch);
    }
    ctx.strokeStyle = '#8e98a6'; ctx.lineWidth = 10; ctx.strokeRect(5, 5, 502, 502);  // Alurahmen
  }, false);
  return solarTex;
}
// Solarpanel: Zellen-Muster unter Glas mit Klarlack und Sonnen-Reflexion
function solarGlass(color: string): THREE.MeshPhysicalMaterial {
  void color;
  return new THREE.MeshPhysicalMaterial({ color: '#ffffff', map: solarCells(), roughness: 0.3, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.9, emissive: '#0a1a40', emissiveIntensity: 0.25 });
}
// ---------------------------------------------------------------- Strom: Solarfeld (3×3) und Schalen-Kraftwerk (5×5)
function buildSolarMini(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 1, 1, m.darker);
  const panelMat = solarGlass('#1d3b73');
  const g = group(d, 0, 0.3, 0);
  const p = box(g, 0.8, 0.04, 0.7, panelMat, 0, 0.18, 0); p.rotation.x = -0.5;
  box(g, 0.05, 0.28, 0.05, m.steel, 0, 0.05, 0.12);
  const lamp = lampAt(d, 0.38, 0.25, -0.38);
  flatten(d, [lamp]);
  return finish(type, d, lamp, 0.6, (c) => { panelMat.emissiveIntensity = c.status === 'working' ? 0.3 + Math.sin(c.t * 1.5) * 0.1 : 0.05; });
}

function buildSolar(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 3, 3, m.darker);
  const panelMat = solarGlass('#1d3b73');
  const panels: THREE.Object3D[] = [];
  for (const z of [-0.85, 0.85]) for (const x of [-0.78, 0, 0.78]) {
    const g = group(d, x, 0.55, z);
    const p = box(g, 0.7, 0.05, 1.2, panelMat, 0, 0.3, 0); p.rotation.x = -0.5;
    box(g, 0.06, 0.55, 0.06, m.steel, 0, 0.1, 0.1);
    panels.push(g);
  }
  const lamp = lampAt(d, 1.3, 0.9, -1.3);
  flatten(d, [lamp]);
  return finish(type, d, lamp, 1.0, (c) => { const w = c.status === 'working'; panelMat.emissiveIntensity = w ? 0.3 + Math.sin(c.t * 1.5) * 0.1 : 0.05; });
}

function buildSolarPark(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 5, 5, m.darker);
  const panelMat = solarGlass('#1b3a78');
  const frameMat = m.steel;
  const rows: THREE.Object3D[] = [];
  for (const z of [-1.55, -0.45, 0.65]) {
    const row = group(d, 0, 0.5, z);
    for (const x of [-1.6, -0.55, 0.5, 1.55]) {
      const p = box(row, 0.95, 0.05, 0.85, panelMat, x, 0.2, 0); p.rotation.x = -0.45;
      box(row, 0.97, 0.025, 0.02, m.white, x, 0.205, 0.02).rotation.x = -0.45;
      cyl(row, 0.035, 0.035, 0.42, frameMat, x, 0.02, 0.2, 8);
    }
    rows.push(row);
  }
  // Wechselrichter-Container mit Gitter und Warnlicht
  box(d, 1.5, 0.9, 0.8, m.panelBlue, -1.0, 0.65, 1.85);
  box(d, 1.56, 0.06, 0.86, m.dark, -1.0, 1.13, 1.85);
  for (let i = 0; i < 5; i++) box(d, 0.05, 0.5, 0.02, m.steel, -1.45 + i * 0.22, 0.65, 2.27);
  box(d, 0.5, 0.7, 0.5, m.panel, 1.3, 0.55, 1.9);
  const lamp = lampAt(d, 2.1, 0.9, 2.0);
  flatten(d, [lamp]);
  return finish(type, d, lamp, 1.3, (c) => {
    const w = c.status === 'working';
    panelMat.emissiveIntensity = w ? 0.3 + Math.sin(c.t * 1.2) * 0.1 : 0.05;
    rows.forEach((r, i) => { r.rotation.x = w ? Math.sin(c.t * 0.25 + i * 0.4) * 0.08 : 0; });
  });
}

function buildBurner(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 5, 5);
  const tank = cyl(d, 1.3, 1.3, 2.2, m.steel, -0.8, 1.2, 0.5, 32);
  void tank;
  add(d, new THREE.Mesh(new THREE.SphereGeometry(1.3, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), m.steel), -0.8, 2.3, 0.5);
  add(d, new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.07, 8, 48).rotateX(Math.PI / 2), m.yellow), -0.8, 1.2, 0.5);
  box(d, 2.2, 1.6, 1.8, m.panelBlue, 1.1, 0.95, -1.2);
  box(d, 2.3, 0.1, 1.9, m.dark, 1.1, 1.8, -1.2);
  // Schornstein mit Warnstreifen
  cyl(d, 0.45, 0.6, 5.5, m.white, 1.5, 2.9, 1.3, 20);
  add(d, new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.5, 0.5, 20, 1, true), m.red), 1.5, 5.3, 1.3);
  const em = group(d, 1.5, 5.8, 1.3);
  const gen = cyl(d, 0.5, 0.5, 1.2, m.steel, 1.2, 0.8, -1.2, 20); gen.rotation.z = Math.PI / 2;
  const rotor = gear(d, 0.4, m.gold, 1.9, 0.8, -1.2); rotor.rotation.y = Math.PI / 2;
  rod(d, new THREE.Vector3(-0.8, 1.9, 0.5), new THREE.Vector3(1.3, 3.6, 1.3), 0.14, m.steel);
  const lamp = lampAt(d, -2.0, 2.0, -2.0);
  flatten(d, [lamp, em, rotor]);
  return finish(type, d, lamp, 6.0, (c) => { const w = c.status === 'working'; rotor.rotation.x += c.dt * (w ? 8 : 0.3); }, [em]);
}

function buildBiogen(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 2, 2, m.tread);
  // Liegender Kessel mit Kupferbändern
  const boiler = cyl(d, 0.42, 0.42, 1.45, m.steel, 0, 0.78, -0.4, 28); boiler.rotation.z = Math.PI / 2;
  for (const bx of [-0.5, 0, 0.5]) { const band = cyl(d, 0.44, 0.44, 0.08, m.copper, bx, 0.78, -0.4, 28); band.rotation.z = Math.PI / 2; }
  for (const bx of [-0.78, 0.78]) { const cap = cyl(d, 0.3, 0.42, 0.1, m.dark, bx, 0.78, -0.4, 24); cap.rotation.z = Math.PI / 2; }
  // Füllschacht vorn links: Trichter voller Bananen
  box(d, 0.7, 0.55, 0.7, m.green, -0.45, 0.4, 0.5);
  cyl(d, 0.5, 0.22, 0.5, m.yellow, -0.45, 0.95, 0.5, 24);
  const fruit: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const b = add(d, new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.3, 4, 8), m.banana), -0.45 + Math.cos(i * 1.05) * 0.22, 1.28 + (i % 2) * 0.05, 0.5 + Math.sin(i * 1.05) * 0.22);
    b.rotation.set(Math.PI / 2, 0, i * 1.1); fruit.push(b);
  }
  rod(d, new THREE.Vector3(-0.45, 0.75, 0.3), new THREE.Vector3(-0.3, 0.8, -0.2), 0.09, m.steel);
  // Generator-Block mit goldenem Rotor
  box(d, 0.75, 0.62, 0.75, m.panelBlue, 0.5, 0.43, 0.5);
  box(d, 0.8, 0.07, 0.8, m.dark, 0.5, 0.76, 0.5);
  const rotor = gear(d, 0.28, m.gold, 0.5, 0.8, 0.5); rotor.rotation.x = Math.PI / 2;
  const bolt = box(d, 0.14, 0.34, 0.03, m.yellow, 0.5, 0.45, 0.89);
  void bolt;
  // Schornstein mit Warnband
  cyl(d, 0.17, 0.2, 1.3, m.white, 0.7, 1.45, -0.55, 20);
  add(d, new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.16, 20, 1, true), m.red), 0.7, 2.0, -0.55);
  const em = group(d, 0.7, 2.15, -0.55);
  const lamp = lampAt(d, -0.85, 0.5, -0.85);
  flatten(d, [lamp, em, rotor, ...fruit]);
  return finish(type, d, lamp, 2.2, (c) => {
    const w = c.status === 'working';
    rotor.rotation.z += c.dt * (w ? 9 : 0.2);
    fruit.forEach((f, i) => { f.position.y = 1.28 + (i % 2) * 0.05 + (w ? Math.sin(c.t * 6 + i) * 0.025 : 0); });
  }, [em]);
}

function buildBattery(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  const big = type === 'bigbattery';
  const n = big ? 5 : 3;
  basePlate(d, n, n);
  const leds: THREE.Mesh[] = [];
  const boltTex = canvasTexture(128, 128, (ctx) => {
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = '#ffd21f';
    ctx.beginPath(); ctx.moveTo(74, 8); ctx.lineTo(30, 72); ctx.lineTo(60, 72); ctx.lineTo(48, 120); ctx.lineTo(98, 52); ctx.lineTo(68, 52); ctx.closePath(); ctx.fill();
  });
  const boltMat = new THREE.MeshBasicMaterial({ map: boltTex, transparent: true });
  // Ein Batteriecontainer: weißer Körper, grüner Streifen, Lüfter auf dem Dach, Ladeanzeige aus Leuchtsegmenten
  const container = (len: number, cx: number, cz: number, face: number) => {
    const g = group(d, cx, 0, cz);
    g.rotation.y = face;
    const H = 1.55, D = 1.25;
    box(g, len, H, D, m.white, 0, 0.3 + H / 2, 0);
    box(g, len + 0.08, 0.14, D + 0.08, m.dark, 0, 0.3 + H + 0.05, 0);       // Dachrahmen
    box(g, len + 0.08, 0.14, D + 0.08, m.dark, 0, 0.36, 0);                  // Bodenrahmen
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.16, H, 0.16, m.steel, sx * (len / 2), 0.3 + H / 2, sz * (D / 2));
    box(g, len * 0.9, 0.16, 0.02, m.green, 0, 0.3 + H * 0.72, D / 2 + 0.01); // grüner Streifen
    // Ladeanzeige
    const segs = Math.max(6, Math.round(len * 3.2));
    for (let k = 0; k < segs; k++) {
      const mat = new THREE.MeshStandardMaterial({ color: '#7dff9a', emissive: '#2bff6a', emissiveIntensity: 1, roughness: 0.3 });
      const led = new THREE.Mesh(new THREE.BoxGeometry((len * 0.8) / segs - 0.04, 0.2, 0.05), mat);
      led.position.set(-len * 0.4 + ((k + 0.5) * len * 0.8) / segs, 0.3 + H * 0.4, D / 2 + 0.03);
      g.add(led); leds.push(led);
    }
    box(g, len * 0.82, 0.3, 0.03, m.black, 0, 0.3 + H * 0.4, D / 2 + 0.005);      // Anzeigenblende
    // Blitz-Zeichen
    const bolt = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55), boltMat);
    bolt.position.set(-len * 0.34, 0.3 + H * 0.72 + 0.4, D / 2 + 0.02); g.add(bolt);
    // Lüfter auf dem Dach
    for (let k = 0; k < Math.max(1, Math.round(len / 1.2)); k++) {
      const fx = -len / 2 + (len / Math.max(1, Math.round(len / 1.2))) * (k + 0.5);
      cyl(g, 0.3, 0.3, 0.08, m.darker, fx, 0.3 + H + 0.16, 0, 16);
      box(g, 0.5, 0.03, 0.08, m.steel, fx, 0.3 + H + 0.22, 0);
      box(g, 0.08, 0.03, 0.5, m.steel, fx, 0.3 + H + 0.22, 0);
    }
    // Türgriffe
    box(g, 0.05, 0.5, 0.05, m.steel, len / 2 - 0.5, 0.3 + H * 0.45, -D / 2 - 0.02);
    return g;
  };
  if (big) {
    container(4.2, 0, -1.25, Math.PI);
    container(4.2, 0, 1.25, 0);
    // Trafo + Kabel zur Mitte
    box(d, 0.9, 1.0, 0.9, m.panelBlue, 2.45, 0.8, 0);
    cyl(d, 0.07, 0.07, 0.6, m.copper, 2.2, 1.5, 0.2, 8); cyl(d, 0.07, 0.07, 0.6, m.copper, 2.45, 1.5, 0, 8); cyl(d, 0.07, 0.07, 0.6, m.copper, 2.7, 1.5, -0.2, 8);
    box(d, 0.5, 0.06, 1.6, m.rubber, 1.8, 0.35, 0);
  } else {
    container(2.3, 0, -0.3, 0);
    box(d, 0.7, 0.9, 0.5, m.panelBlue, 0.7, 0.75, 1.0);                     // Schaltschrank
    box(d, 0.5, 0.08, 0.02, m.black, 0.7, 1.0, 1.26);
  }
  const lamp = lampAt(d, -n / 2 + 0.3, 1.9, -n / 2 + 0.3);
  flatten(d, [lamp, ...leds]);
  return finish(type, d, lamp, 3.4, (c) => {
    for (let k = 0; k < leds.length; k++) {
      const mat = leds[k].material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.35 + 1.3 * (0.5 + 0.5 * Math.sin(c.t * 2.4 - k * 0.55));
    }
  }, []);
}

function buildPort(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 11, 11);
  const S = 2.6; // Maßstab der Rakete: ~14 Felder hoch (≈ 25 m bei 1,75 m pro Feld)
  // Startplatz mit Flammenschacht
  cyl(d, 2.15, 2.35, 0.45, m.dark, 0.5, 0.37, 0, 48);
  add(d, new THREE.Mesh(new THREE.RingGeometry(1.55, 2.0, 48).rotateX(-Math.PI / 2), m.hazard), 0.5, 0.61, 0);
  cyl(d, 0.95, 0.95, 0.05, m.darker, 0.5, 0.62, 0, 32);
  // Startturm (Gitter) – ragt über die Hallenwand
  const TH = 16;
  const tw = group(d, -2.05, 0, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(tw, 0.14, TH, 0.14, m.red, sx * 0.4, TH / 2 + 0.15, sz * 0.4);
  for (let i = 0; i < 28; i++) {
    const y = 0.6 + i * 0.56;
    box(tw, 0.9, 0.07, 0.07, m.red, 0, y, 0.4); box(tw, 0.9, 0.07, 0.07, m.red, 0, y, -0.4);
    box(tw, 0.07, 0.07, 0.9, m.red, 0.4, y, 0); box(tw, 0.07, 0.07, 0.9, m.red, -0.4, y, 0);
  }
  for (const y of [4.5, 9, 13]) box(tw, 1.7, 0.16, 0.32, m.steel, 1.15, y, 0);   // Versorgungsarme zur Rakete
  sphere(tw, 0.14, LAMP_MATS.blocked, 0, TH + 0.25, 0).castShadow = false;        // Warnlicht oben
  // Rakete (fliegt regelmäßig los)
  const rocket = group(d, 0.5, 0.6, 0);
  rocket.scale.setScalar(S);
  cyl(rocket, 0.42, 0.42, 3.2, m.white, 0, 1.9, 0, 32);
  add(rocket, new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.1, 32), m.yellow), 0, 4.05, 0);
  add(rocket, new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.05, 8, 32).rotateX(Math.PI / 2), m.dark), 0, 2.6, 0);
  add(rocket, new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.03, 8, 32).rotateX(Math.PI / 2), m.dark), 0, 1.2, 0);
  for (let k = 0; k < 4; k++) { const f = box(rocket, 0.08, 0.8, 0.6, m.red, 0, 0.55, 0); f.rotation.y = k * Math.PI / 2; f.position.set(Math.cos(k * Math.PI / 2) * 0.45, 0.55, Math.sin(k * Math.PI / 2) * 0.45); }
  for (let k = 0; k < 4; k++) cyl(rocket, 0.12, 0.16, 0.25, m.darker, Math.cos(k * Math.PI / 2 + 0.78) * 0.2, 0.2, Math.sin(k * Math.PI / 2 + 0.78) * 0.2, 12); // Triebwerksdüsen
  const bb = bananaMesh(2.4); bb.position.set(0.43, 2.0, 0); bb.rotation.z = Math.PI / 2; rocket.add(bb);
  const flameMat = std('#ffb347', 0.3, 0, { emissive: '#ff7a00', emissiveIntensity: 2.2, transparent: true, opacity: 0.9 });
  const flame = add(rocket, new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.6, 20).rotateX(Math.PI), flameMat), 0, -0.6, 0);
  flame.castShadow = false;
  const smoke = group(d, 0.5, 0.8, 0);
  // Container-Stapel und Leitstand an den Ecken
  const cols = [m.red, m.blue, m.green, m.orange, m.panelBlue, m.yellow];
  let k2 = 0;
  for (const z of [-2.65, 2.65]) for (let i = 0; i < 2; i++) for (let h = 0; h < (i ? 2 : 3); h++) box(d, 1.1, 0.5, 0.5, cols[(k2++) % cols.length], -2.4 + i * 1.2 + (z > 0 ? 0 : 0), 0.42 + h * 0.52, z);
  box(d, 1.0, 1.0, 0.8, m.panel, 2.45, 0.65, -2.55);
  box(d, 0.8, 0.4, 0.04, m.screen, 2.45, 0.9, -2.13);
  const dish = group(d, 2.45, 1.4, -2.55);
  add(dish, new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 10, 0, Math.PI * 2, 0, Math.PI / 3), std('#e0e4ea', 0.4, 0.3, { side: THREE.DoubleSide })), 0, 0.2, 0).rotation.x = 2.4;
  const lamp = lampAt(d, 2.6, 1.4, 2.6);
  flatten(rocket, [flame]);
  flatten(d, [lamp, rocket, dish, smoke]);
  let cycle = 0;
  return finish(type, d, lamp, 16, (c) => {
    const w = c.status === 'working';
    dish.rotation.y += c.dt * 0.5;
    if (w || cycle > 0) cycle += c.dt;
    if (cycle > 11) cycle = 0;
    // 0–3 s: Countdown (Flamme flackert), 3–8 s: Start, 8–11 s: neue Rakete fährt aus dem Boden hoch
    if (cycle < 3) { rocket.position.y = 0.6; flame.visible = w && cycle > 1.8; flame.scale.setScalar(0.6 + Math.random() * 0.3); }
    else if (cycle < 8) { const t = cycle - 3; rocket.position.y = 0.6 + t * t * 6; flame.visible = true; flame.scale.set(1, 1.2 + Math.random() * 0.5, 1); }
    else { rocket.position.y = 0.6 - (11 - cycle) * 5.5; flame.visible = false; }
    rocket.visible = rocket.position.y < 160;
  }, [smoke]);
}

// ================================================================ Banane + 1 Zutat: Rezept-Maschinen
// Zutaten-Markierungen über den Seitentrichtern (Port B): zeigen, welche Zutaten die Maschine annimmt.
function ingredientTags(d: THREE.Group, type: string, w: number, h: number) {
  const ings = [...new Set(RECIPES.filter((r) => r.machine === type).map((r) => r.ing))];
  const mainRow = Math.floor(h / 2);
  for (let ly = 0; ly < h; ly++) {
    if (ly === mainRow) continue;
    const z = ly + 0.5 - h / 2;
    ings.forEach((ing, i) => {
      const col = INGREDIENTS[ing - ING_BASE].color;
      const mat = std(col, 0.35, 0.1, { emissive: col, emissiveIntensity: 0.55 });
      const a = (i / ings.length) * Math.PI * 2;
      const r = ings.length > 1 ? 0.15 : 0;
      add(d, new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mat), -w / 2 + 0.15 + Math.cos(a) * r, 0.16 + 0.78, z + Math.sin(a) * r);
    });
  }
}

function buildBlender(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  machineBody(d, 2, 2, 0.6, m.panel);
  ingredientTags(d, type, 2, 2);
  // Rührschüssel mit Spiralrührer unter einer Glashaube
  cyl(d, 0.5, 0.42, 0.34, m.steel, 0.15, 0.95, 0.05, 24);
  const stir = group(d, 0.15, 0.95, 0.05);
  cyl(stir, 0.03, 0.03, 0.5, m.steel, 0, 0.1, 0, 8);
  for (let k = 0; k < 2; k++) box(stir, 0.5, 0.05, 0.1, m.yellow, 0, -0.04, 0).rotation.y = k * Math.PI / 2;
  const dome = add(d, new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), m.glass), 0.15, 1.12, 0.05);
  void dome;
  cyl(d, 0.07, 0.07, 0.5, m.steel, -0.45, 1.0, -0.45, 10);   // Zulaufrohr vom Trichter
  const mix = sphere(d, 0.2, m.cream, 0.15, 1.02, 0.05); mix.scale.set(1.3, 0.35, 1.3);
  const lamp = lampAt(d, -0.75, 1.3, 0.75);
  return finish(type, d, lamp, 1.1, (c) => {
    const w = c.status === 'working';
    stir.rotation.y += c.dt * (w ? 9 : 0);
    mix.visible = w;
  });
}

function buildRefiner(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  machineBody(d, 2, 2, 0.7, m.panelBlue);
  ingredientTags(d, type, 2, 2);
  // Gläserne Glasiertrommel: innen rühren Paddel in flüssiger Glasur, außen laufen Rippen mit – man sieht sie drehen
  const glaze = std('#6b3a22', 0.15, 0.05, { emissive: '#2a1000', emissiveIntensity: 0.4 });
  const dg = group(d, 0.15, 1.12, 0.05);
  const shell = cyl(dg, 0.38, 0.38, 1.05, m.glass, 0, 0, 0, 24); shell.rotation.z = Math.PI / 2;
  const fill = cyl(dg, 0.3, 0.3, 0.9, glaze, 0, -0.04, 0, 20); fill.rotation.z = Math.PI / 2;
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    const rib = box(dg, 1.0, 0.07, 0.1, m.copper, 0, Math.cos(a) * 0.4, Math.sin(a) * 0.4); rib.rotation.x = -a;
    const pad = box(dg, 0.85, 0.05, 0.22, m.yellow, 0, Math.cos(a) * 0.17, Math.sin(a) * 0.17); pad.rotation.x = -a + 0.5;
  }
  for (const sx of [-0.55, 0.55]) { const ring = add(d, new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05, 8, 28).rotateY(Math.PI / 2), m.steel), 0.15 + sx, 1.12, 0.05); void ring; }
  cyl(d, 0.06, 0.06, 0.45, m.steel, 0.15, 0.82, 0.05, 8);                                  // Stütze unter der Trommel
  // Düse mit tropfender Glasur über dem Ausgangsband
  box(d, 0.2, 0.28, 0.2, m.steel, -0.5, 1.72, 0.05);
  const drips: THREE.Mesh[] = [];
  for (let k = 0; k < 3; k++) drips.push(sphere(d, 0.055, glaze, -0.5, 1.5, 0.05));
  const puddle = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16).rotateX(-Math.PI / 2), glaze); puddle.position.set(-0.5, 0.95, 0.05); d.add(puddle);
  // Kolbenpumpe, die Glasur nachdrückt, und ein Schwungrad
  const pump = group(d, 0.62, 0.9, -0.42);
  cyl(pump, 0.1, 0.1, 0.5, m.steel, 0, 0.25, 0, 10);
  const piston = cyl(pump, 0.05, 0.05, 0.5, m.gold, 0, 0.62, 0, 8);
  box(pump, 0.3, 0.06, 0.3, m.dark, 0, 0.92, 0);
  const wheel = gear(d, 0.3, m.gold, -0.62, 1.05, -0.5); wheel.rotation.y = Math.PI / 2;
  const lamp = lampAt(d, -0.75, 1.5, 0.75);
  return finish(type, d, lamp, 1.5, (c) => {
    const w = c.status === 'working';
    dg.rotation.x += c.dt * (w ? 3.2 : 0.05);
    wheel.rotation.x += c.dt * (w ? 5 : 0);
    piston.position.y = 0.62 + (w ? Math.sin(c.t * 7) * 0.14 : 0);
    drips.forEach((dr, k) => {
      const ph = (c.t * 1.6 + k / 3) % 1;
      dr.visible = w;
      dr.position.y = 1.55 - ph * 0.6;
      dr.scale.setScalar(0.6 + 0.7 * (1 - ph));
    });
    puddle.visible = w;
  });
}

function buildPlasma(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  machineBody(d, 3, 3, 1.0, m.dark);
  ingredientTags(d, type, 3, 3);
  const glow = std('#37e6c8', 0.2, 0, { emissive: '#12d6b0', emissiveIntensity: 1.2, transparent: true, opacity: 0.9 });
  const core = sphere(d, 0.4, glow, 0.2, 1.65, 0);
  const rings: THREE.Mesh[] = [];
  for (let k = 0; k < 3; k++) {
    const r = add(d, new THREE.Mesh(new THREE.TorusGeometry(0.62 + k * 0.1, 0.045, 8, 36), m.copper), 0.2, 1.65, 0);
    r.rotation.set(k * 1.05, k * 0.6, 0);
    rings.push(r);
  }
  cyl(d, 0.5, 0.6, 0.35, m.steel, 0.2, 1.3, 0, 24);
  const cage = add(d, new THREE.Mesh(new THREE.SphereGeometry(0.95, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), m.glass), 0.2, 1.5, 0);
  void cage;
  for (const z of [-1.1, 1.1]) cyl(d, 0.22, 0.22, 0.9, std('#2f8f86', 0.4, 0.4), -0.7, 0.85, z, 16);
  const lamp = lampAt(d, -1.25, 2.0, -1.25);
  return finish(type, d, lamp, 2.3, (c) => {
    const w = c.status === 'working';
    glow.emissiveIntensity = w ? 1.2 + Math.sin(c.t * 7) * 0.5 : 0.25;
    rings.forEach((r, i) => { r.rotation.x += c.dt * (w ? 2 + i : 0.1); r.rotation.y += c.dt * (w ? 1.4 : 0); });
    core.scale.setScalar(w ? 1 + Math.sin(c.t * 9) * 0.08 : 0.85);
  });
}

function buildSynth(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  machineBody(d, 3, 3, 1.1, m.purple);
  ingredientTags(d, type, 3, 3);
  const glow = std('#b48cff', 0.2, 0, { emissive: '#8a4dff', emissiveIntensity: 1.4 });
  const core = sphere(d, 0.35, glow, 0.2, 1.85, 0);
  const ring = add(d, new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.06, 8, 40), m.gold), 0.2, 1.85, 0);
  const ring2 = add(d, new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.04, 8, 40), m.steel), 0.2, 1.85, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(d, 0.04, 0.04, 1.0, m.steel, 0.2 + sx * 0.7, 1.4, sz * 0.7, 6);
  // Kryo-Tank für das Helium
  const tankMat = std('#cfe8ff', 0.25, 0.5, { emissive: '#2a5a8a', emissiveIntensity: 0.4 });
  cyl(d, 0.38, 0.38, 1.2, tankMat, -0.8, 0.95, 1.0, 24);
  add(d, new THREE.Mesh(new THREE.SphereGeometry(0.38, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), tankMat), -0.8, 1.55, 1.0);
  add(d, new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.03, 6, 28).rotateX(Math.PI / 2), m.blueMark), -0.8, 1.0, 1.0);
  const lamp = lampAt(d, -1.25, 2.1, -1.25);
  return finish(type, d, lamp, 2.6, (c) => {
    const w = c.status === 'working';
    glow.emissiveIntensity = w ? 1.4 + Math.sin(c.t * 6) * 0.6 : 0.3;
    ring.rotation.x += c.dt * (w ? 3 : 0.1);
    ring2.rotation.z += c.dt * (w ? -4 : 0);
    core.scale.setScalar(w ? 1 + Math.sin(c.t * 8) * 0.1 : 0.8);
  });
}

// ================================================================ Zutaten-Lieferstation (2×2)
function buildDepot(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 2, 2);
  ports(d, 2, 2, false, true);
  // Lagerbox mit Rolltor, Vordach, Kistenstapel in der Farbe der gewählten Zutat, Schild „SHOP"
  box(d, 1.1, 0.9, 1.3, m.panelBlue, -0.3, 0.6, 0);
  box(d, 1.2, 0.08, 1.4, m.dark, -0.3, 1.09, 0);
  box(d, 0.5, 0.06, 1.4, m.yellow, 0.35, 1.0, 0).rotation.z = -0.25;
  for (let i = 0; i < 6; i++) box(d, 0.03, 0.03, 0.9, m.steel, 0.15, 0.25 + i * 0.13, -0.2).visible = true;
  if (!worksLabel.has('SHOP')) worksLabel.set('SHOP', labelTexture('ZUTATEN-SHOP', '#1b1f27', '#ffd21f', 'bold 46px Inter, Arial, sans-serif', 384, 80));
  add(d, new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.22), std('#ffffff', 0.5, 0, { map: worksLabel.get('SHOP')!, emissive: '#443300', emissiveIntensity: 0.4 })), -0.3, 0.98, 0.66);
  const crateMat = std('#e9d34a', 0.5, 0.05);
  const crates: THREE.Mesh[] = [];
  for (const [x, y, z] of [[0.5, 0.3, 0.42], [0.5, 0.3, -0.1], [0.5, 0.62, 0.15], [0.62, 0.3, -0.55]] as const) crates.push(box(d, 0.36, 0.3, 0.36, crateMat, x, y, z));
  const lamp = lampAt(d, -0.8, 1.45, -0.8);
  flatten(d, [lamp, ...crates]);
  let lastBit = -1;
  return finish(type, d, lamp, 1.2, (c) => {
    let bit = ING_BASE;
    for (let s = ING_BASE; s < ING_BASE + INGREDIENTS.length; s++) if ((c.filterStage >> s) & 1) { bit = s; break; }
    if (bit !== lastBit) { lastBit = bit; crateMat.color.set(INGREDIENTS[bit - ING_BASE].color); crateMat.emissive.set(INGREDIENTS[bit - ING_BASE].color); crateMat.emissiveIntensity = 0.12; }
    crates[1].visible = c.status === 'working' || c.status === 'blocked';
  });
}

// ================================================================ Frachtflugzeug
function buildPlane(): { g: THREE.Group; props: THREE.Object3D[] } {
  const m = mats();
  const g = new THREE.Group();
  const body = m.panel;
  const L = 5.2;
  const fus = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, L, 20), body), 0, 0.75, 0); fus.rotation.z = Math.PI / 2;
  add(g, new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 12), body), L / 2, 0.75, 0).scale.set(1.5, 1, 1);
  add(g, new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.4, 16), body), -L / 2 - 0.55, 0.85, 0).rotation.z = Math.PI / 2;
  add(g, new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.14, 0.2), m.yellow), 0, 0.75, 0.40).scale.set(1, 1, 0.3);   // gelber Zierstreifen
  box(g, 0.9, 0.14, 4.6, body, 0.3, 0.55, 0);                       // Tragfläche
  box(g, 0.5, 0.06, 4.7, m.yellow, 0.05, 0.56, 0);                 // Vorderkante
  box(g, 0.7, 0.9, 0.1, m.yellow, -L / 2 - 0.1, 1.3, 0);            // Seitenleitwerk
  box(g, 0.5, 0.08, 1.7, body, -L / 2 - 0.15, 0.95, 0);             // Höhenleitwerk
  box(g, 0.45, 0.2, 0.05, m.darker, L / 2 - 0.5, 0.95, 0.4);        // Cockpit-Fenster
  box(g, 0.45, 0.2, 0.05, m.darker, L / 2 - 0.5, 0.95, -0.4);
  const props: THREE.Object3D[] = [];
  for (const z of [-1.5, 1.5]) {
    cyl(g, 0.16, 0.16, 0.7, m.dark, 0.7, 0.45, z, 12).rotation.z = Math.PI / 2;
    const pr = group(g, 1.1, 0.45, z);
    for (let k = 0; k < 3; k++) box(pr, 0.03, 0.9, 0.09, m.black, 0, 0, 0).rotation.x = k * Math.PI / 3;
    props.push(pr);
  }
  for (const z of [-0.5, 0.5]) { cyl(g, 0.06, 0.06, 0.35, m.steel, 0.5, 0.3, z, 6); cyl(g, 0.1, 0.1, 0.08, m.rubber, 0.5, 0.14, z, 10).rotation.x = Math.PI / 2; } // Fahrwerk
  cyl(g, 0.05, 0.05, 0.3, m.steel, 2.4, 0.4, 0, 6); cyl(g, 0.08, 0.08, 0.06, m.rubber, 2.4, 0.2, 0, 8).rotation.x = Math.PI / 2;
  return { g, props };
}

// ================================================================ Frachtflughafen (22×9)
function buildAirport(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  const W = 22, H = 9;
  basePlate(d, W, H);
  const asphalt = std('#3d4046', 0.9, 0.05);
  // Landebahn (nördliche Hälfte) mit Mittellinie, Schwellenmarkierung und Randfeuern
  box(d, W - 0.8, 0.05, 3.2, asphalt, 0, 0.19, -2.7);
  for (let i = 0; i < 11; i++) box(d, 0.9, 0.012, 0.12, m.white, -9.4 + i * 1.9, 0.225, -2.7);
  for (let k = -3; k <= 3; k++) { box(d, 0.8, 0.012, 0.1, m.white, -10.3, 0.225, -2.7 + k * 0.38); box(d, 0.8, 0.012, 0.1, m.white, 10.3, 0.225, -2.7 + k * 0.38); }
  const edge: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) for (const sz of [-4.3, -1.1]) {
    const l = sphere(d, 0.07, std('#ffffff', 0.4, 0, { emissive: '#ffe9a0', emissiveIntensity: 1.0 }), -10.2 + i * 1.85, 0.27, sz); l.castShadow = false; edge.push(l);
  }
  // Vorfeld
  box(d, 14, 0.04, 3.2, std('#505459', 0.9, 0.05), -2.5, 0.19, 1.15);
  for (let i = 0; i < 7; i++) box(d, 0.5, 0.012, 0.1, m.yellow, -8.2 + i * 2, 0.215, 1.15);
  // Terminal: Sockel, Fassade mit Lisenen, durchgehendes Fensterband, Attika, Vordach über dem Eingang, Dachtechnik
  box(d, 5.7, 0.14, 2.5, m.darker, -6.2, 0.25, 3.3);
  box(d, 5.4, 1.6, 2.2, m.panel, -6.2, 1.0, 3.3);
  const termGlass = std('#2d5576', 0.06, 0.35, { emissive: '#ffcf7a', emissiveIntensity: 0.12 });
  box(d, 5.0, 0.62, 0.04, termGlass, -6.2, 1.25, 2.19);
  box(d, 5.0, 0.5, 0.04, termGlass, -6.2, 1.3, 4.41);
  for (let i = 0; i < 6; i++) box(d, 0.08, 1.6, 0.08, m.steel, -8.75 + i * 1.02, 1.0, 4.4);
  box(d, 5.6, 0.12, 0.08, m.yellow, -6.2, 1.98, 4.48);
  for (let i = 0; i < 6; i++) box(d, 0.08, 1.6, 0.08, m.steel, -8.75 + i * 1.02, 1.0, 2.2);
  box(d, 5.6, 0.18, 2.4, m.dark, -6.2, 1.88, 3.3);
  box(d, 5.6, 0.12, 0.08, m.yellow, -6.2, 1.98, 2.12);
  box(d, 2.2, 0.08, 0.9, m.dark, -6.2, 0.95, 1.75);
  for (const sx of [-1, 1]) cyl(d, 0.035, 0.035, 0.75, m.steel, -6.2 + sx * 1.0, 0.58, 1.38, 8);
  box(d, 0.9, 0.36, 0.7, m.steel, -7.6, 2.15, 3.6); box(d, 0.7, 0.28, 0.5, m.steel, -4.9, 2.1, 3.8);
  if (!worksLabel.has('FRACHT')) worksLabel.set('FRACHT', labelTexture('BANANA AIR CARGO', '#ffd21f', '#1b1f27', 'bold 46px Inter, Arial, sans-serif', 512, 72));
  add(d, new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.5), std('#ffffff', 0.5, 0, { map: worksLabel.get('FRACHT')!, emissive: '#332200', emissiveIntensity: 0.35 })), -6.2, 1.7, 2.1);
  // Frachthalle: Wände, echtes Sägezahndach (dunkle Flächen + Glasbänder), Rolltore mit Lamellen und Rammschutz
  box(d, 5.0, 0.14, 2.5, m.darker, 0.4, 0.25, 3.3);
  box(d, 4.8, 1.7, 2.2, m.panelBlue, 0.4, 1.05, 3.3);
  for (let i = 0; i < 4; i++) {
    const x = -1.4 + i * 1.2;
    const r = box(d, 1.25, 0.06, 2.2, m.dark, x + 0.3, 2.2, 3.3); r.rotation.z = 0.42;
    const gl = box(d, 0.05, 0.52, 2.1, std('#bfe4ff', 0.05, 0.2, { emissive: '#ffe2a0', emissiveIntensity: 0.15 }), x + 0.88, 2.16, 3.3); void gl;
  }
  for (let i = 0; i < 5; i++) box(d, 0.7, 0.35, 0.04, std('#bfe4ff', 0.05, 0.2, { emissive: '#ffe2a0', emissiveIntensity: 0.15 }), -1.5 + i * 0.95, 1.45, 4.41);
  box(d, 4.8, 0.1, 0.06, m.yellow, 0.4, 0.95, 4.42);
  for (let i = 0; i < 3; i++) {
    const x = -0.9 + i * 1.5;
    box(d, 1.08, 1.32, 0.06, m.dark, x, 0.82, 2.18);
    for (let k = 0; k < 6; k++) box(d, 1.02, 0.025, 0.04, m.steel, x, 0.24 + k * 0.22, 2.14);
    for (const sx of [-1, 1]) cyl(d, 0.05, 0.05, 0.6, m.yellow, x + sx * 0.6, 0.48, 2.0, 8);
  }
  // Tower: Sockel, Schaft mit Fensterstreifen, Kanzel mit Balkon und Geländer, Antennenmast
  cyl(d, 0.7, 0.8, 0.4, m.dark, 8.3, 0.4, 3.4, 20);
  cyl(d, 0.35, 0.5, 4.2, m.white, 8.3, 2.2, 3.4, 20);
  for (let k = 0; k < 4; k++) box(d, 0.12, 0.35, 0.05, m.glass, 8.3, 1.2 + k * 0.85, 2.96);
  cyl(d, 1.05, 1.05, 0.08, m.dark, 8.3, 4.18, 3.4, 24);
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; cyl(d, 0.02, 0.02, 0.3, m.steel, 8.3 + Math.cos(a) * 1.0, 4.36, 3.4 + Math.sin(a) * 1.0, 6); }
  add(d, new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.025, 6, 32).rotateX(Math.PI / 2), m.steel), 8.3, 4.5, 3.4);
  cyl(d, 0.8, 0.5, 0.9, std('#4a86b8', 0.05, 0.3, { emissive: '#9fd4ff', emissiveIntensity: 0.25, transparent: true, opacity: 0.75 }), 8.3, 4.65, 3.4, 20);
  cyl(d, 0.88, 0.88, 0.12, m.dark, 8.3, 5.12, 3.4, 20);
  cyl(d, 0.03, 0.03, 1.2, m.steel, 8.6, 5.8, 3.6, 6);
  const radar = group(d, 8.3, 5.4, 3.4);
  box(radar, 1.1, 0.05, 0.2, m.steel, 0, 0.1, 0); box(radar, 0.05, 0.25, 0.05, m.steel, 0, 0, 0);
  const beacon = sphere(d, 0.1, LAMP_MATS.blocked, 8.3, 5.9, 3.4); beacon.castShadow = false;
  // Vorfeld: Abstellposition (T-Markierung), Gepäckwagen-Zug, Tankwagen, Leitkegel
  box(d, 0.12, 0.012, 1.6, m.yellow, -8, 0.225, -1.9);
  box(d, 1.2, 0.012, 0.12, m.yellow, -8, 0.225, -1.1);
  for (let k = 0; k < 3; k++) {
    const x = 4.0 + k * 0.95;
    box(d, 0.8, 0.08, 0.5, m.dark, x, 0.32, 1.1);
    box(d, 0.6, 0.3, 0.38, k % 2 ? m.cardboard : m.yellow, x, 0.52, 1.1);
    for (const wx of [-0.28, 0.28]) cyl(d, 0.07, 0.07, 0.56, m.rubber, x + wx, 0.28, 1.1, 10).rotation.x = Math.PI / 2;
  }
  box(d, 0.6, 0.35, 0.5, m.orange, 3.25, 0.42, 1.1);
  box(d, 1.9, 0.28, 0.7, m.dark, 7.6, 0.36, 0.5);
  cyl(d, 0.32, 0.32, 1.3, m.white, 7.85, 0.78, 0.5, 18).rotation.z = Math.PI / 2;
  box(d, 0.5, 0.5, 0.66, m.red, 6.85, 0.72, 0.5);
  for (const [x, z] of [[-9.2, -0.8], [-6.8, -0.8], [-9.2, -4.6]] as const) { cyl(d, 0.02, 0.1, 0.28, m.orange, x, 0.34, z, 10); }
  // Frachtcontainer (werden mit dem Lagerstand mehr)
  const conts: THREE.Mesh[] = [];
  const cols = [m.red, m.blue, m.green, m.orange, m.yellow, m.purple];
  for (let i = 0; i < 12; i++) { const c = box(d, 1.0, 0.5, 0.6, cols[i % cols.length], -3.2 + (i % 6) * 1.15, 0.45 + Math.floor(i / 6) * 0.52, -0.1 + 0.0); c.position.z = 0.65 + 0; conts.push(c); }
  // Windsack
  cyl(d, 0.03, 0.03, 1.4, m.steel, 10.4, 0.9, 2.2, 6);
  const sock = add(d, new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.7, 10), m.orange), 10.8, 1.55, 2.2); sock.rotation.z = -Math.PI / 2;
  // Flugzeug
  const plane = buildPlane();
  const planeRoot = group(d, -8, 0.2, -2.7);
  planeRoot.add(plane.g);
  const lamp = lampAt(d, -10.2, 2.0, 3.9);
  // Verladewagen: pendelt mit Fracht zwischen Containerlager und Flugzeug, solange Ware wartet
  const cart = group(d, -3, 0.25, 1.15);
  box(cart, 0.9, 0.22, 0.5, m.orange, 0, 0.18, 0); box(cart, 0.5, 0.3, 0.45, m.glass, 0.25, 0.4, 0);
  const load = box(cart, 0.55, 0.28, 0.4, m.yellow, -0.2, 0.43, 0);
  for (const wx of [-0.3, 0.3]) for (const wz of [-0.27, 0.27]) cyl(cart, 0.1, 0.1, 0.08, m.dark, wx, 0.1, wz, 10).rotation.x = Math.PI / 2;
  flatten(d, [lamp, radar, beacon, ...edge, ...conts, planeRoot, sock, cart]);
  const ease2 = (t: number) => t * t * (3 - 2 * t);
  return finish(type, d, lamp, 5, (c) => {
    const w = c.status !== 'off';
    radar.rotation.y += c.dt * 1.6;
    beacon.material = Math.floor(c.t * 1.5) % 2 ? LAMP_MATS.blocked : LAMP_MATS.off;
    edge.forEach((l, i) => { l.visible = w && (Math.floor(c.t * 2 + i * 0.25) % 6 !== 0 || (c.air?.phase ?? 0) > 0); });
    const nShow = Math.round((c.fill || 0) * conts.length);
    conts.forEach((k, i) => { k.visible = i < nShow; });
    const ph = c.air?.phase ?? 0, T = c.air?.t ?? 0;
    // Lage und Neigung des Flugzeugs je nach Flugphase
    let x = -8, y = 0, pitch = 0, vis = true, spin = 0.5, yaw = 0; // yaw: 0 = Nase nach +x (Start), π = Nase nach −x (Landeanflug)
    if (ph === 0) { spin = 0.2; }
    else if (ph === 1) {
      const p = Math.min(1, T / AIRPORT.takeoff);
      x = -8 + 30 * p * p; spin = 30;
      const lift = Math.max(0, (p - 0.55) / 0.45);
      y = lift * lift * 9; pitch = Math.min(0.32, lift * 0.5);
    } else if (ph === 2) { vis = false; }
    else {
      const p = Math.min(1, T / AIRPORT.landing);
      x = 62 - 70 * (1 - (1 - p) * (1 - p)); spin = 22;
      y = p < 0.5 ? 20 * Math.pow(1 - p / 0.5, 1.4) : 0;
      pitch = p < 0.5 ? -0.07 : 0;
      // Landung kommt von Osten: Nase zeigt nach vorn (−x); am Ende dreht sie sich auf dem Vorfeld zurück zur Startrichtung
      yaw = p < 0.8 ? Math.PI : Math.PI * (1 - (p - 0.8) / 0.2);
    }
    // Verladewagen fährt hin (beladen) und zurück (leer)
    const shuttle = w && ph === 0 && nShow > 0;
    cart.visible = shuttle;
    if (shuttle) {
      const u = (c.t * 0.22) % 2, f = u < 1 ? u : 2 - u;
      cart.position.x = -3 - f * 5;
      cart.rotation.y = u < 1 ? Math.PI : 0;
      load.visible = u < 1;
    }
    planeRoot.visible = vis;
    planeRoot.position.set(x, 0.2 + y, -2.7);
    plane.g.rotation.z = pitch;
    plane.g.rotation.y = yaw;
    for (const pr of plane.props) pr.rotation.x += c.dt * spin;
  }, []);
}

// ================================================================ Fusionsreaktor (11×11)
function buildFusion(type: string): Model {
  const m = mats();
  const d = new THREE.Group();
  basePlate(d, 11, 11);
  // Rundes Fundament, Sicherheitsring mit Warnstreifen
  cyl(d, 4.6, 4.8, 0.6, m.dark, 0.3, 0.45, 0, 48);
  add(d, new THREE.Mesh(new THREE.RingGeometry(3.9, 4.4, 48).rotateX(-Math.PI / 2), m.hazard), 0.3, 0.76, 0);
  // Tokamak: Plasmaring auf Stützen, umgeben von Magnetspulen
  const CX = 0.3, CY = 3.1;
  const plasmaMat = std('#4a2f9a', 0.3, 0, { emissive: '#7a4dff', emissiveIntensity: 0.3, transparent: true, opacity: 0.92 });
  const plasma = add(d, new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.55, 20, 64), plasmaMat), CX, CY, 0);
  plasma.rotation.x = Math.PI / 2;
  const shell = add(d, new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.85, 14, 64), std('#9fdcff', 0.1, 0.1, { transparent: true, opacity: 0.12, depthWrite: false })), CX, CY, 0); shell.rotation.x = Math.PI / 2;
  const coils: THREE.Mesh[] = [];
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const c = add(d, new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.1, 8, 24), k % 2 ? m.copper : m.gold), CX + Math.cos(a) * 2.0, CY, Math.sin(a) * 2.0);
    c.rotation.y = -a + Math.PI / 2;
    coils.push(c);
  }
  // Zentralsäule + Energiering
  cyl(d, 0.55, 0.7, 4.6, m.steel, CX, 2.9, 0, 24);
  const ringA = add(d, new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.07, 8, 40), m.blueMark), CX, CY + 0.9, 0);
  const ringB = add(d, new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.05, 8, 40), m.blueMark), CX, CY - 0.9, 0);
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 + 0.3; cyl(d, 0.14, 0.18, 2.4, m.dark, CX + Math.cos(a) * 3.4, 1.65, Math.sin(a) * 3.4, 10); }
  // Brennstoff-Einlass mit Förderband-Kopf und Füllstandsanzeige
  box(d, 1.6, 1.0, 1.3, m.panelBlue, -4.2, 0.9, -3.4);
  box(d, 1.6, 0.1, 1.3, m.dark, -4.2, 1.45, -3.4);
  const gauge: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) gauge.push(box(d, 0.18, 0.12, 0.05, LAMP_MATS.off, -4.8 + i * 0.22, 1.0, -2.73));
  rod(d, new THREE.Vector3(-3.4, 1.2, -3.4), new THREE.Vector3(CX - 0.6, 2.2, -0.4), 0.16, m.steel);
  if (!worksLabel.has('FUSION')) worksLabel.set('FUSION', labelTexture('FUSIONSREAKTOR', '#b48cff', '#10121c', 'bold 48px Inter, Arial, sans-serif', 512, 72));
  add(d, new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.42), std('#ffffff', 0.4, 0, { map: worksLabel.get('FUSION')!, emissive: '#2a1a5a', emissiveIntensity: 0.7 })), -4.2, 1.75, -2.72);
  // Leitstand: Fensterband, Dachkante, Lüfter; Geländer und Leuchtring um die Plattform; Kühlrohre; Trafo mit Isolatoren
  box(d, 1.62, 0.3, 0.04, std('#2d5576', 0.06, 0.35, { emissive: '#7fd4ff', emissiveIntensity: 0.35 }), -4.2, 1.15, -2.74);
  box(d, 1.75, 0.06, 1.42, m.yellow, -4.2, 1.52, -3.4);
  cyl(d, 0.22, 0.22, 0.12, m.steel, -4.6, 1.58, -3.6, 14); cyl(d, 0.22, 0.22, 0.12, m.steel, -3.8, 1.58, -3.6, 14);
  const glowRing = add(d, new THREE.Mesh(new THREE.RingGeometry(3.15, 3.45, 64).rotateX(-Math.PI / 2), std('#1a1030', 0.4, 0, { emissive: '#7a4dff', emissiveIntensity: 0.4 })), 0.3, 0.765, 0);
  glowRing.castShadow = false;
  for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; cyl(d, 0.025, 0.025, 0.42, m.yellow, 0.3 + Math.cos(a) * 4.5, 0.96, Math.sin(a) * 4.5, 6); }
  add(d, new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.03, 6, 72).rotateX(Math.PI / 2), m.yellow), 0.3, 1.17, 0);
  for (const z of [3.9, -3.9]) {
    rod(d, new THREE.Vector3(3.2, 0.9, z * 0.85), new THREE.Vector3(1.6, 2.6, z * 0.42), 0.12, m.steel);
    cyl(d, 0.17, 0.17, 0.1, m.dark, 3.2, 0.9, z * 0.85, 12);
  }
  box(d, 1.1, 0.9, 0.8, std('#5d6b5a', 0.6, 0.3), -3.2, 0.65, 4.3);
  for (let k = 0; k < 3; k++) { cyl(d, 0.06, 0.09, 0.42, std('#c9d6e3', 0.25, 0.1), -3.55 + k * 0.35, 1.3, 4.3, 10); for (let r = 0; r < 3; r++) cyl(d, 0.11, 0.11, 0.03, std('#c9d6e3', 0.25, 0.1), -3.55 + k * 0.35, 1.16 + r * 0.12, 4.3, 10); }
  for (let k = 0; k < 4; k++) box(d, 0.04, 0.6, 0.7, m.dark, -3.8 + k * 0.4, 0.6, 4.3);
  // Kühltürme (klein) und Hochspannungsmast
  const emitters: THREE.Object3D[] = [];
  if (!concreteMat) concreteMat = std('#c8c4bb', 0.9, 0, { map: (m.panel as THREE.MeshStandardMaterial).map, side: THREE.DoubleSide });
  for (const [x, z] of [[3.9, 3.9], [3.9, -3.9]] as const) {
    const t = add(d, new THREE.Mesh(hyperboloid(1.0, 0.65, 0.75, 6.0, 4.4), concreteMat!), x, 0.15, z); void t;
    emitters.push(group(d, x, 6.3, z));
  }
  for (const sx of [-1, 1]) rod(d, new THREE.Vector3(-4.4 + sx * 0.3, 0.2, 4.4), new THREE.Vector3(-4.4, 3.4, 4.4), 0.05, m.steel);
  box(d, 1.2, 0.08, 0.08, m.steel, -4.4, 3.0, 4.4);
  const warn: THREE.Mesh[] = [];
  for (const [x, z] of [[-4.8, -4.8], [4.8, -4.8], [-4.8, 4.8], [4.8, 4.8]] as const) { const l = sphere(d, 0.13, LAMP_MATS.off, x, 1.1, z); l.castShadow = false; cyl(d, 0.03, 0.03, 0.9, m.dark, x, 0.65, z, 6); warn.push(l); }
  const lamp = lampAt(d, -4.8, 2.4, 4.8);
  // Plasma-Funken: kreisen im Takt um den Ring, solange der Reaktor brennt
  const sparkMat = std('#bfeaff', 0.3, 0, { emissive: '#7fe0ff', emissiveIntensity: 2.2 });
  const sparks: THREE.Mesh[] = [];
  for (let i = 0; i < 10; i++) { const sp = sphere(d, 0.1, sparkMat, CX, CY, 0); sp.castShadow = false; sparks.push(sp); }
  // Warnsignal: rotes Dreieck über dem Reaktor, blinkt wenn der Kern fehlt
  const alarmMat = std('#ff3b2a', 0.4, 0, { emissive: '#ff2a1a', emissiveIntensity: 1.8 });
  const alarm = group(d, CX, 7.0, 0);
  const tri = add(alarm, new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.9, 3), alarmMat), 0, 0, 0); tri.rotation.x = Math.PI;
  sphere(alarm, 0.09, std('#ffffff', 0.3, 0, { emissive: '#ffffff', emissiveIntensity: 1 }), 0, 0.08, 0.34).castShadow = false;
  alarm.visible = false;
  const rest = [lamp, plasma, ringA, ringB, ...coils, ...gauge, ...warn, ...emitters, ...sparks, alarm, glowRing];
  flatten(d, rest);
  return finish(type, d, lamp, 8, (c) => {
    const on = c.status === 'working';
    const burn = c.burn ?? 0;
    plasmaMat.emissiveIntensity = on ? 1.1 + Math.sin(c.t * 5) * 0.35 + burn * 0.5 : 0.12;
    plasmaMat.emissive.set(on ? (Math.floor(c.t * 3) % 2 ? '#7a4dff' : '#19d3ff') : '#3a2a6a');
    plasma.rotation.z += c.dt * (on ? 2.4 : 0);
    ringA.rotation.x += c.dt * (on ? 2.5 : 0.1); ringA.rotation.z += c.dt * (on ? 1.5 : 0);
    ringB.rotation.x -= c.dt * (on ? 2.0 : 0.1); ringB.rotation.z -= c.dt * (on ? 1.8 : 0);
    // Warn-LEDs: blinken rot, wenn der Fusions-Kern fehlt
    warn.forEach((l, i) => { l.material = c.status === 'blocked' ? (Math.floor(c.t * 2 + i) % 2 ? LAMP_MATS.blocked : LAMP_MATS.off) : on ? LAMP_MATS.working : LAMP_MATS.off; });
    sparks.forEach((sp, i) => {
      sp.visible = on;
      const a = c.t * (1.8 + burn) + (i / sparks.length) * Math.PI * 2;
      sp.position.set(CX + Math.cos(a) * 2.0, CY + Math.sin(a * 3 + i) * 0.5, Math.sin(a) * 2.0);
    });
    alarm.visible = c.status === 'blocked' && Math.floor(c.t * 2.5) % 2 === 0;
    { const gm = glowRing.material as THREE.MeshStandardMaterial; gm.emissiveIntensity = on ? 1.0 + Math.sin(c.t * 3) * 0.35 : c.status === 'blocked' ? 0.6 : 0.15; gm.emissive.set(c.status === 'blocked' ? '#ff3b2a' : '#7a4dff'); }
    alarm.rotation.y += c.dt * 2;
    const lit = Math.round((c.fill || 0) * gauge.length);
    gauge.forEach((g, i) => { g.material = i < lit ? (i < 2 ? LAMP_MATS.blocked : i < 4 ? LAMP_MATS.idle : LAMP_MATS.working) : LAMP_MATS.off; });
  }, emitters);
}
void FUSION;

const BUILDERS: Record<string, (type: string) => Model> = {
  grab1: buildGrab1, grab2: buildGrab2, vacuum: buildVacuum, robot: buildRobot, digger: buildDigger, mega: buildMega,
  combo1: buildPeeler, combo2: buildOven, combo3: buildRefine, combo4: buildPremium, peeler: buildPeeler, cutter: buildCutter, oven: buildOven, caramel: buildCaramel, choco: buildChoco,
  mixer: buildGlaze, fryer: buildOven, glaze: buildGlaze, refine: buildRefine, pack: buildPack, premium: buildPremium,
  base: buildBase, sell1: buildSell1, sell2: buildSell2, sell3: buildSell3, sell4: buildSell4,
  buffer: buildBuffer, storage: buildStorage, silo: buildSilo,
  splitter: buildSplitter, merger: buildMerger, filter: buildFilter, crossing: buildCrossing,
  tunnelIn: (t) => buildTunnel(t, true), tunnelOut: (t) => buildTunnel(t, false),
  solarmini: buildSolarMini, solar: buildSolar, solarpark: buildSolarPark, burner: buildBurner, biogen: buildBiogen, battery: buildBattery, bigbattery: buildBattery,
  tower: buildTower, crane: buildCrane, wheel: buildWheel, reactor: buildReactor, port: buildPort,
  blender: buildBlender, refiner: buildRefiner, plasma: buildPlasma, synth: buildSynth, depot: buildDepot, airport: buildAirport, fusion: buildFusion,
  works1: (t) => buildWorks(t, mats().panel, mats().yellow, 'BANANENWERK'),
  works2: (t) => buildWorks(t, mats().pink, mats().chocolate, 'SÜSSWARENWERK'),
  works3: (t) => buildWorks(t, mats().purple, mats().gold, 'VEREDELUNGSWERK'),
  works4: (t) => buildWorks(t, mats().panelBlue, mats().green, 'PLASMAWERK'),
};

// Größerer, höherer Aufbau (Breite, Höhe) für Sammler, Maschinen, Verkauf und Lager –
// Bodenplatte und Anschlüsse bleiben exakt auf ihren Feldern, damit die Bänder passen
const GROW: Record<string, [number, number]> = {};
for (const t of ['grab1', 'grab2', 'vacuum', 'robot', 'digger', 'mega']) GROW[t] = [1.12, 1.6];
// Verarbeitung: Gehäuse bleiben innerhalb des Sockels (Spalt zum Nachbarn), dafür je Stufe eine andere Höhe und Silhouette
GROW.peeler = [1.0, 1.25]; GROW.cutter = [1.0, 1.45]; GROW.oven = [1.0, 1.7]; GROW.caramel = [1.0, 1.85]; GROW.choco = [1.0, 1.95];
GROW.glaze = [1.0, 1.75]; GROW.refine = [1.0, 2.05]; GROW.pack = [1.0, 1.6]; GROW.mixer = [1.0, 1.5]; GROW.fryer = [1.0, 1.4];
GROW.premium = [1.0, 2.25];
GROW.blender = [1.0, 1.5]; GROW.refiner = [1.0, 1.75]; GROW.plasma = [1.0, 2.0]; GROW.synth = [1.0, 2.2]; GROW.depot = [1.0, 1.0];
// Maschinen füllen jetzt ihre (je Stufe größere) Grundfläche: horizontal auf Footprint ÷ Modellgröße skaliert
const NATIVE: Record<string, number> = { premium: 3, plasma: 3, synth: 3, combo4: 3, works1: 5, works2: 5, works3: 5, works4: 5 };
GROW.combo1 = [1.0, 1.6]; GROW.combo2 = [1.0, 1.9]; GROW.combo3 = [1.0, 2.1]; GROW.combo4 = [1.0, 2.2];
for (const t of RESIZED) { const k = BUILDINGS[t].w / (NATIVE[t] ?? 2); if (t.startsWith('works')) GROW[t] = [k, k]; else GROW[t][0] = k; }
GROW.works4 = [BUILDINGS.works4.w / 5, BUILDINGS.works4.w / 5];
// Kraftwerk und Raumhafen: ganzer Aufbau maßstäblich auf die große Grundfläche (15×15 bzw. 11×11)
GROW.reactor = [15 / 9, 15 / 9];
GROW.port = [11 / 6, 11 / 6];
for (const t of ['sell1', 'sell2', 'sell3', 'sell4', 'storage', 'silo']) GROW[t] = [1.05, 1.5];
GROW.sell1 = [1.7, 2.3]; GROW.sell2 = [1.5, 2.2]; GROW.sell3 = [1.45, 2.2]; GROW.sell4 = [1.4, 2.2]; // Verkaufsstände: neben den LKW (≈ 2×5 Felder) realistisch groß

// Dachaufbauten: jede Verarbeitungsstufe bekommt ihre eigene Silhouette (Glasdach, Sägedach, Schornstein, Tanks, Antenne …)
/** Große Maschinen: Namensschild auf dem Dach, Eckpfeiler mit Leuchten und ein Farbband in der Farbe des Erzeugnisses */
function beautifyMachine(type: string, wrap: THREE.Group, top: number) {
  const def = BUILDINGS[type];
  const cat = def.category;
  if ((cat !== 'machine' && cat !== 'sell' && cat !== 'collector') || def.w < 2 || type === 'reactor' || type === 'port' || type === 'base' || type === 'wheel') return;
  const m = mats();
  const w = def.w, h = def.h;
  const out = def.outStage ?? (def.inStage ?? 0) + 1;
  const tier = cat === 'sell' ? '#3fbf6a' : cat === 'collector' ? '#ff9f1a' : (STAGES[Math.min(STAGES.length - 1, out)]?.color ?? '#ffd21f');
  const accent = std(tier, 0.5, 0.2);
  const g = new THREE.Group();
  // Farbband rund um den Sockel
  for (const [bw, bd, x, z] of [[w - 0.3, 0.1, 0, h / 2 - 0.2], [w - 0.3, 0.1, 0, -h / 2 + 0.2], [0.1, h - 0.3, w / 2 - 0.2, 0], [0.1, h - 0.3, -w / 2 + 0.2, 0]] as const) box(g, bw, 0.07, bd, accent, x, 0.17, z);
  if (w < 3) { wrap.add(g); return; }
  // Eckpfeiler
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (w / 2 - 0.32), z = sz * (h / 2 - 0.32);
    cyl(g, 0.08, 0.1, 1.5, m.steel, x, 0.85, z, 10);
    cyl(g, 0.11, 0.11, 0.12, accent, x, 1.6, z, 10);
    sphere(g, 0.09, LAMP_MATS.working, x, 1.72, z).castShadow = false;
  }
  // Namensschild auf zwei Stützen
  const sw = Math.min(w - 0.8, 1.2 + w * 0.5), sh = 0.55;
  const tex = canvasTexture(512, 128, (ctx) => {
    ctx.fillStyle = '#1b2230'; ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = tier; ctx.fillRect(0, 0, 512, 12); ctx.fillRect(0, 116, 512, 12);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 54px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(def.name.toUpperCase().slice(0, 32), 256, 66, 488);
  }, false);
  const y = top + 0.9, z = -h / 2 + 0.5;
  for (const sx of [-1, 1]) box(g, 0.07, 0.9, 0.07, m.steel, sx * (sw / 2 - 0.1), top + 0.45, z);
  // Zwei einseitige Tafeln Rücken an Rücken: Schrift ist von beiden Seiten lesbar (nicht spiegelverkehrt)
  const bmat = new THREE.MeshBasicMaterial({ map: tex });
  for (const ry of [0, Math.PI]) {
    const board = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), bmat);
    board.position.set(0, y, z + (ry ? -0.01 : 0.01)); board.rotation.y = ry; board.castShadow = false;
    g.add(board);
  }
  wrap.add(g);
}

function decorate(type: string, wrap: THREE.Group, T: number) {
  const m = mats();
  const d = new THREE.Group();
  const tank = (x: number, z: number, r: number, h: number, mat: THREE.Material) => {
    cyl(d, r, r, h, mat, x, T + h / 2, z, 20);
    add(d, new THREE.Mesh(new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat), x, T + h, z);
    add(d, new THREE.Mesh(new THREE.TorusGeometry(r + 0.01, 0.025, 6, 24).rotateX(Math.PI / 2), m.yellow), x, T + h * 0.55, z);
  };
  const mast = (x: number, z: number, h: number) => {
    cyl(d, 0.035, 0.045, h, m.steel, x, T + h / 2, z, 8);
    add(d, new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3), std('#e0e4ea', 0.4, 0.3, { side: THREE.DoubleSide })), x, T + h * 0.75, z).rotation.x = 2.3;
    sphere(d, 0.045, LAMP_MATS.blocked, x, T + h + 0.04, z).castShadow = false;
  };
  const pipe = (a: THREE.Vector3, b: THREE.Vector3) => rod(d, a, b, 0.045, m.steel);
  switch (type) {
    case 'peeler':   // flache Halle mit Glasdach
      box(d, 1.3, 0.05, 1.1, m.glass, 0, T + 0.12, 0);
      for (const x of [-0.65, 0, 0.65]) box(d, 0.04, 0.16, 1.14, m.yellow, x, T + 0.08, 0);
      box(d, 1.34, 0.16, 0.04, m.yellow, 0, T + 0.08, 0.56); box(d, 1.34, 0.16, 0.04, m.yellow, 0, T + 0.08, -0.56);
      cyl(d, 0.1, 0.1, 0.2, m.steel, 0.7, T + 0.1, 0.5, 10);
      break;
    case 'cutter':   // Absaugung: Kasten mit Lüftungsrohr statt Glaskeilen
      box(d, 0.9, 0.22, 0.7, m.darker, -0.2, T + 0.11, 0.2);
      cyl(d, 0.12, 0.12, 0.55, m.steel, 0.45, T + 0.28, -0.35, 14);
      box(d, 0.5, 0.06, 0.5, m.yellow, 0.45, T + 0.58, -0.35);
      break;
    case 'oven': {   // Schornstein mit Warnband
      cyl(d, 0.17, 0.2, 1.0, m.steel, 0.5, T + 0.5, -0.45, 16);
      cyl(d, 0.18, 0.18, 0.18, m.red, 0.5, T + 0.92, -0.45, 16);
      box(d, 0.9, 0.18, 0.6, m.darker, -0.3, T + 0.09, 0.3);
      break; }
    case 'caramel': tank(-0.4, 0.35, 0.3, 0.7, m.copper); tank(0.35, -0.3, 0.24, 0.55, m.copper); pipe(new THREE.Vector3(-0.4, T + 0.5, 0.35), new THREE.Vector3(0.35, T + 0.4, -0.3)); break;
    case 'choco':   tank(-0.4, 0.35, 0.3, 0.75, m.chocolate); tank(0.35, -0.3, 0.24, 0.6, m.chocolate); pipe(new THREE.Vector3(-0.4, T + 0.55, 0.35), new THREE.Vector3(0.35, T + 0.45, -0.3)); break;
    case 'glaze':   tank(-0.4, 0.35, 0.3, 0.65, m.pink); tank(0.35, -0.3, 0.24, 0.5, m.pink); pipe(new THREE.Vector3(-0.4, T + 0.45, 0.35), new THREE.Vector3(0.35, T + 0.35, -0.3)); break;
    case 'refine':   mast(0.55, -0.55, 1.1); box(d, 0.9, 0.2, 0.7, m.panelBlue, -0.2, T + 0.1, 0.25); break;
    case 'pack':     box(d, 1.1, 0.35, 0.8, m.panel, 0, T + 0.18, 0); for (let i = 0; i < 4; i++) box(d, 0.05, 0.3, 0.82, m.yellow, -0.45 + i * 0.3, T + 0.2, 0); break;
    case 'premium':  add(d, new THREE.Mesh(new THREE.SphereGeometry(0.55, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), m.gold), 0, T, 0); mast(0.7, 0.7, 1.0); mast(-0.7, -0.7, 0.8); break;
    case 'mixer':    cyl(d, 0.42, 0.34, 0.75, m.glass, 0, T + 0.38, 0, 20); add(d, new THREE.Mesh(new THREE.SphereGeometry(0.43, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.pink), 0, T + 0.75, 0); break;
    case 'fryer':    box(d, 0.5, 0.9, 0.5, m.steel, 0.4, T + 0.45, -0.4); box(d, 0.7, 0.1, 0.7, m.darker, 0.4, T + 0.92, -0.4); box(d, 0.9, 0.12, 0.6, m.yellow, -0.3, T + 0.06, 0.3); break;
    case 'blender':  box(d, 0.5, 0.3, 0.4, m.cream, 0.5, T + 0.15, -0.5); tank(-0.45, 0.4, 0.26, 0.5, m.panel); break;
    case 'refiner':  tank(-0.4, 0.35, 0.28, 0.65, m.chocolate); tank(0.4, -0.35, 0.22, 0.5, m.copper); pipe(new THREE.Vector3(-0.4, T + 0.45, 0.35), new THREE.Vector3(0.4, T + 0.35, -0.35)); break;
    case 'plasma':   mast(0.9, 0.9, 1.1); tank(-0.9, -0.9, 0.3, 0.6, m.steel); break;
    case 'synth':    mast(1.0, 1.0, 1.3); mast(-1.0, -1.0, 0.9); add(d, new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), m.glass), 0, T, 0); break;
    default: return;
  }
  wrap.add(d);
  flatten(d);
}

// Mehr Leben für alle Produktionsmaschinen: Bananen laufen am Eingang hinein und am Ausgang hinaus
function addMachineLife(type: string, wrap: THREE.Group, m: Model, T: number) {
  const def = BUILDINGS[type];
  const w = def.w, h = def.h, mat = mats();
  const g = new THREE.Group();
  // Bananen laufen am Eingang hinein und am Ausgang hinaus
  const mainZ = Math.floor(h / 2) + 0.5 - h / 2;
  const itemMat = new THREE.MeshStandardMaterial({ color: '#ffd21f', roughness: 0.5, emissive: '#5a4200', emissiveIntensity: 0.3 });
  const items: THREE.Mesh[] = [];
  for (let k = 0; k < 2; k++) { const it = add(g, new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.16, 4, 8), itemMat), 0, 0.27, mainZ); it.rotation.z = Math.PI / 2; it.castShadow = false; items.push(it); }
  // Warnleuchte auf dem Dach: blinkt amber, solange gearbeitet wird
  const lensMat = new THREE.MeshStandardMaterial({ color: '#6a4a10', emissive: '#ffb020', emissiveIntensity: 0, roughness: 0.3 });
  const lens = add(g, new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), lensMat), w / 2 - 0.3, T + 0.26, h / 2 - 0.3);
  lens.castShadow = false;
  // Süßwaren-Maschinen: Tropfen fallen von den Dachtanks in die Schüssel
  const sweets: Record<string, string> = { caramel: '#e08a28', choco: '#5a321b', glaze: '#f27aa8', refine: '#5a321b', mixer: '#f6a5c0' };
  const dropMat = sweets[type] ? new THREE.MeshStandardMaterial({ color: sweets[type], roughness: 0.15, emissive: sweets[type], emissiveIntensity: 0.15 }) : null;
  const drops: THREE.Mesh[] = [];
  if (dropMat) for (let k = 0; k < 1; k++) { const d = add(g, new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), dropMat), -0.1 + k * 0.1, T + 0.4, 0.35 - k * 0.1); d.scale.set(0.8, 1.3, 0.8); d.castShadow = false; drops.push(d); }
  wrap.add(g);
  const base = m.update;
  let tt = Math.random() * 10;
  m.update = (c) => {
    base(c);
    const on = c.status === 'working';
    tt += c.dt * (on ? 1 : 0);
    lensMat.emissiveIntensity = on ? (Math.floor(c.t * 3) % 2 ? 2.2 : 0.3) : 0.05;
    drops.forEach((d, k) => { d.visible = on; const f = (c.t * 1.4 + k * 0.33) % 1; d.position.y = T + 0.5 - f * f * 0.55; d.scale.y = 1.3 - f * 0.4; });
    items.forEach((it, k) => {
      const ph = (tt * 1.2 + k * 0.5) % 1, out = k % 2 === 1;
      it.visible = on;
      // Eingang: von außen bis in den Tunnel · Ausgang: aus der Haube heraus
      const x0 = out ? w / 2 - 0.35 : -w / 2 - 0.45, x1 = out ? w / 2 + 0.45 : -w / 2 + 0.3;
      it.position.x = x0 + (x1 - x0) * ph;
      it.scale.setScalar(Math.sin(ph * Math.PI) * 0.9 + 0.1);
    });
  };
}

export function createModel(type: string): Model {
  const m = createModelRaw(type);
  autoFlatten(m, type);
  return m;
}
function createModelRaw(type: string): Model {
  const grow = GROW[type];
  PORT_TYPE = type;
  if (!grow) return BUILDERS[type](type);
  const plate = new THREE.Group();
  PLATE_TARGET = plate;
  PORT_REQ = null;
  let m: Model;
  try { m = BUILDERS[type](type); } finally { PLATE_TARGET = null; }
  const [sx, sy] = grow;
  if (RESIZED.has(type)) plate.scale.set(sx, 1, sx);
  const d = m.detail;
  m.group.remove(d);
  d.scale.set(sx, sy, sx);
  d.position.y = -0.15 * (sy - 1); // Aufbau beginnt weiter auf der Platte (Plattenoberkante ≈ 0,15)
  const wrap = new THREE.Group();
  wrap.add(plate, d);
  m.group.add(wrap);
  m.detail = wrap;
  const req = PORT_REQ as { input: boolean; output: boolean } | null;
  if (req) { const pg = new THREE.Group(); drawPorts(pg, BUILDINGS[type].w, BUILDINGS[type].h, req.input, req.output, !!BUILDINGS[type].recipes, outputRows(type), inputRows(type)); wrap.add(pg); PORT_REQ = null; }
  decorate(type, wrap, m.height * sy - 0.15 * (sy - 1));
  m.lod.scale.y = sy;
  m.lod.position.y *= sy;
  beautifyMachine(type, wrap, m.height * sy);
  if (BUILDINGS[type].category === 'machine' && BUILDINGS[type].w <= 3) addMachineLife(type, wrap, m, m.height * sy - 0.15 * (sy - 1));
  return m;
}

// Durchsichtige Vorschau (grün/rot)
const ghostOk = new THREE.MeshBasicMaterial({ color: '#46ff7a', transparent: true, opacity: 0.45, depthWrite: false });
const ghostBad = new THREE.MeshBasicMaterial({ color: '#ff4a3a', transparent: true, opacity: 0.45, depthWrite: false });
export function createGhost(type: string): { group: THREE.Group; setValid: (ok: boolean) => void } {
  const model = createModel(type);
  model.lod.visible = false;
  const meshes: THREE.Mesh[] = [];
  model.group.traverse((o) => {
    const mm = o as THREE.Mesh;
    if (mm.isMesh) { mm.castShadow = false; mm.receiveShadow = false; meshes.push(mm); }
    if ((o as THREE.Light).isLight) o.visible = false;
  });
  meshes.forEach((mm) => { mm.material = ghostOk; });
  model.update({ t: 0, dt: 0, status: 'idle', speed: 1, fill: 0, target: null, filterStage: 2 });
  return {
    group: model.group,
    setValid: (ok) => meshes.forEach((mm) => { mm.material = ok ? ghostOk : ghostBad; }),
  };
}
