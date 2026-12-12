/*
 * Spielfigur: Fabrikarbeiter mit Gelenken (Hüfte, Knie, Schultern, Ellbogen, Kopf)
 * und Animationen für Stehen, Gehen, Rennen, Springen und Greifen.
 * Blickrichtung: +x (wie alle Modelle im Spiel).
 */
import * as THREE from 'three';
import { bananaGeometry, rbox } from './assets';

const std = (color: string, rough = 0.6, metal = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });

// Realistische Proportionen (etwa 7,5 Kopfhöhen), sanft geformte Gliedmaßen
const lathe = (pts: [number, number][], seg = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const G = {
  thigh: new THREE.CylinderGeometry(0.072, 0.088, 0.38, 18).translate(0, -0.19, 0),
  knee: new THREE.SphereGeometry(0.07, 16, 12),
  shin: new THREE.CylinderGeometry(0.058, 0.07, 0.36, 18).translate(0, -0.18, 0),
  boot: rbox(0.27, 0.12, 0.13, 0.045),
  toe: new THREE.SphereGeometry(0.066, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
  shaft: new THREE.CylinderGeometry(0.068, 0.072, 0.13, 16),
  hips: lathe([[0, -0.08], [0.12, -0.07], [0.15, 0.0], [0.145, 0.09], [0, 0.1]]),
  // Oberkörper: Taille schmal, Brust breiter, oben zu den Schultern rund
  torso: lathe([[0, 0], [0.135, 0.0], [0.14, 0.12], [0.165, 0.28], [0.17, 0.38], [0.155, 0.46], [0.1, 0.52], [0.055, 0.55], [0, 0.555]], 32),
  vest: lathe([[0.143, 0.04], [0.148, 0.12], [0.173, 0.28], [0.178, 0.38], [0.163, 0.46], [0.11, 0.515]], 32),
  band: lathe([[0.176, 0], [0.18, 0.035]], 32),
  neck: new THREE.CylinderGeometry(0.048, 0.055, 0.12, 16),
  head: new THREE.SphereGeometry(0.11, 32, 24),
  jaw: new THREE.SphereGeometry(0.085, 24, 16),
  hair: new THREE.SphereGeometry(0.114, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.62),
  helmet: new THREE.SphereGeometry(0.128, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
  ridge: new THREE.CapsuleGeometry(0.018, 0.16, 4, 10),
  brim: new THREE.CylinderGeometry(0.15, 0.155, 0.012, 36),
  peak: new THREE.CylinderGeometry(0.075, 0.075, 0.012, 24, 1, false, -Math.PI / 2, Math.PI),
  shoulder: new THREE.SphereGeometry(0.062, 16, 12),
  upper: new THREE.CylinderGeometry(0.046, 0.058, 0.28, 16).translate(0, -0.14, 0),
  elbow: new THREE.SphereGeometry(0.046, 14, 10),
  fore: new THREE.CylinderGeometry(0.036, 0.046, 0.25, 16).translate(0, -0.125, 0),
  cuff: new THREE.CylinderGeometry(0.044, 0.044, 0.05, 16),
  palm: rbox(0.06, 0.085, 0.085, 0.022),
  fingers: rbox(0.05, 0.07, 0.08, 0.02),
  thumb: new THREE.CapsuleGeometry(0.016, 0.045, 4, 8),
  eye: new THREE.SphereGeometry(0.014, 14, 10),
};

export type HairStyle = 'short' | 'side' | 'long' | 'pony' | 'curly' | 'bald';
export type Beard = 'none' | 'stubble' | 'full';
export type Build = 'slim' | 'normal' | 'strong';
export interface CharacterLook {
  shirt: string; vest: string; pants: string; skin: string; helmet: string;
  hair?: string; hairStyle?: HairStyle; beard?: Beard; build?: Build; eyes?: string;
}
export const DEFAULT_LOOK: Required<CharacterLook> = { shirt: '#3a6fd8', vest: '#ff8a1f', pants: '#2c3a5c', skin: '#e9b48f', helmet: '#ffd21f', hair: '#4a2e1c', hairStyle: 'short', beard: 'none', build: 'normal', eyes: '#4a6b8a' };
/** Auswahl für den Figuren-Editor */
export const LOOK_OPTIONS = {
  skin: ['#f6d2b8', '#eab894', '#d9a07a', '#c07f57', '#9a603c', '#6e4128', '#4a2c1c'],
  hair: ['#1b1410', '#3b2618', '#6b4226', '#a8692f', '#d9b36a', '#e8d9b0', '#9c2f1e', '#8a8a8a'],
  eyes: ['#4a6b8a', '#3d7a4a', '#5a3a22', '#2a1a10', '#6a7a88'],
  shirt: ['#3a6fd8', '#2f9e5a', '#c0392b', '#8e44ad', '#e8e8e8', '#2b2f36', '#f39c12', '#16a3b8'],
  vest: ['#ff8a1f', '#c8f23a', '#ffd21f', '#ff4f7a', '#3ae0ff'],
  pants: ['#2c3a5c', '#3b3b3b', '#5a4632', '#6b7a3a', '#1f4f7a', '#8a8f96'],
  helmet: ['#ffd21f', '#ffffff', '#ff7a1a', '#2f7de1', '#e23b3b', '#2fbf5a', '#222428'],
  hairStyle: ['short', 'side', 'long', 'pony', 'curly', 'bald'] as HairStyle[],
  beard: ['none', 'stubble', 'full'] as Beard[],
  build: ['slim', 'normal', 'strong'] as Build[],
};

function m(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, mat);
  o.position.set(x, y, z);
  o.castShadow = true;
  parent.add(o);
  return o;
}
function j(parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

let heldGeo: THREE.BufferGeometry | null = null;

// Maßstab: ein Arbeiter ist etwa ein Feld groß – Maschinen ragen über ihn hinaus
export const CHAR_SCALE = 0.58;
const HIP_Y = 0.92;

export class Character {
  root = new THREE.Group();
  private J: Record<string, THREE.Object3D> = {};
  private phase = 0;
  private t = Math.random() * 10;
  private w = { walk: 0, air: 0, grab: 0 };
  private blink = 3;
  private eyes: THREE.Object3D[] = [];
  private held: THREE.Mesh;
  grabTimer = 0;
  onStep: (() => void) | null = null;
  private helmetMat!: THREE.MeshStandardMaterial;
  /** Easter Egg: goldener Helm */
  setGoldHelmet() { const m = this.helmetMat; m.color.set('#ffc933'); m.metalness = 0.95; m.roughness = 0.18; m.emissive.set('#aa7a10'); m.emissiveIntensity = 0.35; m.needsUpdate = true; }

  constructor(lookIn: CharacterLook = DEFAULT_LOOK) {
    const look: Required<CharacterLook> = { ...DEFAULT_LOOK, ...lookIn };
    const bw = look.build === 'slim' ? 0.9 : look.build === 'strong' ? 1.12 : 1; // Schulterbreite / Statur
    const skin = std(look.skin, 0.62), shirt = std(look.shirt, 0.85), vest = std(look.vest, 0.62);
    const pants = std(look.pants, 0.9), boot = std('#4a3322', 0.72), sole = std('#17120e', 0.95), helmet = std(look.helmet, 0.32, 0.05, { clearcoat: 0.6 } as THREE.MeshStandardMaterialParameters);
    this.helmetMat = helmet as THREE.MeshStandardMaterial;
    const refl = std('#dfe3e6', 0.25, 0.7, { emissive: '#666666', emissiveIntensity: 0.35 });
    const glove = std('#6b7280', 0.9), leather = std('#2b1d13', 0.6), steel = std('#c7ccd1', 0.3, 0.85);
    const J = this.J;
    this.root.scale.setScalar(CHAR_SCALE);
    const body = j(this.root);
    J.hips = j(body, 0, HIP_Y, 0);
    const hip = m(J.hips, G.hips, pants);
    hip.scale.set(0.72, 1, 1);
    for (const [n, z] of [['L', -0.085], ['R', 0.085]] as const) {
      const h = j(J.hips, 0, -0.03, z);
      m(h, G.thigh, pants).scale.set(0.95, 1, 1);
      const k = j(h, 0, -0.38, 0);
      m(k, G.knee, pants).scale.set(1, 0.9, 0.95);
      m(k, G.shin, pants);
      // Knieschoner
      m(k, rbox(0.03, 0.1, 0.09, 0.015), std('#2a2d33', 0.7), 0.06, -0.02, 0);
      const a = j(k, 0, -0.36, 0);
      m(a, G.shaft, boot, 0, 0.0, 0);
      m(a, G.boot, boot, 0.045, -0.05, 0);
      m(a, G.toe, std('#3a2818', 0.5), 0.14, -0.1, 0).scale.set(0.9, 0.9, 0.95);
      m(a, rbox(0.29, 0.03, 0.14, 0.012), sole, 0.045, -0.115, 0);
      m(a, rbox(0.06, 0.012, 0.075, 0.004), std('#d6c7a0', 0.8), 0.06, -0.0, 0); // Schnürung
      J['hip' + n] = h; J['knee' + n] = k; J['ankle' + n] = a;
    }
    // Gürtel mit Schnalle und Werkzeugtasche
    const belt = m(J.hips, new THREE.CylinderGeometry(0.152, 0.152, 0.045, 28), leather, 0, 0.06, 0);
    belt.scale.set(0.74, 1, 1);
    m(J.hips, rbox(0.02, 0.045, 0.06, 0.008), steel, 0.115, 0.06, 0);
    m(J.hips, rbox(0.08, 0.1, 0.05, 0.015), std('#5a3c22', 0.8), -0.02, -0.01, 0.16);
    m(J.hips, rbox(0.012, 0.1, 0.012, 0.004), steel, 0.0, 0.0, 0.18).rotation.z = 0.2; // Schraubenzieher
    for (const z of [-0.12, 0.12]) m(J.hips, rbox(0.06, 0.08, 0.02, 0.008), pants, -0.02, -0.12, z); // Beintaschen
    J.spine = j(J.hips, 0, 0.06, 0);
    m(J.spine, G.torso, shirt).scale.set(0.62 * (0.9 + bw * 0.1), 1, bw);
    // Warnweste mit zwei Reflexstreifen, Reißverschluss und Brusttasche mit Ausweis
    m(J.spine, G.vest, vest).scale.set(0.64 * (0.9 + bw * 0.1), 1, bw);
    m(J.spine, G.band, refl, 0, 0.2, 0).scale.set(0.645 * (0.9 + bw * 0.1), 1, bw);
    m(J.spine, G.band, refl, 0, 0.31, 0).scale.set(0.645 * (0.9 + bw * 0.1), 1, bw);
    m(J.spine, rbox(0.006, 0.42, 0.012, 0.002), std('#555', 0.5, 0.6), 0.112, 0.27, 0);
    m(J.spine, rbox(0.01, 0.07, 0.05, 0.006), std('#ffffff', 0.4), 0.113, 0.4, 0.055);
    m(J.spine, rbox(0.006, 0.03, 0.035, 0.004), std('#2f6fd8', 0.4), 0.118, 0.405, 0.055);
    m(J.spine, rbox(0.06, 0.14, 0.2, 0.03), std('#2b2f36', 0.85), -0.12, 0.3, 0).scale.set(1, 1, 1); // flacher Rucksack
    J.neck = j(J.spine, 0, 0.52, 0);
    m(J.neck, G.neck, skin, 0, 0.05, 0);
    m(J.neck, new THREE.TorusGeometry(0.06, 0.018, 8, 24), shirt, 0, 0.0, 0).rotation.x = Math.PI / 2; // Kragen
    J.head = j(J.neck, 0, 0.19, 0);
    const head = m(J.head, G.head, skin); head.scale.set(0.98, 1.12, 0.88);
    const jaw = m(J.head, G.jaw, skin, 0.018, -0.055, 0); jaw.scale.set(0.98, 0.85, 0.95);
    const hairM = std(look.hair, 0.9);
    this.addHair(J.head, look, hairM, skin);
    // Schutzhelm mit Mittelgrat und vorderem Schirm (sitzt oben auf, Augen bleiben frei)
    const hel = j(J.head, 0, 0.068, 0);
    m(hel, G.helmet, helmet).scale.set(1.04, 0.9, 0.95);
    m(hel, G.brim, helmet, 0, 0.003, 0).scale.set(0.97, 1, 0.9);
    m(hel, G.peak, helmet, 0.1, 0.003, 0).scale.set(0.9, 1, 1.25);
    const ridge = m(hel, G.ridge, helmet, -0.01, 0.1, 0); ridge.rotation.z = Math.PI / 2; ridge.scale.set(0.7, 0.85, 0.7);
    // Gesicht (blickt nach +x)
    const dark = std('#140d08', 0.2), white = std('#f8f5f0', 0.3), iris = std(look.eyes, 0.3);
    for (const z of [-0.037, 0.037]) {
      const eye = new THREE.Group();
      eye.position.set(0.092, 0.012, z);
      J.head.add(eye);
      const w = m(eye, G.eye, white); w.scale.set(0.55, 0.75, 1.2); w.castShadow = false;
      const ir = m(eye, G.eye, iris, 0.006, 0, 0); ir.scale.set(0.35, 0.62, 0.62); ir.castShadow = false;
      const pu = m(eye, G.eye, dark, 0.009, 0, 0); pu.scale.set(0.2, 0.3, 0.3); pu.castShadow = false;
      const lid = m(eye, G.eye, skin, -0.002, 0.008, 0); lid.scale.set(0.62, 0.35, 1.25); lid.castShadow = false; // Oberlid
      this.eyes.push(eye);
      const b2 = m(J.head, new THREE.CapsuleGeometry(0.0055, 0.028, 4, 8), hairM, 0.097, 0.036, z * 1.05);
      b2.rotation.x = Math.PI / 2; b2.rotation.y = z > 0 ? 0.18 : -0.18; b2.castShadow = false;
      const ear = m(J.head, new THREE.SphereGeometry(0.026, 14, 10), skin, -0.005, 0.0, z * 2.6);
      ear.scale.set(0.75, 1.15, 0.4);
    }
    const nose = m(J.head, new THREE.ConeGeometry(0.016, 0.042, 12), skin, 0.106, -0.012, 0);
    nose.rotation.z = -Math.PI / 2 + 0.4;
    m(J.head, new THREE.SphereGeometry(0.012, 10, 8), skin, 0.112, -0.03, 0).scale.set(0.9, 0.7, 1.4); // Nasenspitze
    const lips = std('#b3615a', 0.55);
    const ul = m(J.head, new THREE.CapsuleGeometry(0.006, 0.026, 4, 8), lips, 0.098, -0.055, 0); ul.rotation.x = Math.PI / 2; ul.castShadow = false;
    const ll = m(J.head, new THREE.CapsuleGeometry(0.0065, 0.022, 4, 8), lips, 0.096, -0.063, 0); ll.rotation.x = Math.PI / 2; ll.castShadow = false;
    if (look.beard !== 'none') {
      const bm = look.beard === 'full' ? hairM : std(look.hair, 1, 0, { transparent: true, opacity: 0.35 });
      const beard = m(J.head, new THREE.SphereGeometry(0.09, 24, 14, Math.PI * 0.42, Math.PI * 1.16, Math.PI * 0.5, Math.PI * 0.4), bm, 0.012, -0.03, 0);
      beard.scale.set(1.0, look.beard === 'full' ? 1.05 : 0.9, 0.96); beard.castShadow = false;
      if (look.beard === 'full') { const mu = m(J.head, new THREE.CapsuleGeometry(0.009, 0.04, 4, 8), hairM, 0.1, -0.045, 0); mu.rotation.x = Math.PI / 2; }
    }
    for (const [n, z] of [['L', -0.178 * bw], ['R', 0.178 * bw]] as const) {
      const sh = j(J.spine, 0, 0.45, z);
      m(sh, G.shoulder, shirt, 0, -0.02, 0).scale.set(0.85, 0.7, 0.8);
      m(sh, G.upper, shirt);
      const el = j(sh, 0, -0.28, 0);
      m(el, G.elbow, shirt);
      m(el, G.fore, skin);
      m(el, G.cuff, shirt, 0, -0.01, 0);
      const wr = j(el, 0, -0.25, 0);
      m(wr, G.cuff, glove, 0, -0.005, 0).scale.set(1.05, 0.8, 1.05);
      m(wr, G.palm, glove, 0, -0.05, 0);
      m(wr, G.fingers, glove, 0.008, -0.115, 0).rotation.z = -0.15;
      const th = m(wr, G.thumb, glove, 0.035, -0.06, z > 0 ? -0.035 : 0.035); th.rotation.set(z > 0 ? 0.5 : -0.5, 0, -0.5);
      J['sh' + n] = sh; J['el' + n] = el; J['wr' + n] = wr;
    }
    if (!heldGeo) heldGeo = bananaGeometry({ len: 0.5, radius: 0.07, bend: 0.12, seg: 12 });
    this.held = new THREE.Mesh(heldGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
    this.held.position.set(0.1, -0.1, 0);
    this.held.rotation.set(0, 0, -0.7);
    this.held.castShadow = true;
    J.wrR.add(this.held);
    this.held.visible = false;
  }

  /** Frisur unter dem Helm */
  private addHair(head: THREE.Object3D, look: Required<CharacterLook>, hm: THREE.Material, skin: THREE.Material) {
    void skin;
    if (look.hairStyle === 'bald') return;
    // Grundschicht: Haare an Hinterkopf und Seiten (Gesicht bleibt frei)
    const cap = m(head, new THREE.SphereGeometry(0.116, 28, 18, Math.PI * 1.36, Math.PI * 1.28, 0, Math.PI * 0.62), hm, -0.006, 0.004, 0);
    cap.scale.set(1, 1.1, 0.93);
    // Koteletten
    for (const z of [-0.096, 0.096]) m(head, rbox(0.022, 0.05, 0.012, 0.005), hm, 0.035, -0.012, z);
    if (look.hairStyle === 'side') {
      const f = m(head, new THREE.SphereGeometry(0.06, 16, 10), hm, 0.075, 0.06, -0.04); f.scale.set(0.5, 0.45, 1.2); // Seitenscheitel-Strähne
    } else if (look.hairStyle === 'long') {
      const back = m(head, new THREE.CylinderGeometry(0.1, 0.085, 0.2, 20, 1, true, Math.PI * 0.75, Math.PI * 1.5), hm, -0.02, -0.08, 0);
      back.scale.set(0.95, 1, 1.05);
      (back.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      const fringe = m(head, new THREE.SphereGeometry(0.06, 16, 10), hm, 0.08, 0.055, 0); fringe.scale.set(0.45, 0.4, 1.5);
    } else if (look.hairStyle === 'pony') {
      const tie = m(head, new THREE.SphereGeometry(0.02, 10, 8), std('#c0392b', 0.5), -0.11, 0.0, 0);
      void tie;
      const tail = m(head, new THREE.CapsuleGeometry(0.03, 0.13, 6, 12), hm, -0.13, -0.08, 0); tail.rotation.z = -0.3;
    } else if (look.hairStyle === 'curly') {
      for (let k = 0; k < 18; k++) {
        const a = Math.PI * 0.42 + (k / 17) * Math.PI * 1.16, h = (k % 3) * 0.03 - 0.03;
        m(head, new THREE.SphereGeometry(0.032, 10, 8), hm, Math.cos(a) * 0.1, h, Math.sin(a) * 0.1);
      }
    }
  }

  private heldPeeled = false;
  private heldPeeledMesh: THREE.Mesh | null = null;
  /** Banane in der Hand; peeled = ganz geschält (hell, ohne Schale) */
  setHolding(v: boolean, peeled = false) {
    this.held.visible = v && !peeled;
    if (!this.heldPeeledMesh) {
      const g = bananaGeometry({ len: 0.5, radius: 0.06, bend: 0.12, seg: 12, body: '#f6eecb', tip: '#d8cc9a', stem: '#e8dcb0' });
      this.heldPeeledMesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
      this.heldPeeledMesh.position.copy(this.held.position); this.heldPeeledMesh.rotation.copy(this.held.rotation);
      this.heldPeeledMesh.castShadow = true;
      this.J.wrR.add(this.heldPeeledMesh);
    }
    this.heldPeeledMesh.visible = v && peeled;
    this.heldPeeled = peeled;
  }
  grab() { this.grabTimer = 0.45; }

  update(dt: number, speedWorld: number, air: boolean) {
    const speed = speedWorld / CHAR_SCALE; // Animation in Körpergröße rechnen (keine rutschenden Füße)
    this.t += dt;
    this.grabTimer = Math.max(0, this.grabTimer - dt);
    const J = this.J, w = this.w;
    w.walk = damp(w.walk, air ? 0 : Math.min(1, speed / 2), 10, dt);
    w.air = damp(w.air, air ? 1 : 0, 10, dt);
    w.grab = damp(w.grab, this.grabTimer > 0 ? 1 : 0, 16, dt);
    const run = Math.min(1, Math.max(0, (speed - 4) / 4));
    const prev = this.phase;
    this.phase += dt * (speed * 2.2 + 0.001);
    if (this.onStep && w.walk > 0.5 && Math.floor(prev / Math.PI) !== Math.floor(this.phase / Math.PI)) this.onStep();
    const s = Math.sin(this.phase), ww = w.walk, amp = 0.6 + run * 0.35;
    const breathe = Math.sin(this.t * 2.1);
    const T: Record<string, number> = {
      hipL: -s * amp * ww + 0.7 * w.air, hipR: s * amp * ww - 0.15 * w.air,
      kneeL: ww * (0.1 + 0.9 * Math.max(0, Math.sin(this.phase - 1.3))) + 1.0 * w.air,
      kneeR: ww * (0.1 + 0.9 * Math.max(0, Math.sin(this.phase + Math.PI - 1.3))) + 0.4 * w.air,
      shL: s * (0.55 + run * 0.4) * ww + 0.3 * w.air, shR: -s * (0.55 + run * 0.4) * ww - 0.2 * w.air,
      elL: -0.15 - ww * (0.3 + run * 0.9), elR: -0.15 - ww * (0.3 + run * 0.9),
      spine: ww * (0.04 + run * 0.15), lift: ww * (Math.abs(Math.cos(this.phase)) * 0.04 - 0.015),
    };
    // Greifen: rechter Arm nach vorne
    T.shR = T.shR * (1 - w.grab) + 1.4 * w.grab;
    T.elR = T.elR * (1 - w.grab) - 0.2 * w.grab;
    if (this.held.visible || this.heldPeeled && this.heldPeeledMesh?.visible) { T.shR = Math.max(T.shR, 0.5); T.elR = -1.1; }
    const k = 16;
    // Drehung um z: positiv = Bein/Arm schwingt nach vorne (+x)
    const rz = (o: THREE.Object3D, v: number) => { o.rotation.z = damp(o.rotation.z, v, k, dt); };
    rz(J.hipL, T.hipL); rz(J.hipR, T.hipR);
    rz(J.kneeL, -T.kneeL); rz(J.kneeR, -T.kneeR);
    rz(J.shL, T.shL); rz(J.shR, T.shR);
    rz(J.elL, -T.elL); rz(J.elR, -T.elR);
    J.spine.rotation.z = damp(J.spine.rotation.z, -T.spine, k, dt);
    J.shL.rotation.x = damp(J.shL.rotation.x, -0.08 - 0.7 * w.air, k, dt);
    J.shR.rotation.x = damp(J.shR.rotation.x, 0.08 + 0.7 * w.air, k, dt);
    J.hips.position.y = damp(J.hips.position.y, HIP_Y + T.lift, k, dt);
    J.neck.rotation.y = Math.sin(this.t * 0.7) * 0.15 * (1 - ww);
    J.spine.scale.y = 1 + breathe * 0.01;
    this.blink -= dt;
    let e = 1;
    if (this.blink < 0) { e = 0.15; if (this.blink < -0.12) this.blink = 2 + Math.random() * 4; }
    for (const eye of this.eyes) eye.scale.y = e;
  }
}

// Namensschild über Mitspielern
export function nameSprite(name: string, color: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(15,18,24,0.85)';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 10, 64);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px Inter, Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 22, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(1.6, 0.4, 1);
  sp.renderOrder = 16;
  return sp;
}
