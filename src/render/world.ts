/*
 * Der 3D-Renderer. Liest die Simulation, verändert sie aber nie.
 */
import * as THREE from 'three';
import { MAP_W, MAP_H, PILE_CX, PILE_CY, PILE_R, BUILDINGS, machineSpeed, collectorRadius, DX, DY, dayPhaseAt, inputRows } from '../sim/defs';
import { AIRPORT, FUSION } from '../sim/recipes';
import { Sim, Building, Ent, outputCell, outputCells, inputCells, hasInput, hasOutput, rotatedSize, tileIndex, Blueprint } from '../sim/sim';
import { PileView } from './pileView';
import { BeltView } from './beltView';
import { Effects, formatMoney } from './effects';
import { isEn } from './../i18n';
const L = (de: string, en: string) => (isEn() ? en : de);
import { createModel, createGhost, Model, LAMP_MATS } from './models';
import { hallMarkingsTexture, floorTexture, floorRelief, wallTexture, hazardTexture, canvasTexture, bananaGeometry, bananaBunchGeometry, gridTexture } from './assets';
import { DroneView } from './droneView';
import { Character, nameSprite, CharacterLook } from './character';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Yard, lightState, Crossing } from './yard';
import { VISUAL as V } from './visualConfig';
import { Environment } from './environment';
import { Victory } from './victory';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

// Farbabstimmung nach dem Tonemapping: etwas mehr Kontrast und Farbe, warme Lichter, leichte Vignette
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, vignette: { value: V.post.vignette }, sat: { value: V.post.saturation }, contrast: { value: V.post.contrast } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float vignette, sat, contrast; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, sat);
      c = (c - 0.5) * contrast + 0.5;
      c *= mix(vec3(0.97, 0.99, 1.04), vec3(1.04, 1.0, 0.95), smoothstep(0.25, 0.85, l));
      vec2 d = vUv - 0.5; c *= 1.0 - vignette * dot(d, d) * 1.6;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

export interface Quality {
  name: string;
  shadows: boolean;
  shadowRes: number;
  pixelRatio: number;
  lod: number;
  pileInstances: boolean;
}
// weitester Abstand der Bau-Kamera: die ganze Halle passt ins Bild, aber sie schwebt nie im Leeren
const MAX_BUILD_DIST = 140;

export const QUALITIES: Quality[] = [
  { name: 'Niedrig', shadows: false, shadowRes: 1024, pixelRatio: 0.85, lod: 45, pileInstances: true },
  { name: 'Mittel', shadows: true, shadowRes: 1024, pixelRatio: 1, lod: 70, pileInstances: true },
  { name: 'Hoch', shadows: true, shadowRes: 2048, pixelRatio: 1.5, lod: 85, pileInstances: true },
  { name: 'Ultra', shadows: true, shadowRes: 4096, pixelRatio: 2, lod: 140, pileInstances: true },
];

interface BView { model: Model; key: string; ent: Building; center: THREE.Vector3; height: number }

export interface Preview {
  kind: 'none' | 'building' | 'belt' | 'demolish' | 'blueprint';
  type?: string;
  x?: number;
  y?: number;
  dir?: number;
  valid?: boolean;
  cells?: { x: number; y: number; dir: number; ok: boolean }[];
  rect?: { x0: number; y0: number; x1: number; y1: number };
  blueprint?: Blueprint;
}

export class GameRenderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  cam = { tx: PILE_CX, tz: PILE_CY + 22, dist: 82, yaw: 0, pitch: 0.82, follow: false, ty: 0, fp: false, look: 0 };
  // Spielfigur (Laufen-Modus)
  player = new Character();
  playerVisible = false;
  private tuning = { resScale: 1, lodScale: 1, shadows: 'auto' as 'auto' | 'on' | 'off', effects: true, ao: 'auto' as 'auto' | 'on' | 'off' };
  // Umgebungsverdeckung (dunklere Ecken & Fugen) über Nachbearbeitung
  private composer: EffectComposer | null = null;
  private aoPass: GTAOPass | null = null;
  private aoOn = false;
  private postOn = false;
  private bloom: UnrealBloomPass | null = null;
  private size = { w: 1, h: 1 };
  sim: Sim;
  quality = QUALITIES[2];
  private sun: THREE.DirectionalLight;
  private pile!: PileView;
  private belts = new BeltView();
  private fx = new Effects();
  private victory = new Victory();
  private views = new Map<number, BView>();
  private version = -1;
  private time = 0;
  private ghost: { type: string; g: ReturnType<typeof createGhost> } | null = null;
  private beltGhost: THREE.InstancedMesh;
  private radiusRing: THREE.Mesh;
  private radiusFill: THREE.Mesh;
  private selLines = new THREE.Group();
  private portGroup = new THREE.Group();
  private hoverBox: THREE.Mesh;
  private rectMesh: THREE.Mesh;
  private moneyAcc = new Map<number, number>();
  private itemAcc = new Map<number, number>();
  private popT = new Map<number, { t: number; prev: number; amp?: number }>();
  private warnAt = new Map<number, number>();
  private moneyTimer = 0;
  // ---- LKW-Zufahrtsstraßen der Verkaufsstände (aus der Sim abgeleitet): Asphalt, Randlinien, Mittellinie
  private roadGroup = new THREE.Group();
  private roadSet: Set<number> | null = null;
  private roadTimer = 0;
  private roadMeshes: THREE.InstancedMesh[] = [];
  // Ampel-Lampen: [Gruppe][rot, gelb, grün] – Gruppe 0 = Zufahrten, 1 = Außenstraße
  private lightMats = [0, 1].map(() => ['#ff2a1a', '#ffb31a', '#2bff5a'].map((c) => new THREE.MeshStandardMaterial({ color: '#222', emissive: c, emissiveIntensity: 0, roughness: 0.3 })));
  private streetLampMat = new THREE.MeshStandardMaterial({ color: '#fff6dc', emissive: '#ffd890', emissiveIntensity: 0.2 });
  private updateLights() {
    for (let g = 0; g < 2; g++) {
      const st = lightState(this.time, g as 0 | 1);
      this.lightMats[g].forEach((m, k) => { const on = (k === 0 && st === 0) || (k === 1 && st === 1) || (k === 2 && st === 2); m.emissiveIntensity = on ? 3.2 : 0.04; m.color.set(on ? '#ffffff' : '#222'); });
    }
  }
  private updateRoads(dt: number) {
    this.roadTimer -= dt;
    if (this.roadTimer > 0) return;
    this.roadTimer = 0.25;
    const cells = this.sim.roadCellSet();
    if (cells === this.roadSet) return;
    this.roadSet = cells;
    for (const m of this.roadMeshes) { this.roadGroup.remove(m); m.dispose(); }
    this.roadMeshes = [];
    if (!cells.size) { this.yard.crossings = []; return; }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number) => {
      const im = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
      im.receiveShadow = true; im.frustumCulled = false; im.count = 0;
      this.roadGroup.add(im); this.roadMeshes.push(im); return im;
    };
    const asphaltTex = canvasTexture(64, 64, (ctx) => {
      ctx.fillStyle = '#3a3e45'; ctx.fillRect(0, 0, 64, 64);
      for (let i = 0; i < 260; i++) { const c = 48 + Math.random() * 30; ctx.fillStyle = `rgba(${c},${c},${c + 4},0.55)`; ctx.fillRect(Math.random() * 64, Math.random() * 64, 1.5, 1.5); }
    });
    const flat = (w: number, d: number) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
    const po = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    const tiles = mk(flat(1, 1), new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.88, metalness: 0.04, ...po }), cells.size);
    const W = MAP_W;
    for (const i of cells) { m4.compose(v.set((i % W) + 0.5, 0.009, ((i / W) | 0) + 0.5), q.identity(), sc); tiles.setMatrixAt(tiles.count++, m4); }
    const inRing = (x: number, z: number) => { const e = Math.min(x, W - x, z, MAP_H - z); return e > 4 && e < 11; };
    // Randlinien: nur dort, wo das Nachbarfeld keine Straße ist (Kreuzungen bleiben offen)
    let ne = 0;
    for (const i of cells) for (let d = 0; d < 4; d++) { const x = (i % W) + DX[d], y = ((i / W) | 0) + DY[d]; if (!cells.has(y * W + x)) ne++; }
    const edges = mk(flat(1, 0.09), new THREE.MeshStandardMaterial({ color: '#e9e6dc', roughness: 0.6, ...po, polygonOffsetFactor: -3 }), ne);
    for (const i of cells) {
      const cx = (i % W) + 0.5, cz = ((i / W) | 0) + 0.5;
      for (let d = 0; d < 4; d++) {
        const x = (i % W) + DX[d], y = ((i / W) | 0) + DY[d];
        if (cells.has(y * W + x)) continue;
        if (inRing(cx, cz)) continue; // auf der Außenstraße keine Randlinien der Zufahrt
        q.setFromAxisAngle(up, d % 2 ? 0 : Math.PI / 2);
        m4.compose(v.set(cx + DX[d] * 0.38, 0.012, cz + DY[d] * 0.38), q, sc);
        edges.setMatrixAt(edges.count++, m4);
      }
    }
    // Kreuzungen: Ende einer Zufahrt, das auf einer anderen Straße liegt (Einmündung)
    const paths = this.sim.roadPaths();
    const centerOf = new Set<number>();
    for (const p of paths) for (let k = 0; k < p.path.length - 1; k++) centerOf.add(p.path[k]);
    const junctions: { j: number; p1: number; p2: number; p3: number }[] = [];
    for (const p of paths) {
      const n = p.path.length;
      if (n < 4) continue;
      const j = p.path[n - 1];
      // mündet in eine andere Straße (deren Mittelfeld) – das Tor selbst ist keine Kreuzung
      if (!paths.some((o) => o !== p && o.path.includes(j))) continue;
      junctions.push({ j, p1: p.path[n - 2], p2: p.path[n - 3], p3: p.path[n - 4] });
    }
    const nearJ = (x: number, z: number) => junctions.some(({ j }) => Math.max(Math.abs((j % W) + 0.5 - x), Math.abs(((j / W) | 0) + 0.5 - z)) < 1.6);
    // Gelbe, gestrichelte Mittellinie entlang jedes Wegs (folgt den Kurven) – auf Kreuzungen frei
    let nd = 0; for (const p of paths) nd += p.path.length;
    const dash = mk(flat(0.55, 0.1), new THREE.MeshStandardMaterial({ color: '#f2c21b', roughness: 0.5, ...po, polygonOffsetFactor: -3 }), nd);
    for (const p of paths) for (let k = 0; k + 1 < p.path.length; k++) {
      if (k % 2) continue;
      const a = p.path[k], b = p.path[k + 1];
      const ax = (a % W) + 0.5, az = ((a / W) | 0) + 0.5, bx = (b % W) + 0.5, bz = ((b / W) | 0) + 0.5;
      if (nearJ((ax + bx) / 2, (az + bz) / 2) || inRing((ax + bx) / 2, (az + bz) / 2)) continue;
      q.setFromAxisAngle(up, Math.atan2(-(bz - az), bx - ax));
      m4.compose(v.set((ax + bx) / 2, 0.013, (az + bz) / 2), q, sc);
      dash.setMatrixAt(dash.count++, m4);
    }
    // Haltelinie + Zebrastreifen an jeder Einmündung
    const white = new THREE.MeshStandardMaterial({ color: '#f1efe8', roughness: 0.55, ...po, polygonOffsetFactor: -4 });
    const stop = mk(flat(0.2, 2.7), white, junctions.length);
    const zebra = mk(flat(0.62, 0.26), white, junctions.length * 5);
    const box = mk(flat(2.9, 2.9), new THREE.MeshStandardMaterial({ color: '#34373d', roughness: 0.9, ...po, polygonOffsetFactor: -3 }), junctions.length);
    for (const { j, p1, p2, p3 } of junctions) {
      const c = (i: number) => [(i % W) + 0.5, ((i / W) | 0) + 0.5];
      const [jx, jz] = c(j), [x1, z1] = c(p1), [x2, z2] = c(p2), [x3, z3] = c(p3);
      // Kreuzungsfläche (etwas dunkler, frisch asphaltiert)
      m4.compose(v.set(jx, 0.0115, jz), q.identity(), sc); box.setMatrixAt(box.count++, m4);
      // Haltelinie am Rand der Kreuzung (zwischen p2 und p1), quer zur Fahrtrichtung
      const ux = x1 - x2, uz = z1 - z2;
      q.setFromAxisAngle(up, Math.atan2(-uz, ux));
      m4.compose(v.set(x1 - ux * 0.5, 0.014, z1 - uz * 0.5), q, sc); stop.setMatrixAt(stop.count++, m4);
      // Zebrastreifen davor (zwischen p3 und p2), Streifen in Fahrtrichtung
      const wx = x2 - x3, wz = z2 - z3;
      q.setFromAxisAngle(up, Math.atan2(-wz, wx));
      for (let k = -2; k <= 2; k++) {
        m4.compose(v.set(x2 - wx * 0.45 - wz * k * 0.5, 0.014, z2 - wz * 0.45 + wx * k * 0.5), q, sc);
        zebra.setMatrixAt(zebra.count++, m4);
      }
    }
    // ---- Kreuzungen mit der Außenstraße (Ring 4–11 Felder vom Rand): Ampeln, Haltelinien, Zebrastreifen
    const edgeDist = (i: number) => { const x = i % W, y = (i / W) | 0; return Math.min(x, W - 1 - x, y, MAP_H - 1 - y) + 0.5; };
    const crossings: (Crossing & { k: number; path: number[] })[] = [];
    const seen = new Set<number>();
    for (const p of paths) {
      const k = p.path.length - 1;
      if (k < 2) continue;
      const c = p.path[k];
      if (edgeDist(c) > 7.6 || seen.has(c)) continue; // endet nicht auf der Außenstraße (sondern an einer anderen Zufahrt)
      seen.add(c);
      const a = p.path[k - 2];
      let ux = (c % W) - (a % W), uz = ((c / W) | 0) - ((a / W) | 0);
      const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
      if (Math.abs(ux) > Math.abs(uz)) { ux = Math.sign(ux); uz = 0; } else { uz = Math.sign(uz) || 1; ux = 0; }
      crossings.push({ x: (c % W) + 0.5, z: ((c / W) | 0) + 0.5, ux, uz, k, path: p.path });
    }
    // Tor-Einmündung: immer eine Ampelkreuzung (LKW kommen hier herein)
    { const gx = Math.floor(W / 2) + 0.5, gz = MAP_H - 7.5;
      if (!crossings.some((c) => Math.hypot(c.x - gx, c.z - gz) < 6)) crossings.push({ x: gx, z: gz, ux: 0, uz: -1, k: 0, path: [] }); }
    this.yard.crossings = crossings.map(({ x, z, ux, uz }) => ({ x, z, ux, uz }));
    const xbox = mk(flat(5.2, 5.2), new THREE.MeshStandardMaterial({ color: '#30333a', roughness: 0.9, ...po, polygonOffsetFactor: -3 }), crossings.length);
    const xstop = mk(flat(0.22, 2.7), white, crossings.length * 3);
    const xzebra = mk(flat(0.9, 0.28), white, crossings.length * 26);
    // Ampel: Mast + Gehäuse + drei Lampen (Lampen zeigen in +z, also zum ankommenden Verkehr)
    const poleGeo = new THREE.CylinderGeometry(0.07, 0.09, 3.0, 8).translate(0, 1.5, 0);
    const houseGeo = new THREE.BoxGeometry(0.42, 1.15, 0.3).translate(0, 3.15, 0);
    const visorGeo = new THREE.BoxGeometry(0.46, 0.05, 0.22).translate(0, 0, 0.2);
    const lampGeo = new THREE.CircleGeometry(0.12, 14).translate(0, 0, 0.16);
    const metal = new THREE.MeshStandardMaterial({ color: '#2b2e33', roughness: 0.45, metalness: 0.6 });
    const yellowBox = new THREE.MeshStandardMaterial({ color: '#f2c21b', roughness: 0.5 });
    const NL = crossings.length * 3;
    const poles = mk(poleGeo, metal, NL), houses = mk(houseGeo, yellowBox, NL);
    const visors = mk(visorGeo, metal, NL * 3);
    const lamps = [0, 1].map((g) => [0, 1, 2].map((k) => mk(lampGeo, this.lightMats[g][k], NL)));
    for (const m of [poles, houses]) m.castShadow = true;
    const light = (x: number, z: number, fx: number, fz: number, g: 0 | 1) => {
      q.setFromAxisAngle(up, Math.atan2(fx, fz));
      m4.compose(v.set(x, 0, z), q, sc); poles.setMatrixAt(poles.count++, m4); houses.setMatrixAt(houses.count++, m4);
      [3.5, 3.15, 2.8].forEach((h, k) => {
        m4.compose(v.set(x, h, z), q, sc); lamps[g][k].setMatrixAt(lamps[g][k].count++, m4);
        m4.compose(v.set(x, h + 0.14, z), q, sc); visors.setMatrixAt(visors.count++, m4);
      });
    };
    for (const c of crossings) {
      const { x, z, ux, uz } = c;
      const rx = -uz, rz = ux; // rechts, in Fahrtrichtung zum Tor
      void xbox;
      // Haltelinie der Zufahrt (vor der Kreuzung) und der Außenstraße auf beiden Seiten
      q.setFromAxisAngle(up, Math.atan2(-uz, ux));
      m4.compose(v.set(x - ux * 2.9, 0.015, z - uz * 2.9), q, sc); xstop.setMatrixAt(xstop.count++, m4);
      q.setFromAxisAngle(up, Math.atan2(-rz, rx));
      for (const sgn of [1, -1]) {
        m4.compose(v.set(x + rx * sgn * 2.9 + ux * sgn * 1.75, 0.015, z + rz * sgn * 2.9 + uz * sgn * 1.75), q, sc.set(1, 1, 1));
        xstop.setMatrixAt(xstop.count++, m4);
      }
      // Zebrastreifen über die Außenstraße, auf beiden Seiten der Zufahrt
      q.setFromAxisAngle(up, Math.atan2(-rz, rx));
      for (const sgn of [1, -1]) for (let k = -6; k <= 6; k++) {
        m4.compose(v.set(x + rx * sgn * 3.9 + ux * k * 0.55, 0.015, z + rz * sgn * 3.9 + uz * k * 0.55), q, sc);
        xzebra.setMatrixAt(xzebra.count++, m4);
      }
      // Ampeln: eine für die Zufahrt (rechts vor der Haltelinie), je eine für die Außenstraße in beiden Richtungen
      light(x - ux * 3.3 + rx * 1.9, z - uz * 3.3 + rz * 1.9, -ux, -uz, 0);
      light(x + rx * 3.3 + ux * 1.9, z + rz * 3.3 + uz * 1.9, rx, rz, 1);
      light(x - rx * 3.3 - ux * 1.9, z - rz * 3.3 - uz * 1.9, -rx, -rz, 1);
    }
    // ---- Straßenlaternen entlang jeder Zufahrt (alle 12 Felder, rechte Seite), nachts an
    let nl = 0; for (const p of paths) nl += Math.ceil(p.path.length / 12);
    const lpole = mk(new THREE.CylinderGeometry(0.06, 0.08, 3.6, 8).translate(0, 1.8, 0), metal, nl);
    const larm = mk(new THREE.BoxGeometry(0.07, 0.07, 1.0).translate(0, 3.55, 0.45), metal, nl);
    const lhead = mk(new THREE.BoxGeometry(0.28, 0.08, 0.42).translate(0, 3.5, 0.9), this.streetLampMat, nl);
    lpole.castShadow = true;
    for (const p of paths) for (let k = 6; k + 2 < p.path.length; k += 12) {
      const a = p.path[k - 1], b = p.path[k + 1];
      let ux = (b % W) - (a % W), uz = ((b / W) | 0) - ((a / W) | 0);
      if (ux === 0 && uz === 0) continue;
      const l = Math.hypot(ux, uz); ux /= l; uz /= l;
      if (Math.abs(ux) > 0.1 && Math.abs(uz) > 0.1) continue; // nicht in Kurven
      const c = p.path[k], cx = (c % W) + 0.5, cz = ((c / W) | 0) + 0.5;
      const rx = -uz, rz = ux;
      const lx = cx + rx * 2.0, lz = cz + rz * 2.0;
      if (inRing(lx, lz)) continue;
      q.setFromAxisAngle(up, Math.atan2(-rx, -rz)); // Arm ragt über die Straße
      m4.compose(v.set(lx, 0, lz), q, sc);
      lpole.setMatrixAt(lpole.count++, m4); larm.setMatrixAt(larm.count++, m4); lhead.setMatrixAt(lhead.count++, m4);
    }
    // ---- Stoppschilder an den Einmündungen (rechts vor der Haltelinie)
    const octo = new THREE.CylinderGeometry(0.34, 0.34, 0.04, 8).rotateX(Math.PI / 2).rotateZ(Math.PI / 8).translate(0, 2.05, 0.06);
    const rim = new THREE.CylinderGeometry(0.37, 0.37, 0.03, 8).rotateX(Math.PI / 2).rotateZ(Math.PI / 8).translate(0, 2.05, 0.035);
    const stopTex = canvasTexture(128, 128, (ctx) => {
      ctx.fillStyle = '#d42a1f'; ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 40px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('STOP', 64, 66);
    });
    const face = new THREE.CircleGeometry(0.3, 8).rotateZ(Math.PI / 8).translate(0, 2.05, 0.085);
    const spole = mk(new THREE.CylinderGeometry(0.045, 0.05, 2.1, 6).translate(0, 1.05, 0), metal, junctions.length);
    const srim = mk(rim, new THREE.MeshStandardMaterial({ color: '#f4f4f0', roughness: 0.5 }), junctions.length);
    const sbody = mk(octo, new THREE.MeshStandardMaterial({ color: '#c8261c', roughness: 0.5 }), junctions.length);
    const sface = mk(face, new THREE.MeshStandardMaterial({ map: stopTex, roughness: 0.5 }), junctions.length);
    spole.castShadow = true;
    for (const { j, p1, p2 } of junctions) {
      const c = (i: number) => [(i % W) + 0.5, ((i / W) | 0) + 0.5];
      const [x1, z1] = c(p1), [x2, z2] = c(p2);
      let ux = x1 - x2, uz = z1 - z2; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l;
      const rx = -uz, rz = ux;
      void j;
      const sx = x2 + rx * 1.75, sz = z2 + rz * 1.75;
      q.setFromAxisAngle(up, Math.atan2(-ux, -uz));
      m4.compose(v.set(sx, 0, sz), q, sc);
      for (const m of [spole, srim, sbody, sface]) m.setMatrixAt(m.count++, m4);
    }
    for (const m of this.roadMeshes) m.instanceMatrix.needsUpdate = true;
  }

  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private selection: number[] = [];
  private selKey = '';
  preview: Preview = { kind: 'none' };
  sellZone!: THREE.Mesh;
  /** Rote Sperrzone im gelben Ring zeigen (beim Platzieren eines Verkaufsstands) */
  setSellZone(on: boolean) { if (this.sellZone) this.sellZone.visible = on; }
  private cursorViews = new Map<string, THREE.Group>();
  myPid = 'me';
  viewRect = { x0: 0, y0: 0, x1: MAP_W, y1: MAP_H };

  constructor(canvas: HTMLCanvasElement, sim: Sim) {
    this.sim = sim;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = V.exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.4, 520);
    this.scene.add(this.camera); // damit Dinge „an der Kamera“ (Banane in der Hand) gezeichnet werden
    this.initHeldView();
    this.scene.background = new THREE.Color(V.sky);
    this.scene.fog = new THREE.Fog(V.fog.color, V.fog.near, V.fog.far);

    // Licht
    // Umgebungsspiegelung: Metall, Lack und Glas glänzen realistisch
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = V.ambient.envIntensity;
    pmrem.dispose();
    this.hemi = new THREE.HemisphereLight(V.ambient.sky, V.ambient.ground, V.ambient.intensity);
    this.scene.add(this.hemi);
    // Hallenlampen: warmes Licht, das nachts angeht
    this.lampLight = new THREE.HemisphereLight('#ffd9a0', '#3a2c18', 0);
    this.scene.add(this.lampLight);
    this.sun = new THREE.DirectionalLight(V.sun.color, V.sun.intensity);
    this.sun.castShadow = true;
    this.sun.shadow.bias = V.sun.shadowBias;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
    const fill = this.fill = new THREE.DirectionalLight(V.ambient.fill, V.ambient.fillIntensity);
    fill.position.set(60, 40, 200);
    this.scene.add(fill);

    this.buildHall();
    this.pile = new PileView(sim);
    this.scene.add(this.victory.group, this.pile.group, this.belts.group, this.fx.group, this.selLines, this.portGroup, this.player.root, this.drones.group);
    this.player.root.visible = false;

    // Vorschau-Objekte
    const arrowTex = canvasTexture(64, 64, (ctx) => {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(4, 4, 56, 56);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(14, 18); ctx.lineTo(50, 32); ctx.lineTo(14, 46); ctx.closePath(); ctx.fill();
    }, false);
    const arrowGeo = new THREE.PlaneGeometry(0.92, 0.92).rotateX(-Math.PI / 2).translate(0, 0.22, 0);
    this.beltGhost = new THREE.InstancedMesh(arrowGeo, new THREE.MeshBasicMaterial({ map: arrowTex, transparent: true, depthWrite: false, opacity: 0.85 }), 1024);
    this.beltGhost.count = 0;
    this.beltGhost.frustumCulled = false;
    this.beltGhost.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(1024 * 3), 3);
    this.scene.add(this.beltGhost);
    this.radiusRing = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe14a', transparent: true, opacity: 0.9, depthWrite: false }));
    this.radiusFill = new THREE.Mesh(new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe14a', transparent: true, opacity: 0.12, depthWrite: false, depthTest: false }));
    this.radiusRing.renderOrder = 5;
    this.radiusFill.renderOrder = 4;
    this.radiusRing.visible = this.radiusFill.visible = false;
    this.scene.add(this.radiusRing, this.radiusFill);
    this.hoverBox = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#ff4a3a', transparent: true, opacity: 0.35, depthWrite: false }));
    this.hoverBox.visible = false;
    this.scene.add(this.hoverBox);
    this.rectMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#4ab0ff', transparent: true, opacity: 0.22, depthWrite: false }));
    this.rectMesh.visible = false;
    this.scene.add(this.rectMesh);
    this.setQuality(this.quality);
  }

  private buildHall() {
    const ft = floorTexture();
    ft.repeat.set(MAP_W / 8, MAP_H / 8);
    ft.anisotropy = 16;
    const relief = floorRelief();
    relief.repeat.set(MAP_W / 8, MAP_H / 8);
    relief.anisotropy = 16;
    // Boden mit großflächigen Helligkeitsunterschieden und Bananenstaub rund um den Berg (Vertex-Farben)
    const fg = new THREE.PlaneGeometry(MAP_W, MAP_H, MAP_W, MAP_H).rotateX(-Math.PI / 2).translate(MAP_W / 2, 0, MAP_H / 2);
    const fp = fg.attributes.position;
    const col = new Float32Array(fp.count * 3);
    const h2 = (x: number, y: number) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
    const vnoise = (x: number, y: number) => {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const a = h2(ix, iy), b = h2(ix + 1, iy), c = h2(ix, iy + 1), d = h2(ix + 1, iy + 1);
      return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    };
    for (let i = 0; i < fp.count; i++) {
      const x = fp.getX(i), z = fp.getZ(i);
      const n = vnoise(x / 22, z / 22) * 0.6 + vnoise(x / 7 + 40, z / 7) * 0.3 + vnoise(x / 2.5, z / 2.5 + 9) * 0.1;
      let rr = 0.8 + n * 0.26, gg = rr * 0.995, bb = rr * 1.0;
      // Bananenstaub: leicht gelblich und etwas dunkler direkt am Berg
      const dPile = Math.hypot(x - PILE_CX, z - PILE_CY) - PILE_R;
      const dust = Math.max(0, 1 - dPile / 9) * (0.75 + vnoise(x / 3, z / 3) * 0.5);
      rr *= 1 - dust * 0.04; gg *= 1 - dust * 0.08; bb *= 1 - dust * 0.22;
      // Ränder der Halle etwas dunkler (weniger begangen, mehr Staub)
      const edge = Math.min(x, z, MAP_W - x, MAP_H - z);
      const e = Math.max(0, 1 - edge / 5) * 0.08;
      col[i * 3] = rr - e; col[i * 3 + 1] = gg - e; col[i * 3 + 2] = bb - e;
    }
    fg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const floor = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ map: ft, vertexColors: true, roughness: 0.95, roughnessMap: relief, bumpMap: relief, bumpScale: 1.2, metalness: 0.05, envMapIntensity: 0.9 }));
    floor.receiveShadow = true;
    this.scene.add(floor);
    // Hallenmarkierungen: Warnrand, Fahrspur zum Tor, Ladebuchten, Zonenfelder
    const mt = hallMarkingsTexture(MAP_W, MAP_H, MAP_W / 2, PILE_CX, PILE_CY, PILE_R);
    mt.anisotropy = 8;
    const marks = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W, MAP_H).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: mt, transparent: true, roughness: 0.9, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    marks.position.set(MAP_W / 2, 0.004, MAP_H / 2);
    marks.receiveShadow = true;
    this.scene.add(marks);
    this.scene.add(this.roadGroup);
    // Bauraster (nur in der Bau-Ansicht)
    const gt = gridTexture();
    gt.repeat.set(MAP_W, MAP_H);
    gt.anisotropy = 8;
    this.grid = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W, MAP_H).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: gt, transparent: true, opacity: 0.3, depthWrite: false }));
    this.grid.position.set(MAP_W / 2, 0.006, MAP_H / 2);
    this.grid.renderOrder = 1;
    this.scene.add(this.grid);
    // Gelbe Sicherheitslinien entlang der Wände (Gehweg für Arbeiter)
    const lineMat = new THREE.MeshStandardMaterial({ color: '#f2c230', roughness: 0.5 });
    for (const [x, z, w, d] of [[MAP_W / 2, 1.6, MAP_W - 2.4, 0.14], [MAP_W / 2, MAP_H - 1.6, MAP_W - 2.4, 0.14], [1.6, MAP_H / 2, 0.14, MAP_H - 3.2], [MAP_W - 1.6, MAP_H / 2, 0.14, MAP_H - 3.2]] as const) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), lineMat);
      l.position.set(x, 0.008, z);
      l.receiveShadow = true;
      this.scene.add(l);
    }

    // Warnring um die Bananenzone
    const hz = hazardTexture();
    hz.repeat.set(80, 1);
    const ring = new THREE.Mesh(new THREE.RingGeometry(PILE_R * 1.145, PILE_R * 1.145 + 0.5, 160, 1), new THREE.MeshStandardMaterial({ map: hz, roughness: 0.7 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(PILE_CX, 0.012, PILE_CY);
    ring.receiveShadow = true;
    this.scene.add(ring);
    // Sperrzone für Verkaufsstände: rote Fläche im gelben Ring (nur sichtbar, wenn man einen Verkaufsstand platziert)
    this.sellZone = new THREE.Mesh(new THREE.CircleGeometry(PILE_R * 1.145 + 3, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0.2, depthWrite: false }));
    this.sellZone.position.set(PILE_CX, 0.03, PILE_CY);
    this.sellZone.visible = false;
    this.scene.add(this.sellZone);

    // Fabrikgelände unter freiem Himmel: Mauer, Dschungel, Flutlicht, Hütten, Arbeiter
    this.yard = new Yard();
    this.scene.add(this.yard.group);
    this.env = new Environment();
    this.scene.add(this.env.group);
    this.buildEggs();
    // Ein paar Bananen sind vom Berg heruntergekullert
    this.scatter = this.buildScatter();
    this.scene.add(this.scatter);
    this.bunches = this.buildBunches();
    this.scene.add(this.bunches);
    this.buildLinks();
  }

  private drones = new DroneView();
  private lastFly = new Map<number, number>();

  private grid!: THREE.Mesh;
  setGrid(on: boolean) { if (this.grid) this.grid.visible = on; }

  // ---------------------------------------------------------------- Tag & Nacht
  private hemi!: THREE.HemisphereLight;
  private lampLight!: THREE.HemisphereLight;
  private fill!: THREE.DirectionalLight;
  // ---------------------------------------------------------------- Easter Eggs
  private gold!: THREE.Group;
  private goldFound = false;
  private discoT = 0;
  private rainT = 0;
  readonly goldPos = { x: MAP_W - 9, z: MAP_H - 13 };
  private buildEggs() {
    const mat = new THREE.MeshStandardMaterial({ color: '#ffcc2e', metalness: 1, roughness: 0.12, emissive: '#b07a00', emissiveIntensity: 0.55 });
    const b = new THREE.Mesh(bananaGeometry({ len: 0.9, radius: 0.12, bend: 0.2, seg: 12 }), mat);
    b.rotation.z = 0.5;
    this.gold = new THREE.Group();
    this.gold.add(b);
    const glow = new THREE.PointLight('#ffd24a', 1.6, 7, 2);
    this.gold.add(glow);
    this.gold.position.set(this.goldPos.x, 0.9, this.goldPos.z);
    this.scene.add(this.gold);
  }
  setGoldFound(found: boolean) { this.goldFound = found; this.gold.visible = !found; }
  nearGold(x: number, z: number) { return !this.goldFound && Math.hypot(x - this.goldPos.x, z - this.goldPos.z) < 1.8; }
  /** Boden-Ring an einer Stelle (Bauen, Aufrüsten, Auswählen) */
  /** Gebäude wippt kurz (amp 1 = voll, kleiner = dezent) */
  popBuilding(id: number, amp = 1) { if (!this.popT.has(id)) this.popT.set(id, { t: 0, prev: 0, amp }); }
  /** Feier-Effekt an einem Ort: Ring, Zahl/Text und Wippen des Gebäudes dort */
  celebrate(x: number, z: number, text: string, kind: 'money' | 'bonus' | 'power' | 'warn' | 'info' | 'items' = 'bonus', color = '#ffd21f') {
    this.fx.pulse(new THREE.Vector3(x, this.groundHeight(x, z) + 0.1, z), color, 2);
    this.celebQ.push({ x, z, text, kind, ttl: 0.6 });
  }
  private celebQ: { x: number; z: number; text: string; kind: 'money' | 'bonus' | 'power' | 'warn' | 'info' | 'items'; ttl: number }[] = [];
  private runCelebrations(dt: number) {
    for (let i = this.celebQ.length - 1; i >= 0; i--) {
      const c = this.celebQ[i];
      let hit = false;
      for (const v of this.views.values()) {
        if (c.x >= v.ent.x && c.x <= v.ent.x + v.ent.w && c.z >= v.ent.y && c.z <= v.ent.y + v.ent.h) {
          this.fx.text(new THREE.Vector3(v.center.x, v.height + 1.6, v.center.z), c.text, c.kind);
          this.popT.set(v.ent.id, { t: 0, prev: this.popT.get(v.ent.id)?.prev ?? 0 });
          hit = true;
          break;
        }
      }
      c.ttl -= dt;
      if (hit || c.ttl <= 0) this.celebQ.splice(i, 1);
    }
  }
  pulse(x: number, z: number, color = '#ffe14a', size = 1.6) { this.fx.pulse(new THREE.Vector3(x, this.groundHeight(x, z) + 0.1, z), color, size); }
  // Zielmarke der Maussteuerung: Ring am Boden unter dem Mauszeiger
  private aimMark: THREE.Mesh | null = null;
  setAim(x: number | null, z: number) {
    if (x === null) { if (this.aimMark) this.aimMark.visible = false; return; }
    if (!this.aimMark) {
      this.aimMark = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe14a', transparent: true, opacity: 0.85, depthWrite: false, depthTest: false }));
      this.aimMark.renderOrder = 9;
      this.scene.add(this.aimMark);
    }
    this.aimMark.visible = true;
    this.aimMark.position.set(x, this.groundHeight(x, z) + 0.06, z);
  }
  private shakeT = 0;
  shake(amount: number) { this.shakeT = Math.max(this.shakeT, amount); }
  private snowAcc = 0;
  private inWinter = (() => { const d = new Date(); return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6); })();
  startDisco(sec: number) { this.discoT = sec; }
  startRain(sec: number) { this.rainT = sec; }
  /** Siegesfeier: Feuerwerk über der Halle, Kamera fährt zurück und schaut über den Berg */
  startVictory() {
    this.victory.start(PILE_CX, PILE_CY + 15);
    this.shake(0.8);
    const c = this.cam;
    c.follow = false; c.tx = PILE_CX; c.tz = PILE_CY + 20; c.dist = 130; c.pitch = 0.5;
  }
  confettiAt(x: number, z: number) {
    for (let i = 0; i < 60; i++) this.fx.fly(new THREE.Vector3(x, 0.8, z), new THREE.Vector3(x + (Math.random() - 0.5) * 9, 0.1, z + (Math.random() - 0.5) * 9), 0.8 + Math.random() * 0.7, 3 + Math.random() * 4);
  }
  private updateEggs(dt: number) {
    if (!this.goldFound) {
      this.gold.rotation.y += dt * 1.6;
      this.gold.position.y = 0.9 + Math.sin(this.time * 2) * 0.12;
      if (Math.random() < dt * 4) this.fx.steam(new THREE.Vector3(this.goldPos.x + (Math.random() - 0.5) * 0.8, 1.1, this.goldPos.z + (Math.random() - 0.5) * 0.8), '#ffe066', 0.4);
    }
    // Kamerawackeln (Meilensteine)
    if (this.shakeT > 0.001) {
      const a = this.shakeT * 0.35;
      this.camera.position.x += (Math.random() - 0.5) * a; this.camera.position.y += (Math.random() - 0.5) * a; this.camera.position.z += (Math.random() - 0.5) * a;
      this.shakeT *= Math.exp(-dt * 4);
    }
    // Winter: Schneeflocken (Dezember bis 6. Januar)
    if (this.inWinter && this.tuning.effects) {
      this.snowAcc += dt * 40;
      while (this.snowAcc >= 1) {
        this.snowAcc -= 1;
        const c = this.cam, rad = Math.min(60, c.dist);
        this.fx.flake(new THREE.Vector3(c.tx + (Math.random() - 0.5) * rad * 1.6, 12 + Math.random() * 14, c.tz + (Math.random() - 0.5) * rad * 1.2));
      }
    }
    if (this.discoT > 0) {
      this.discoT -= dt;
      const h = (this.time * 0.6) % 1;
      this.hemi.color.setHSL(h, 0.85, 0.62);
      this.sun.color.setHSL((h + 0.5) % 1, 0.9, 0.62);
      this.fill.color.setHSL((h + 0.25) % 1, 0.9, 0.6);
      this.hemi.intensity = 1.1;
      if (this.discoT <= 0) { this.hemi.color.set(V.ambient.sky); this.fill.color.set(V.ambient.fill); }
    }
    if (this.rainT > 0) {
      this.rainT -= dt;
      const c = this.cam;
      for (let i = 0; i < 2; i++) {
        const x = c.tx + (Math.random() - 0.5) * 50, z = c.tz + (Math.random() - 0.5) * 40;
        this.fx.fly(new THREE.Vector3(x, 22 + Math.random() * 8, z), new THREE.Vector3(x + (Math.random() - 0.5) * 3, 0.15, z), 1.3 + Math.random() * 0.6, 0);
      }
    }
  }

  private yard!: Yard;
  private env!: Environment;
  private bulbMat = new THREE.MeshStandardMaterial({ color: '#fff3d0', emissive: '#ffd890', emissiveIntensity: 0.2 });
  dayNight = true;
  dayPhase = 0.34;          // 0 = Mitternacht, 0.5 = Mittag (Start: Vormittag)
  private dayCol = { bg: new THREE.Color(V.sky), night: new THREE.Color('#0e1220'), sunDay: new THREE.Color(V.sun.color), sunNight: new THREE.Color('#7f9cff'), dusk: new THREE.Color('#ff9a5a') };
  private updateDayNight(dt: number) {
    if (this.dayNight) this.dayPhase = dayPhaseAt(this.sim.tick); // dieselbe Tageszeit wie in der Simulation (Strom-Verkauf)
    const p = this.dayNight ? this.dayPhase : 0.5;
    const day = THREE.MathUtils.smoothstep(Math.sin((p - 0.25) * Math.PI * 2), -0.25, 0.35); // 0 Nacht … 1 Tag
    const dusk = Math.max(0, 1 - Math.abs(Math.sin((p - 0.25) * Math.PI * 2)) * 4) * (1 - Math.abs(day - 0.5) * 2 + 0.3);
    this.sun.intensity = 0.1 + (V.sun.intensity - 0.1) * day;
    this.sun.color.copy(this.dayCol.sunNight).lerp(this.dayCol.sunDay, day).lerp(this.dayCol.dusk, Math.min(0.6, dusk * 0.6));
    this.hemi.intensity = 0.12 + (V.ambient.intensity - 0.12) * day;
    this.fill.intensity = 0.08 + (V.ambient.fillIntensity - 0.08) * day;
    this.lampLight.intensity = (1 - day) * 0.62;
    this.bulbMat.emissiveIntensity = 0.2 + (1 - day) * 3;
    this.yard?.setNight(1 - day);
    this.streetLampMat.emissiveIntensity = 0.15 + Math.max(0, 0.85 - day) * 4;
    if (this.poolMat) this.poolMat.opacity = Math.max(0, 0.9 - day * 1.2) * 0.34; // Arbeitslicht unter den Maschinen: bei Dämmerung und Nacht
    this.scene.environmentIntensity = 0.12 + (V.ambient.envIntensity - 0.12) * day;
    this.renderer.toneMappingExposure = V.exposure * (0.84 + 0.16 * day);
    const bg = (this.scene.background as THREE.Color);
    bg.copy(this.dayCol.night).lerp(this.dayCol.bg, day);
    (this.scene.fog as THREE.Fog).color.copy(bg);
  }

  // Herumliegende Bananen rund um den Berg (Deko, verschwinden unter Gebäuden)
  private scatter!: THREE.InstancedMesh;
  private scatterPos: { x: number; z: number; m: THREE.Matrix4 }[] = [];
  private scatterVersion = -1;
  private buildScatter(): THREE.InstancedMesh {
    const geo = bananaGeometry({ len: 0.48, radius: 0.062, bend: 0.12, seg: 9, radial: 7, green: 0.3 });
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, envMapIntensity: 0.55 }), 140);
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < 140; i++) {
      const a = rnd() * Math.PI * 2;
      const r = PILE_R + 0.4 + Math.pow(rnd(), 3) * 4;
      const x = PILE_CX + Math.cos(a) * r, z = PILE_CY + Math.sin(a) * r;
      if (x < 1 || z < 1 || x > MAP_W - 1 || z > MAP_H - 1) continue;
      e.set((rnd() - 0.5) * 0.3, rnd() * Math.PI * 2, Math.PI / 2 * (rnd() < 0.5 ? 0 : 0.0) + (rnd() - 0.5) * 0.3);
      q.setFromEuler(e);
      v.set(x, 0.1, z);
      const s0 = 0.6 + rnd() * 0.25;
      sc.set(s0, s0, s0);
      this.scatterPos.push({ x, z, m: new THREE.Matrix4().compose(v, q, sc) });
    }
    mesh.count = 0;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    return mesh;
  }
  // ---------------------------------------------------------------- Übergabestücke und Arbeitslicht
  // Steht der Ausgang einer Maschine direkt an einem anderen Gebäude, liegt dazwischen immer eine sichtbare
  // Übergaberutsche (kurzes Förderstück mit gelb-schwarzem Rahmen und Fließrichtungs-Pfeil).
  private linkBase!: THREE.InstancedMesh;
  private linkRail!: THREE.InstancedMesh;
  private linkChev!: THREE.InstancedMesh;
  private linkPipe!: THREE.InstancedMesh;
  private poolMesh!: THREE.InstancedMesh;
  private poolMat!: THREE.MeshBasicMaterial;
  private linkVersion = -1;
  private buildLinks() {
    const base = new THREE.InstancedMesh(new THREE.BoxGeometry(0.96, 0.08, 0.76), new THREE.MeshStandardMaterial({ color: '#3a3f47', roughness: 0.5, metalness: 0.6 }), 300);
    const rails = mergeGeometries([new THREE.BoxGeometry(0.96, 0.09, 0.06).translate(0, 0.045, 0.4), new THREE.BoxGeometry(0.96, 0.09, 0.06).translate(0, 0.045, -0.4)])!;
    const rail = new THREE.InstancedMesh(rails, new THREE.MeshStandardMaterial({ color: '#f2c230', roughness: 0.45, metalness: 0.15 }), 300);
    const chev = new THREE.InstancedMesh(new THREE.ConeGeometry(0.17, 0.34, 3).rotateZ(-Math.PI / 2).rotateX(Math.PI / 2).scale(1, 0.3, 1), new THREE.MeshBasicMaterial({ color: '#ffa31a' }), 300);
    // Rohrleitung über der Rutsche: Kupferrohr mit Flanschen, verbindet die beiden Gebäude auch in der Höhe
    const pipeGeo = mergeGeometries([
      new THREE.CylinderGeometry(0.07, 0.07, 1.5, 12).rotateZ(Math.PI / 2),
      new THREE.CylinderGeometry(0.11, 0.11, 0.07, 12).rotateZ(Math.PI / 2).translate(-0.5, 0, 0),
      new THREE.CylinderGeometry(0.11, 0.11, 0.07, 12).rotateZ(Math.PI / 2).translate(0.5, 0, 0),
    ])!;
    const pipe = new THREE.InstancedMesh(pipeGeo, new THREE.MeshStandardMaterial({ color: '#c87533', roughness: 0.3, metalness: 0.85 }), 300);
    for (const m of [base, rail, chev, pipe]) { m.count = 0; m.frustumCulled = false; m.receiveShadow = true; this.scene.add(m); }
    pipe.castShadow = true; this.linkPipe = pipe;
    base.castShadow = true;
    this.linkBase = base; this.linkRail = rail; this.linkChev = chev;
    const tex = canvasTexture(128, 128, (ctx) => { const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#000000'); ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128); }, false);
    this.poolMat = new THREE.MeshBasicMaterial({ color: '#ffe2a8', alphaMap: tex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    this.poolMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), this.poolMat, 800);
    this.poolMesh.count = 0; this.poolMesh.frustumCulled = false; this.poolMesh.renderOrder = 6;
    this.scene.add(this.poolMesh);
  }
  private updateLinks() {
    if (this.linkVersion === this.sim.structVersion) return;
    this.linkVersion = this.sim.structVersion;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    let n = 0, pn = 0;
    for (const e of this.sim.ents.values()) {
      if (e.kind !== 'building') continue;
      const def = BUILDINGS[e.type];
      if (def.category !== 'power' && def.category !== 'accu' && pn < 800) {
        const r = Math.max(def.w, def.h) * 0.75 + 0.9;
        m4.compose(v.set(e.x + e.w / 2, 0.035, e.y + e.h / 2), q.identity(), s.set(r, 1, r)); this.poolMesh.setMatrixAt(pn++, m4);
      }
      if ((def.category !== 'machine' && def.category !== 'collector' && def.category !== 'storage') || !hasOutput(e.type)) continue;
      for (const [ox, oy] of outputCells(e)) {
        const t = this.sim.entAt(ox, oy);
        if (!t || t.kind !== 'building' || !hasInput(t.type) || n >= 300) continue;
        q.setFromAxisAngle(up, -e.dir * Math.PI / 2);
        m4.compose(v.set(ox + 0.5 - DX[e.dir] * 0.5, 0.2, oy + 0.5 - DY[e.dir] * 0.5), q, s.set(1, 1, 1));
        this.linkBase.setMatrixAt(n, m4); this.linkRail.setMatrixAt(n, m4);
        m4.compose(v.set(ox + 0.5 - DX[e.dir] * 0.5, 0.27, oy + 0.5 - DY[e.dir] * 0.5), q, s.set(1, 1, 1));
        this.linkChev.setMatrixAt(n, m4);
        m4.compose(v.set(ox + 0.5 - DX[e.dir] * 0.5, 0.62 + (n % 3) * 0.12, oy + 0.5 - DY[e.dir] * 0.5), q, s.set(1, 1, 1));
        this.linkPipe.setMatrixAt(n, m4);
        n++;
      }
    }
    for (const m of [this.linkBase, this.linkRail, this.linkChev, this.linkPipe]) { m.count = n; m.instanceMatrix.needsUpdate = true; }
    this.poolMesh.count = pn; this.poolMesh.instanceMatrix.needsUpdate = true;
  }

  private bunches!: THREE.InstancedMesh;
  private bunchPos: { x: number; z: number; m: THREE.Matrix4 }[] = [];
  /** Abstehende Bananenstauden am Fuß des Bergs */
  private buildBunches(): THREE.InstancedMesh {
    const geo = bananaBunchGeometry(5, { len: 0.8, radius: 0.1, bend: 0.2, green: 0.35 });
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, envMapIntensity: 0.6 }), 90);
    let seed = 11;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    for (let i = 0; i < 90; i++) {
      const a = rnd() * Math.PI * 2, r = PILE_R + 0.2 + Math.pow(rnd(), 2) * 3.2;
      const x = PILE_CX + Math.cos(a) * r, z = PILE_CY + Math.sin(a) * r;
      if (x < 1 || z < 1 || x > MAP_W - 1 || z > MAP_H - 1) continue;
      e.set((rnd() - 0.5) * 0.4, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.5);
      q.setFromEuler(e);
      const s0 = 0.5 + rnd() * 0.4;
      v.set(x, 0.1 + s0 * 0.04, z); sc.set(s0, s0, s0);
      this.bunchPos.push({ x, z, m: new THREE.Matrix4().compose(v, q, sc) });
    }
    mesh.count = 0; mesh.castShadow = true; mesh.receiveShadow = true;
    return mesh;
  }
  // Liegt in der Nähe (höchstens r Felder) ein Bananenfeld? Dann ist es sinnvoll, dass dort Bananen liegen.
  private nearPile(tx: number, tz: number, r: number): boolean {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const x = tx + dx, z = tz + dz;
      if (x >= 0 && z >= 0 && x < MAP_W && z < MAP_H && this.sim.pile[z * MAP_W + x] > 0) return true;
    }
    return false;
  }
  private updateScatter() {
    if (this.scatterVersion === this.sim.structVersion) return;
    this.scatterVersion = this.sim.structVersion;
    let bn = 0;
    for (const p of this.bunchPos) {
      const tx = Math.floor(p.x), tz = Math.floor(p.z);
      if (this.sim.entAt(tx, tz) || this.sim.pile[tz * MAP_W + tx] || !this.nearPile(tx, tz, 3)) continue;
      this.bunches.setMatrixAt(bn++, p.m);
    }
    this.bunches.count = bn;
    this.bunches.instanceMatrix.needsUpdate = true;
    let n = 0;
    for (const p of this.scatterPos) {
      const tx = Math.floor(p.x), tz = Math.floor(p.z);
      if (this.sim.entAt(tx, tz) || this.sim.pile[tz * MAP_W + tx] || !this.nearPile(tx, tz, 4)) continue;
      this.scatter.setMatrixAt(n++, p.m);
    }
    this.scatter.count = n;
    this.scatter.instanceMatrix.needsUpdate = true;
  }

  setSim(sim: Sim) {
    this.sim = sim;
    this.scene.remove(this.pile.group);
    this.pile.dispose();
    this.pile = new PileView(sim);
    this.pile.lodDistance = this.quality.lod;
    this.pile.setShadows(this.quality.shadows, this.quality.shadows && this.quality.shadowRes >= 4096);
    this.scene.add(this.pile.group);
    for (const v of this.views.values()) this.scene.remove(v.model.group);
    this.views.clear();
    this.version = -1;
    this.selection = [];
    this.selKey = '';
  }

  // Feineinstellungen aus dem Einstellungs-Menü
  setTuning(t: Partial<GameRenderer['tuning']>, fov?: number) {
    Object.assign(this.tuning, t);
    if (fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    this.setQuality(this.quality);
  }

  setQuality(preset: Quality) {
    this.quality = preset;
    const t = this.tuning;
    const q = { ...preset, shadows: t.shadows === 'auto' ? preset.shadows : t.shadows === 'on', lod: preset.lod * t.lodScale };
    this.renderer.setPixelRatio(Math.max(0.4, Math.min(window.devicePixelRatio || 1, q.pixelRatio) * t.resScale));
    this.renderer.shadowMap.enabled = q.shadows;
    this.sun.castShadow = q.shadows;
    this.aoOn = t.ao === 'on' || (t.ao === 'auto' && preset.shadowRes >= 4096);
    // Bild-Nachbearbeitung (Kantenglättung, Leuchten, Farbabstimmung) ab „Hoch“ mit Effekten
    this.postOn = this.aoOn || (preset.shadowRes >= 2048 && t.effects);
    if (this.aoPass) this.aoPass.enabled = this.aoOn;
    if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(this.size.w, this.size.h); }
    if (this.sun.shadow.mapSize.x !== q.shadowRes) {
      this.sun.shadow.mapSize.set(q.shadowRes, q.shadowRes);
      this.sun.shadow.map?.dispose();
      (this.sun.shadow as unknown as { map: null }).map = null;
    }
    this.pile.lodDistance = q.lod;
    this.lodDist = q.lod;
    this.pile.setShadows(q.shadows, q.shadows && q.shadowRes >= 4096);
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => { x.needsUpdate = true; }); else if (m) m.needsUpdate = true;
    });
  }

  private ensureComposer() {
    if (this.composer) return;
    const rt = new THREE.WebGLRenderTarget(this.size.w, this.size.h, { type: THREE.HalfFloatType, samples: 4 });
    const c = new EffectComposer(this.renderer, rt);
    c.addPass(new RenderPass(this.scene, this.camera));
    const ao = new GTAOPass(this.scene, this.camera, this.size.w, this.size.h);
    ao.updateGtaoMaterial({ radius: 0.7, distanceExponent: 1.3, thickness: 1.2, scale: 1.1 });
    ao.blendIntensity = V.post.aoIntensity;
    ao.enabled = this.aoOn;
    c.addPass(ao);
    // Nur wirklich helle Stellen leuchten nach (Lampen, Reaktoren, Raketenfeuer, Sonne auf Metall)
    const bloom = new UnrealBloomPass(new THREE.Vector2(this.size.w / 2, this.size.h / 2), V.post.bloomStrength, V.post.bloomRadius, V.post.bloomThreshold);
    c.addPass(bloom);
    c.addPass(new OutputPass());
    c.addPass(new ShaderPass(GradeShader));
    c.setPixelRatio(this.renderer.getPixelRatio());
    c.setSize(this.size.w, this.size.h);
    this.composer = c;
    this.aoPass = ao;
    this.bloom = bloom;
  }

  resize(w: number, h: number) {
    this.size = { w, h };
    this.composer?.setSize(w, h);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- Kamera
  pan(dx: number, dz: number) {
    this.cam.tx = Math.max(6, Math.min(MAP_W - 6, this.cam.tx + dx));
    this.cam.tz = Math.max(6, Math.min(MAP_H - 6, this.cam.tz + dz));
  }
  zoom(f: number) {
    this.cam.dist = this.cam.follow ? Math.max(1.8, Math.min(25, this.cam.dist * f)) : Math.max(7, Math.min(MAX_BUILD_DIST, this.cam.dist * f));
  }
  rotate(dyaw: number, dpitch: number) {
    this.cam.yaw += dyaw;
    const lo = this.cam.follow ? -0.15 : 0.42;
    this.cam.pitch = Math.max(lo, Math.min(1.48, this.cam.pitch + dpitch));
  }

  // Höhe des Bodens: Hallenboden, Bananenberg oder Förderband
  groundHeight(x: number, z: number): number {
    let h = Math.max(0, this.pile.surfaceHeight(x, z));
    const e = this.sim.entAt(Math.floor(x), Math.floor(z));
    if (e && e.kind === 'belt') h = Math.max(h, 0.2);
    else if (e && e.kind === 'building' && BUILDINGS[e.type].category === 'logistic') h = Math.max(h, 0.24);
    return h;
  }

  lodDist = 95;
  focus(x: number, z: number) { this.cam.tx = x; this.cam.tz = z; }

  private updateCamera() {
    const c = this.cam;
    if (!c.fp && this.camera.near < 0.2) { this.camera.near = 0.4; this.camera.updateProjectionMatrix(); }
    if (c.fp && this.camera.near > 0.2) { this.camera.near = 0.08; this.camera.updateProjectionMatrix(); }
    // nie so weit raus, dass die Halle im Leeren schwebt; Blickpunkt bleibt in der Halle
    if (!c.follow) {
      c.dist = Math.min(c.dist, MAX_BUILD_DIST);
      c.tx = Math.max(6, Math.min(MAP_W - 6, c.tx));
      c.tz = Math.max(6, Math.min(MAP_H - 6, c.tz));
    }
    const h = Math.sin(c.pitch) * c.dist;
    const r = Math.cos(c.pitch) * c.dist;
    if (c.fp) {
      // Ego-Perspektive: Kamera auf Augenhöhe der Figur, Blick nach yaw und look (positiv = nach oben)
      const eye = c.ty + 0.98, cl = Math.cos(c.look);
      this.camera.position.set(c.tx, eye, c.tz);
      this.camera.lookAt(c.tx - Math.sin(c.yaw) * cl, eye + Math.sin(c.look), c.tz - Math.cos(c.yaw) * cl);
    } else if (c.follow) {
      // Dritte-Person-Kamera hinter der Spielfigur
      const ty = c.ty + 0.95;
      let cy = ty + h;
      const cx = c.tx + Math.sin(c.yaw) * r, cz = c.tz + Math.cos(c.yaw) * r;
      cy = Math.max(cy, this.groundHeight(cx, cz) + 0.6);
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(c.tx, ty, c.tz);
    } else {
      const px = c.tx + Math.sin(c.yaw) * r, pz = c.tz + Math.cos(c.yaw) * r;
      // nie in den Bananenberg (oder Boden) hineinfahren
      this.camera.position.set(px, Math.max(h, this.groundHeight(px, pz) + 1.5), pz);
      this.camera.lookAt(c.tx, 0, c.tz);
    }
    // Sichtbarer Bereich (grob) für das Ausblenden entfernter Objekte
    const reach = c.follow || c.fp ? 95 : c.dist * (1.25 + (1.5 - c.pitch) * 0.9) + 6;
    this.viewRect = { x0: c.tx - reach, y0: c.tz - reach, x1: c.tx + reach, y1: c.tz + reach };
    // Schatten folgen der Kamera
    const s = Math.min(90, Math.max(22, c.dist * 0.95));
    const sc = this.sun.shadow.camera;
    if (sc.right !== s) {
      sc.left = -s; sc.right = s; sc.top = s; sc.bottom = -s; sc.near = 1; sc.far = 260;
      sc.updateProjectionMatrix();
    }
    this.sun.position.set(c.tx + V.sun.offset[0], V.sun.offset[1], c.tz + V.sun.offset[2]);
    this.sun.target.position.set(c.tx, 0, c.tz);
  }

  // ---------------------------------------------------------------- Auswahl per Maus
  private setRay(cx: number, cy: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
  }

  groundPoint(cx: number, cy: number): THREE.Vector3 | null {
    this.updateCamera();
    this.setRay(cx, cy);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, p) ? p : null;
  }

  pickTile(cx: number, cy: number): { x: number; y: number } | null {
    const p = this.groundPoint(cx, cy);
    return p ? { x: Math.floor(p.x), y: Math.floor(p.z) } : null;
  }

  // Trifft der Klick den Bananenberg? -> Feldindex
  pickPile(cx: number, cy: number): number {
    this.updateCamera();
    this.setRay(cx, cy);
    const hit = this.pile.raycast(this.raycaster);
    if (!hit) return -1;
    const x = Math.floor(hit.x), y = Math.floor(hit.z);
    const t = this.sim.nearestPileTile(x, y, 2);
    return t;
  }

  // Gebäude unter dem Mauszeiger (inkl. Höhe)
  pickEntity(cx: number, cy: number): Ent | undefined {
    this.updateCamera();
    this.setRay(cx, cy);
    const objs: THREE.Object3D[] = [];
    for (const v of this.views.values()) objs.push(v.model.group);
    const hit = this.raycaster.intersectObjects(objs, true)[0];
    if (hit) {
      let o: THREE.Object3D | null = hit.object;
      while (o && !(o.userData && o.userData.id)) o = o.parent;
      if (o) return this.sim.get(o.userData.id);
    }
    const t = this.pickTile(cx, cy);
    return t ? this.sim.entAt(t.x, t.y) : undefined;
  }

  // ---------------------------------------------------------------- Abgleich mit der Simulation
  private syncBuildings() {
    if (this.sim.structVersion === this.version) return;
    this.version = this.sim.structVersion;
    const seen = new Set<number>();
    for (const e of this.sim.ents.values()) {
      if (e.kind !== 'building') continue;
      seen.add(e.id);
      const key = `${e.type}|${e.x}|${e.y}|${e.dir}`;
      let v = this.views.get(e.id);
      if (v && v.key.split('|')[0] !== e.type) { this.scene.remove(v.model.group); v = undefined; }
      if (!v) {
        const model = createModel(e.type);
        model.group.userData.id = e.id;
        this.scene.add(model.group);
        v = { model, key: '', ent: e, center: new THREE.Vector3(), height: 1.5 };
        this.views.set(e.id, v);
      }
      v.ent = e;
      if (v.key !== key) {
        v.key = key;
        v.model.group.position.set(e.x + e.w / 2, 0, e.y + e.h / 2);
        v.model.group.rotation.y = -e.dir * Math.PI / 2;
        v.center.set(e.x + e.w / 2, 0, e.y + e.h / 2);
        const box = new THREE.Box3().setFromObject(v.model.detail);
        v.height = Math.max(1, box.max.y);
      }
    }
    for (const [id, v] of this.views) {
      if (!seen.has(id)) { this.scene.remove(v.model.group); this.views.delete(id); }
    }
    this.selKey = '';
  }

  setSelection(ids: number[]) { this.selection = ids; this.selKey = ''; }

  private updateSelectionVisuals() {
    const key = this.selection.join(',') + '|' + this.version + '|' + this.preview.kind + (this.preview.type || '') + this.preview.x + ',' + this.preview.y + ',' + this.preview.dir;
    if (key === this.selKey) return;
    this.selKey = key;
    this.selLines.clear();
    this.portGroup.clear();
    const lineMat = new THREE.LineBasicMaterial({ color: '#4ab0ff' });
    for (const id of this.selection) {
      const e = this.sim.get(id);
      if (!e) continue;
      const w = e.kind === 'belt' ? 1 : e.w, h = e.kind === 'belt' ? 1 : e.h;
      const hgt = e.kind === 'belt' ? 0.4 : (this.views.get(id)?.height || 1.5) + 0.1;
      const l = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.08, hgt, h + 0.08)), lineMat);
      l.position.set(e.x + w / 2, hgt / 2, e.y + h / 2);
      this.selLines.add(l);
      if (e.kind === 'building' && this.selection.length === 1) this.addPorts(e);
    }
    if (this.preview.kind === 'building' && this.preview.type) {
      this.addPorts({ type: this.preview.type, x: this.preview.x!, y: this.preview.y!, dir: this.preview.dir! });
    }
  }

  private addPorts(b: { type: string; x: number; y: number; dir: number }) {
    const inMat = new THREE.MeshBasicMaterial({ color: V.accent.input });          // Haupt-Einlass: große grüne Pfeilspitze
    const sideMat = new THREE.MeshBasicMaterial({ color: V.accent.sideInput });        // Neben-Einlass (Trichter): kleiner blauer Rhombus
    const outMat = new THREE.MeshBasicMaterial({ color: '#ffa31a' });         // Ausgang: orange
    const cone = new THREE.ConeGeometry(0.22, 0.45, 4).rotateZ(-Math.PI / 2);
    const diamond = new THREE.OctahedronGeometry(0.17).scale(1, 0.7, 1);
    const place = (x: number, y: number, dir: number, mat: THREE.Material, side = false) => {
      const m = new THREE.Mesh(side ? diamond : cone, mat);
      m.position.set(x + 0.5, side ? 0.7 : 0.55, y + 0.5);
      m.rotation.y = -dir * Math.PI / 2;
      this.portGroup.add(m);
    };
    const t = b.type;
    const mask = (b as { outMask?: number }).outMask ?? 7;
    if (t === 'crossing') {
      for (let d = 0; d < 4; d++) place(b.x + DX[d], b.y + DY[d], d, outMat);
      return;
    }
    if (t === 'splitter') { [b.dir, (b.dir + 1) % 4, (b.dir + 3) % 4].forEach((d, i) => { if (mask & (1 << i)) place(b.x + DX[d], b.y + DY[d], d, outMat); }); }
    else if (t === 'filter') { place(b.x + DX[b.dir], b.y + DY[b.dir], b.dir, outMat); for (const d of [(b.dir + 1) % 4, (b.dir + 3) % 4]) place(b.x + DX[d], b.y + DY[d], d, outMat); }
    else if (hasOutput(t)) { for (const [ox, oy] of outputCells(b)) place(ox, oy, b.dir, outMat); }
    if (t === 'merger') { for (const d of [b.dir, (b.dir + 1) % 4, (b.dir + 3) % 4]) place(b.x - DX[d], b.y - DY[d], d, inMat); }
    else if (hasInput(t)) { const cells = inputCells(b); const rows = BUILDINGS[t].category === 'machine' || BUILDINGS[t].category === 'storage' ? inputRows(t) : [Math.floor(cells.length / 2)]; cells.forEach(([ix, iy], i) => place(ix, iy, b.dir, rows.includes(i) ? inMat : sideMat, !rows.includes(i))); }
  }

  private updatePreview() {
    const p = this.preview;
    // Gebäude-Vorschau
    if (p.kind === 'building' && p.type) {
      if (!this.ghost || this.ghost.type !== p.type) {
        if (this.ghost) this.scene.remove(this.ghost.g.group);
        this.ghost = { type: p.type, g: createGhost(p.type) };
        this.scene.add(this.ghost.g.group);
      }
      const [w, h] = rotatedSize(BUILDINGS[p.type], p.dir!);
      this.ghost.g.group.visible = true;
      this.ghost.g.group.position.set(p.x! + w / 2, 0.02, p.y! + h / 2);
      this.ghost.g.group.rotation.y = -p.dir! * Math.PI / 2;
      this.ghost.g.setValid(!!p.valid);
    } else if (this.ghost) {
      this.ghost.g.group.visible = false;
    }
    // Arbeitsradius
    let radius = 0, rx = 0, rz = 0;
    if (p.kind === 'building' && p.type && BUILDINGS[p.type].category === 'collector') {
      const [w, h] = rotatedSize(BUILDINGS[p.type], p.dir!);
      radius = collectorRadius(BUILDINGS[p.type], 1);
      rx = p.x! + w / 2; rz = p.y! + h / 2;
    } else if (this.selection.length === 1) {
      const e = this.sim.get(this.selection[0]);
      if (e && e.kind === 'building' && BUILDINGS[e.type].category === 'collector') {
        radius = collectorRadius(BUILDINGS[e.type], e.level);
        rx = e.x + e.w / 2; rz = e.y + e.h / 2;
      }
    }
    this.radiusRing.visible = this.radiusFill.visible = radius > 0;
    if (radius > 0) {
      this.radiusRing.position.set(rx, 0.05, rz);
      this.radiusFill.position.set(rx, 0.04, rz);
      this.radiusRing.scale.set(radius, 1, radius);
      this.radiusFill.scale.set(radius, 1, radius);
    }
    // Bänder / Blaupause
    const ghostCells: { x: number; y: number; dir: number; ok: boolean }[] = [];
    if (p.kind === 'belt' && p.cells) ghostCells.push(...p.cells);
    if (p.kind === 'blueprint' && p.blueprint) {
      for (const e of p.blueprint.entries) {
        if (e.belt) ghostCells.push({ x: p.x! + e.dx, y: p.y! + e.dy, dir: e.dir, ok: !!p.valid });
        else for (const [cx, cy] of this.sim.footprint(e.type!, p.x! + e.dx, p.y! + e.dy, e.dir)) ghostCells.push({ x: cx, y: cy, dir: e.dir, ok: !!p.valid });
      }
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
    const ok = new THREE.Color('#46ff7a'), bad = new THREE.Color('#ff4a3a');
    let n = 0;
    for (const c of ghostCells.slice(0, 1024)) {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -c.dir * Math.PI / 2);
      v.set(c.x + 0.5, 0, c.y + 0.5);
      m4.compose(v, q, s);
      this.beltGhost.setMatrixAt(n, m4);
      this.beltGhost.setColorAt(n, c.ok ? ok : bad);
      n++;
    }
    this.beltGhost.count = n;
    this.beltGhost.instanceMatrix.needsUpdate = true;
    if (this.beltGhost.instanceColor) this.beltGhost.instanceColor.needsUpdate = true;
    // Abriss-Markierung / Auswahlrechteck
    this.hoverBox.visible = false;
    this.rectMesh.visible = false;
    if (p.rect) {
      const { x0, y0, x1, y1 } = p.rect;
      const target = p.kind === 'demolish' ? this.hoverBox : this.rectMesh;
      target.visible = true;
      if (target === this.hoverBox) {
        target.scale.set(x1 - x0 + 1.05, 1.6, y1 - y0 + 1.05);
        target.position.set((x0 + x1 + 1) / 2, 0.8, (y0 + y1 + 1) / 2);
      } else {
        target.scale.set(x1 - x0 + 1, 1, y1 - y0 + 1);
        target.position.set((x0 + x1 + 1) / 2, 0.06, (y0 + y1 + 1) / 2);
      }
    }
  }

  // ---------------------------------------------------------------- Frame
  render(dt: number, alpha: number) {
    this.time += dt;
    this.updateCamera();
    this.syncBuildings();
    this.updateLinks();
    this.pile.sync();
    this.pile.update(dt, this.camera.position);
    this.updateBeacon();
    this.updateDayNight(dt);
    this.yard.blocked = (x, z) => {
      const tx = Math.floor(x), tz = Math.floor(z);
      if (tx < 0 || tz < 0 || tx >= MAP_W || tz >= MAP_H) return false;
      // Bananenberg mit 2 Feldern Sicherheitsabstand (der Berg ist sichtbar etwas breiter als seine Felder)
      for (let oz = -2; oz <= 2; oz++) for (let ox = -2; ox <= 2; ox++) {
        const x2 = tx + ox, z2 = tz + oz;
        if (x2 >= 0 && z2 >= 0 && x2 < MAP_W && z2 < MAP_H && this.sim.pile[tileIndex(x2, z2)] > 0) return true;
      }
      const e = this.sim.entAt(tx, tz);
      return !!e && e.kind === 'building';
    };
    this.yard.update(dt, this.time);
    this.updateRoads(dt);
    this.updateLights();
    this.env.refresh(this.sim.structVersion, (x, z) => { const tx = Math.floor(x), tz = Math.floor(z); return !!this.sim.entAt(tx, tz); });
    this.updateEggs(dt);
    this.victory.update(dt);
    this.updateScatter();
    this.belts.update(this.sim, this.time, alpha, this.viewRect);
    this.drones.update(this.sim, dt, this.time, alpha, (x, z) => this.groundHeight(x, z));

    // Gebäude animieren (nur sichtbare), Detailstufe nach Entfernung
    const camPos = this.camera.position;
    const vr = this.viewRect;
    for (const v of this.views.values()) {
      const e = v.ent;
      const visible = e.x + e.w >= vr.x0 && e.x <= vr.x1 && e.y + e.h >= vr.y0 && e.y <= vr.y1;
      v.model.group.visible = visible;
      if (!visible) continue;
      // Große Gebäude bleiben länger detailliert (man sieht sie von weit her)
      // Platzhalter-Klötze nur noch auf großer Entfernung (praktisch nur bei „Niedrig“)
      const far = v.center.distanceTo(camPos) > this.lodDist * (2.4 + Math.max(0, e.w - 2) * 0.5);
      v.model.detail.visible = !far;
      v.model.lod.visible = far;
      // Sammler, die nur warten, weil das Band voll ist: gelb statt rot (kein Fehler)
      v.model.lamp.material = LAMP_MATS[e.status === 'blocked' && BUILDINGS[e.type].category === 'collector' ? 'idle' : e.status];
      if (far) continue;
      const def = BUILDINGS[e.type];
      let target: { x: number; z: number } | null = null;
      if (def.category === 'collector' && e.target >= 0) {
        const tx = (e.target % MAP_W) + 0.5 - v.center.x, tz = Math.floor(e.target / MAP_W) + 0.5 - v.center.z;
        // Welt -> lokal (Gegen-Drehung)
        const a = e.dir * Math.PI / 2;
        target = { x: tx * Math.cos(a) + tz * Math.sin(a), z: -tx * Math.sin(a) + tz * Math.cos(a) };
      }
      const cap = def.capacity || 1;
      v.model.update({
        t: this.time + e.id * 0.37, dt, status: e.status, speed: machineSpeed(def, e.level) || 1,
        fill: def.category === 'storage' ? e.inBuf.length / cap : e.type === 'airport' ? e.inBuf.length / AIRPORT.terminalCap : e.type === 'fusion' ? e.inBuf.length / FUSION.hopper : 0, target, filterStage: e.filter,
        outMask: e.outMask, tier: e.level - 1, prio: e.prio,
        air: e.air, burn: e.type === 'fusion' ? e.progress / FUSION.coreSecs : 0,
      });
      // Mehr Leben: arbeitende Maschinen „stampfen“ leicht im Takt und sprühen ab und zu Funken
      if (def.category === 'machine' || def.category === 'collector') {
        const on = e.status === 'working';
        const k = on ? 1 + Math.abs(Math.sin((this.time + e.id * 0.7) * (def.category === 'machine' ? 7 : 3.5))) * 0.012 : 1;
        v.model.group.scale.y += (k - v.model.group.scale.y) * Math.min(1, dt * 14);
        if (on && this.tuning.effects && def.category === 'machine' && e.w <= 3 && Math.random() < dt * 0.3 && v.center.distanceTo(camPos) < 45) {
          this.fx.steam(v.center.clone().setY(v.height * 0.9 + 0.2).add(new THREE.Vector3((Math.random() - 0.5) * e.w * 0.5, 0, (Math.random() - 0.5) * e.h * 0.5)), '#ffe08a', 0.35);
        }
      }
      if (this.tuning.effects && e.status === 'working' && v.model.emitters.length && Math.random() < dt * V.particles.steamDensity * (e.type === 'reactor' ? 16 : e.type === 'burner' ? 8 : 5)) {
        // Kühltürme: große, langsam aufsteigende Dampfwolken
        const big = e.type === 'reactor' ? 9 + Math.random() * 5 : e.type === 'burner' ? 3 + Math.random() * 2 : e.type.startsWith('works') ? 1.6 : 1;
        for (const em of v.model.emitters) {
          const wp = em.getWorldPosition(new THREE.Vector3());
          this.fx.steam(wp, e.type === 'digger' || e.type === 'burner' ? '#555555' : e.type === 'reactor' ? '#eef1f5' : '#ffffff', big);
        }
      }
    }

    this.runCelebrations(dt);
    // Wippen: Gebäude „poppen“ beim Platzieren, Upgraden und bei Verkäufen
    for (const [id, pp] of this.popT) {
      const v = this.views.get(id);
      pp.t += dt;
      const k = pp.t / 0.45;
      const b = k >= 1 || !v ? 0 : 0.1 * Math.sin(Math.PI * k) * (1 - k * 0.4) * (pp.amp ?? 1);
      if (v) { v.model.group.scale.x = v.model.group.scale.z = 1 + b; v.model.group.scale.y += b - pp.prev; }
      pp.prev = b;
      if (k >= 1 || !v) this.popT.delete(id);
    }
    // Ereignisse aus der Simulation -> Effekte
    let flyBudget = 24;
    for (const ev of this.sim.events) {
      if (ev.t === 'grab' && flyBudget > 0 && ev.tile !== undefined) {
        const v = this.views.get(ev.id!);
        if (!v || !v.model.group.visible) continue;
        // höchstens ~3 fliegende Bananen pro Sekunde und Sammler (schnelle Bagger sonst ein Bananen-Sturm)
        const lf = this.lastFly.get(ev.id!) ?? -1;
        if (this.time - lf < 0.33) continue;
        this.lastFly.set(ev.id!, this.time);
        flyBudget--;
        if (this.tuning.effects && Math.random() < 0.55 * V.particles.dustDensity) { const tp = this.pile.tileTop(ev.tile); for (let k = 0; k < 2; k++) this.fx.dust(tp.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.15, (Math.random() - 0.5) * 0.6))); }
        this.fx.fly(this.pile.tileTop(ev.tile), v.center.clone().setY(1.2), 0.5, 1.5);
        if (this.tuning.effects && Math.random() < 0.12) this.rollFrom(ev.tile);
      } else if (ev.t === 'manualGrab' && ev.tile !== undefined && ev.pid !== undefined && ev.pid !== this.myPid) {
        const cur = this.cursorViews.get(ev.pid);
        if (cur) this.fx.fly(this.pile.tileTop(ev.tile), cur.position.clone().setY(0.9), 0.5, 1.5);
      } else if (ev.t === 'manualGrab' && ev.tile !== undefined && this.cam.follow) {
        if (this.tuning.effects && Math.random() < 0.6) this.rollFrom(ev.tile);
        // Im Laufen-Modus fliegt die Banane in die Hand der Figur
        this.fx.fly(this.pile.tileTop(ev.tile), this.player.root.position.clone().add(new THREE.Vector3(0, 0.7, 0)), 0.4, 0.8);
      } else if (ev.t === 'manualGrab' && ev.tile !== undefined) {
        // Fliegt zur Kamera (in den Schälbereich unten rechts)
        const to = new THREE.Vector3(0.72, -0.75, 0.5).unproject(this.camera);
        to.sub(camPos).normalize().multiplyScalar(6).add(camPos);
        this.fx.fly(this.pile.tileTop(ev.tile), to, 0.45, 2);
      } else if (ev.t === 'droneGrab' && ev.tile !== undefined && flyBudget > 0) {
        flyBudget--;
        const top = this.pile.tileTop(ev.tile);
        this.fx.fly(top, top.clone().setY(top.y + 0.6), 0.3, 0.3);
      } else if (ev.t === 'managerUp' && ev.id) {
        const v = this.views.get(ev.id);
        if (v && this.tuning.effects) for (let k = 0; k < 4; k++) this.fx.steam(v.center.clone().setY(1.4 + k * 0.2), '#7dff9a');
      } else if (ev.t === 'truck' && ev.id) {
        const v = this.views.get(ev.id);
        if (v && v.ent.type !== 'port') { const r = this.sim.roadRoute(v.ent.id); this.yard.callTruck(v.ent.x + Math.floor(v.ent.w / 2) + 0.5, v.ent.y + v.ent.h, r); }
        if (v && v.model.group.visible) this.fx.money(v.center.clone().setY(v.height + 1.2), ev.value || 0);
      } else if ((ev.t === 'sell' || ev.t === 'flight') && ev.id) {
        this.moneyAcc.set(ev.id, (this.moneyAcc.get(ev.id) || 0) + (ev.value || 0));
        this.itemAcc.set(ev.id, (this.itemAcc.get(ev.id) || 0) + (ev.n || 1));
        if (ev.t === 'flight') {
          const v = this.views.get(ev.id);
          if (v) {
            const top = v.center.clone().setY(v.height + 2.2);
            if ((ev.bonus || 0) > 0.5) this.fx.text(top, L('✈ Bonus +', '✈ Bonus +') + formatMoney(ev.bonus || 0), 'bonus');
            this.fx.pulse(v.center.clone().setY(0.2), '#ffd21f', Math.max(v.ent.w, v.ent.h) * 0.8);
            this.popBuilding(ev.id);
          }
        }
      } else if (ev.t === 'contract') {
        const b = [...this.views.values()].find((x) => x.ent.type === 'base');
        const at = b ? b.center.clone().setY(b.height + 2.6) : this.player.root.position.clone().setY(3);
        this.fx.text(at, L('★ Auftrag +', '★ Contract +') + formatMoney(ev.value || 0), 'bonus');
        this.fx.pulse(at.clone().setY(0.2), '#ffd21f', 5);
      } else if (ev.t === 'fusionOut' && ev.id) {
        const v = this.views.get(ev.id);
        if (v && this.time - (this.warnAt.get(ev.id) ?? -9) > 5) {
          this.warnAt.set(ev.id, this.time);
          this.fx.text(v.center.clone().setY(v.height + 2.4), L('⚠ Brennstoff fehlt', '⚠ Fuel missing'), 'warn');
          this.fx.pulse(v.center.clone().setY(0.2), '#ff5a4a', Math.max(v.ent.w, v.ent.h) * 0.9);
        }
      }
    }
    this.sim.events.length = 0;
    this.moneyTimer -= dt;
    if (this.moneyTimer <= 0) {
      this.moneyTimer = 1.4;
      for (const [id, val] of this.moneyAcc) {
        const v = this.views.get(id);
        if (v && v.model.group.visible) {
          this.fx.money(v.center.clone().setY(v.height + 0.6), val);
          const n = this.itemAcc.get(id) || 0;
          if (n > 1) this.fx.text(v.center.clone().setY(v.height + 1.3), '×' + n + L(' verarbeitet', ' processed'), 'items');
          this.popBuilding(id, 0.5);
        }
      }
      this.moneyAcc.clear();
      this.itemAcc.clear();
    }
    if (this.heldGroup.visible && this.time > this.heldUntil) this.clearHeldView();
    this.fx.update(dt, this.cam.dist);
    this.updatePreview();
    this.updateSelectionVisuals();
    if (this.postOn) {
      this.ensureComposer();
      this.composer!.render(dt);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  // Mitspieler: als laufende Figur (Laufen-Modus) oder als farbiger Ring (Bau-Ansicht)
  private remote = new Map<string, { g: THREE.Group; ring: THREE.Mesh; ch: Character; label: THREE.Sprite; last: THREE.Vector3; speed: number; lk: string }>();
  // Eine Banane kullert vom Berg herunter (hangabwärts)
  private rollFrom(tile: number) {
    const x = (tile % MAP_W) + 0.5, z = Math.floor(tile / MAP_W) + 0.5;
    let dx = x - PILE_CX, dz = z - PILE_CY;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    const side = (Math.random() - 0.5) * 0.8;
    this.fx.roll(new THREE.Vector3(x, this.groundHeight(x, z) + 0.3, z), new THREE.Vector3(dx - dz * side, 0, dz + dx * side).multiplyScalar(2 + Math.random() * 1.5), (px, pz) => this.groundHeight(px, pz));
  }

  // Gelber Hinweis-Pfeil (Tutorial) über einem Ziel
  private beacon: THREE.Group | null = null;
  private beaconTarget: { x: number; z: number } | null = null;
  setBeacon(t: { x: number; z: number } | null) {
    this.beaconTarget = t;
    if (!t) { if (this.beacon) this.beacon.visible = false; return; }
    if (!this.beacon) {
      const g = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: '#ffd21f', emissive: '#ffb000', emissiveIntensity: 0.9, roughness: 0.4 });
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.75, 24), mat);
      cone.rotation.x = Math.PI;
      cone.position.y = 0.38;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.7, 16), mat);
      shaft.position.y = 1.05;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.06, 10, 48), new THREE.MeshBasicMaterial({ color: '#ffd21f', transparent: true, opacity: 0.85 }));
      ring.rotation.x = Math.PI / 2;
      ring.name = 'ring';
      g.add(cone, shaft, ring);
      g.traverse((o) => { o.castShadow = false; });
      this.beacon = g;
      this.scene.add(g);
    }
    this.beacon.visible = true;
  }
  private updateBeacon() {
    const b = this.beacon, t = this.beaconTarget;
    if (!b || !t || !b.visible) return;
    const h = this.groundHeight(t.x, t.z);
    const bob = Math.abs(Math.sin(this.time * 3)) * 0.5;
    b.position.set(t.x, h + 1.4 + bob, t.z);
    b.rotation.y = this.time * 1.5;
    const ring = b.getObjectByName('ring')!;
    ring.position.y = -1.3 - bob;
    const sc = 1 + (this.time * 0.8 % 1) * 0.6;
    ring.scale.setScalar(sc);
    ((ring as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - (this.time * 0.8 % 1));
  }

  /** Aussehen der eigenen Spielfigur ändern (baut die Figur neu) */
  private lookKey = '';
  setLook(look: CharacterLook) {
    const key = JSON.stringify(look);
    if (key === this.lookKey) return;
    this.lookKey = key;
    const old = this.player;
    const ch = new Character(look);
    ch.root.position.copy(old.root.position); ch.root.rotation.copy(old.root.rotation); ch.root.visible = old.root.visible;
    this.scene.remove(old.root); this.scene.add(ch.root);
    this.player = ch;
  }

  setCursors(list: Map<string, { name: string; x: number; z: number; y?: number; yaw?: number; walk?: boolean; hold?: boolean; look?: CharacterLook }>) {
    for (const [id, r] of this.remote) {
      if (!list.has(id)) { this.scene.remove(r.g); this.remote.delete(id); this.cursorViews.delete(id); }
    }
    for (const [id, c] of list) {
      let r = this.remote.get(id);
      if (!r) {
        let h = 0;
        for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
        const color = new THREE.Color().setHSL((h % 360) / 360, 0.85, 0.6);
        const g = new THREE.Group();
        // Kleiner Bodenring unter der Figur (zeigt, wo der Mitspieler gerade baut) – nur dezent, die Figur steht immer sichtbar da
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 8, 32).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 }));
        ring.position.y = 0.06;
        const ch = new Character(c.look ?? { shirt: '#' + color.getHexString(), vest: '#ff8a1f', pants: '#2c3a5c', skin: '#eab894', helmet: '#' + color.getHexString() });
        const label = nameSprite(c.name, '#' + color.getHexString());
        g.add(ring, ch.root, label);
        g.position.set(c.x, 0, c.z);
        this.scene.add(g);
        r = { g, ring, ch, label, last: new THREE.Vector3(c.x, 0, c.z), speed: 0, lk: c.look ? JSON.stringify(c.look) : '' };
        this.remote.set(id, r);
        this.cursorViews.set(id, g);
      }
      // Mitspieler hat sein Aussehen geschickt oder geändert: Figur neu bauen
      if (c.look && JSON.stringify(c.look) !== r.lk) {
        r.lk = JSON.stringify(c.look);
        r.g.remove(r.ch.root);
        r.ch = new Character(c.look);
        r.g.add(r.ch.root);
      }
      const before = r.g.position.clone();
      r.g.position.x += (c.x - r.g.position.x) * 0.2;
      r.g.position.z += (c.z - r.g.position.z) * 0.2;
      r.g.position.y += ((c.walk ? c.y ?? 0 : 0) - r.g.position.y) * 0.2;
      // Mitspieler sind immer als Person zu sehen – im Laufen-Modus laufend, in der Bau-Ansicht stehend an der Stelle, auf die sie zeigen
      r.ring.visible = !c.walk;
      r.ch.root.visible = true;
      r.label.position.y = 1.2;
      r.ring.rotation.y += 0.03;
      r.speed += (before.distanceTo(r.g.position) * 60 - r.speed) * 0.2;
      if (c.walk && c.yaw !== undefined) r.ch.root.rotation.y = c.yaw;
      else if (!c.walk) r.ch.root.rotation.y = Math.atan2(-(PILE_CY - r.g.position.z), PILE_CX - r.g.position.x); // schaut zum Berg
      r.ch.setHolding(!!c.hold && !!c.walk);
      r.ch.update(1 / 60, c.walk ? r.speed : 0, false);
      // Namensschild: bleibt aus jeder Entfernung gut lesbar, aber nie riesig
      const d = this.camera.position.distanceTo(r.g.position);
      const k = Math.max(0.28, Math.min(2.6, d * 0.04));
      r.label.scale.set(1.6 * k, 0.4 * k, 1);
      r.ring.scale.setScalar(Math.max(1, d * 0.03));
      r.label.position.y = 1.15 + 0.25 * k;
    }
  }

  // Spielfigur setzen (Position, Blickrichtung, Animation)
  // ---------------------------------------------------------------- Banane in der Hand (Ich-Perspektive)
  private heldGroup = new THREE.Group();
  private heldRaw!: THREE.Mesh;
  private heldPeel!: THREE.Mesh;
  private heldUntil = 0;
  private heldY = -0.7;
  private initHeldView() {
    const raw = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, depthTest: false });
    const peel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, depthTest: false });
    this.heldRaw = new THREE.Mesh(bananaGeometry({ len: 0.5, radius: 0.075, bend: 0.14, seg: 14 }), raw);
    this.heldPeel = new THREE.Mesh(bananaGeometry({ len: 0.5, radius: 0.065, bend: 0.14, seg: 14, body: '#f6eecb', tip: '#d8cc9a', stem: '#e8dcb0' }), peel);
    for (const m of [this.heldRaw, this.heldPeel]) { m.position.set(0.02, 0.2, 0); m.rotation.set(0, 0.5, 1.25); m.scale.setScalar(1.15); m.renderOrder = 999; m.castShadow = false; this.heldGroup.add(m); }
    // Hand (Handschuh) und Ärmel, die von unten rechts ins Bild kommen
    const glove = new THREE.MeshStandardMaterial({ color: '#4b5563', roughness: 0.85, depthTest: false });
    const sleeve = new THREE.MeshStandardMaterial({ color: '#3a6fd8', roughness: 0.8, depthTest: false });
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), glove); fist.scale.set(1, 0.9, 1.1); fist.position.set(0.04, 0.02, 0.03);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.07, 4, 8), glove); thumb.position.set(-0.03, 0.09, 0.05); thumb.rotation.z = -0.3;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.6, 12), sleeve); arm.position.set(0.14, -0.3, 0.08); arm.rotation.set(0.15, 0, -0.38);
    for (const m of [fist, thumb, arm]) { m.renderOrder = 998; this.heldGroup.add(m); }
    this.heldGroup.scale.setScalar(0.5);
    this.heldGroup.position.set(0.27, -0.27, -0.8);
    this.heldGroup.visible = false;
    this.camera.add(this.heldGroup);
  }
  /** Banane in der Hand zeigen (nur Ich-Perspektive): strips = geschälte Streifen der Banane mit dem meisten Schälfortschritt, move = Lauftempo 0..1 */
  setHeldView(strips: number, move: number, dt: number) {
    this.heldUntil = this.time + 0.25;
    this.heldGroup.visible = true;
    const peeled = strips >= 3;
    this.heldRaw.visible = !peeled; this.heldPeel.visible = peeled;
    // Halb geschält: Schale hängt noch dran – die rohe Banane wird heller
    (this.heldRaw.material as THREE.MeshStandardMaterial).color.setScalar(1).lerp(new THREE.Color('#fff3c0'), strips > 0 ? 0.25 * strips : 0);
    this.heldY += (-0.27 - this.heldY) * Math.min(1, dt * 8); // hebt sich aus dem Bild in die Hand
    const t = this.time, bob = Math.sin(t * 9) * 0.012 * move + Math.sin(t * 1.6) * 0.004;
    this.heldGroup.position.set(0.27 + Math.sin(t * 4.5) * 0.008 * move, this.heldY + bob, -0.8);
    this.heldGroup.rotation.set(Math.sin(t * 1.3) * 0.02, -0.08 + Math.sin(t * 4.5) * 0.015 * move, Math.sin(t * 1.1) * 0.02);
  }
  clearHeldView() { this.heldGroup.visible = false; this.heldY = -0.7; }

  updatePlayer(dt: number, x: number, y: number, z: number, yaw: number, speed: number, air: boolean, holding: boolean, visible: boolean, peeled = false) {
    const p = this.player;
    p.root.visible = visible;
    if (!visible) return;
    p.root.position.set(x, y, z);
    p.root.rotation.y = yaw;
    p.setHolding(holding, peeled);
    p.update(dt, speed, air);
  }

  // Bildschirmposition eines Weltpunkts (für HTML-Overlays)
  toScreen(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: (v.x * 0.5 + 0.5) * rect.width + rect.left, y: (-v.y * 0.5 + 0.5) * rect.height + rect.top, visible: v.z < 1 };
  }

  get drawCalls() { return this.renderer.info.render.calls; }
  get triangles() { return this.renderer.info.render.triangles; }
  pileTopAt(tile: number) { return this.pile.tileTop(tile); }
  tileIndexOf(x: number, y: number) { return tileIndex(x, y); }
}
