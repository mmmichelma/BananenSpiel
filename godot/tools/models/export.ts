/*
 * Läuft im Browser (über vite): baut jedes Gebäudemodell wie im Spiel und beschreibt es als JSON:
 * Knotenbaum (Lage, Sichtbarkeit, Schatten), Materialien, Texturen (PNG) und Geometrien.
 * Standard-Formen (abgerundeter Kasten, Zylinder, Kugel, Ring …) werden nur mit ihren Maßen
 * gespeichert und in Godot genauso erzeugt; alles andere als Rohdaten.
 * Bewegliche Teile (per Probelauf von update() ermittelt) sind markiert – den Rest verschmilzt Godot.
 */
import * as THREE from 'three';
(globalThis as unknown as { __NOFLAT: boolean }).__NOFLAT = true;
import { LAMP_MATS, __mats, __builders, __raw, __probes } from './models.named';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

type J = Record<string, unknown>;
declare global { interface Window { exportModel: (type: string) => J; exportShared: () => J; modelTypes: string[]; ready: boolean } }

const mats = __mats();
for (const [k, m] of Object.entries(mats)) m.name = k;
for (const [k, m] of Object.entries(LAMP_MATS)) m.name = 'lamp_' + k;
window.modelTypes = Object.keys(__builders);

function b64(arr: ArrayBufferView) {
  const u = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

// ---------------------------------------------------------------- Texturen (gemeinsam über alle Modelle)
const texIds = new Map<THREE.Texture, string>();
const textures: Record<string, J> = {};
const imgIds = new Map<unknown, string>();
function texRef(t: THREE.Texture | null): J | null {
  if (!t) return null;
  let id = texIds.get(t);
  if (!id) {
    // gleiche Bilddaten nur einmal
    let img = imgIds.get(t.image);
    if (!img) {
      const c = t.image as HTMLCanvasElement;
      img = 'img' + imgIds.size;
      imgIds.set(t.image, img);
      textures[img] = { png: c.toDataURL('image/png').split(',')[1], w: c.width, h: c.height };
    }
    id = img;
    texIds.set(t, id);
  }
  return { img: id, rep: [t.repeat.x, t.repeat.y], off: [t.offset.x, t.offset.y], wrap: t.wrapS === THREE.RepeatWrapping, srgb: t.colorSpace === THREE.SRGBColorSpace };
}

// ---------------------------------------------------------------- Materialien
const matIds = new Map<THREE.Material, number>();
const materials: J[] = [];
function matRef(m: THREE.Material): number {
  let id = matIds.get(m);
  if (id !== undefined) return id;
  const s = m as THREE.MeshStandardMaterial & THREE.MeshPhysicalMaterial;
  const j: J = {
    name: m.name, type: m.type, color: s.color ? s.color.getHexString() : 'ffffff', rough: s.roughness ?? 1, metal: s.metalness ?? 0,
    emissive: s.emissive ? s.emissive.getHexString() : '000000', ei: s.emissiveIntensity ?? 1, transparent: m.transparent, opacity: m.opacity,
    side: m.side, vc: !!m.vertexColors, dw: m.depthWrite, wire: !!(m as unknown as { wireframe?: boolean }).wireframe, flat: !!(s as unknown as { flatShading?: boolean }).flatShading,
  };
  for (const k of ['map', 'roughnessMap', 'metalnessMap', 'normalMap', 'bumpMap', 'emissiveMap', 'alphaMap'] as const) {
    const t = (s as unknown as Record<string, THREE.Texture | null>)[k];
    if (t) j[k] = texRef(t);
  }
  if (s.bumpScale !== undefined && s.bumpMap) j.bumpScale = s.bumpScale;
  if (s.type === 'MeshPhysicalMaterial') { j.transmission = s.transmission; j.clearcoat = s.clearcoat; j.ior = s.ior; j.thickness = s.thickness; }
  id = materials.length;
  materials.push(j);
  matIds.set(m, id);
  return id;
}

// ---------------------------------------------------------------- Geometrien
const geoIds = new Map<THREE.BufferGeometry, number>();
let geometries: J[] = [];
const PARAM_TYPES: Record<string, (p: number[]) => THREE.BufferGeometry> = {
  BoxGeometry: (p) => new THREE.BoxGeometry(...p),
  CylinderGeometry: (p) => new THREE.CylinderGeometry(...(p as [number])),
  ConeGeometry: (p) => new THREE.ConeGeometry(...(p as [number])),
  SphereGeometry: (p) => new THREE.SphereGeometry(...p),
  TorusGeometry: (p) => new THREE.TorusGeometry(...p),
  PlaneGeometry: (p) => new THREE.PlaneGeometry(...p),
  RingGeometry: (p) => new THREE.RingGeometry(...p),
  CircleGeometry: (p) => new THREE.CircleGeometry(...p),
};
function sameArr(a?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null, b?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null) {
  if (!a || !b) return !a && !b;
  if (a.count !== b.count || a.itemSize !== b.itemSize) return false;
  const x = a.array, y = b.array;
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i] - y[i]) > 1e-5) return false;
  return true;
}
function sameGeo(a: THREE.BufferGeometry, b: THREE.BufferGeometry) {
  return sameArr(a.index, b.index) && sameArr(a.attributes.position, b.attributes.position) && sameArr(a.attributes.normal, b.attributes.normal)
    && sameArr(a.attributes.uv, b.attributes.uv) && !a.attributes.color && !b.attributes.color;
}
let stats = { param: 0, raw: 0, rawBytes: 0 };
function geoRef(g: THREE.BufferGeometry): number {
  let id = geoIds.get(g);
  if (id !== undefined) return id;
  let j: J | null = null;
  const p = (g as unknown as { parameters?: Record<string, unknown> }).parameters;
  const lathe = g.type === 'LatheGeometry' && p ? p : null;
  if (g.userData.rbox) {
    const t = new RoundedBoxGeometry(...(g.userData.rbox as [number]));
    if (sameGeo(g, t)) j = { t: 'rbox', a: g.userData.rbox };
  } else if (lathe) {
    const pts = (lathe.points as THREE.Vector2[]).map((v) => [v.x, v.y]);
    const t = new THREE.LatheGeometry(lathe.points as THREE.Vector2[], lathe.segments as number, lathe.phiStart as number, lathe.phiLength as number);
    if (sameGeo(g, t)) j = { t: 'lathe', pts, a: [lathe.segments, lathe.phiStart, lathe.phiLength] };
  } else if (p && PARAM_TYPES[g.type]) {
    const a = Object.values(p) as number[];
    const t = PARAM_TYPES[g.type](a);
    if (sameGeo(g, t)) j = { t: g.type, a };
  }
  if (j) stats.param++;
  else {
    // Rohdaten
    const a = g.attributes;
    j = { t: 'raw', pos: b64(a.position.array as Float32Array) };
    if (a.normal) j.nor = b64(a.normal.array as Float32Array);
    if (a.uv) j.uv = b64(a.uv.array as Float32Array);
    if (a.color) { j.col = b64(new Float32Array(a.color.array as ArrayLike<number>)); j.colSize = a.color.itemSize; }
    if (g.index) j.idx = b64(new Uint32Array(g.index.array as ArrayLike<number>));
    if (g.groups.length > 1) j.groups = g.groups;
    stats.raw++;
    stats.rawBytes += (a.position.array as Float32Array).byteLength * 2.7;
  }
  id = geometries.length;
  geometries.push(j);
  geoIds.set(g, id);
  return id;
}

// ---------------------------------------------------------------- Knoten
const EMIT = new Map<THREE.Object3D, number>();
function node(o: THREE.Object3D, moving: Set<THREE.Object3D>): J {
  const j: J = { n: o.name };
  if (o.position.lengthSq()) j.p = o.position.toArray();
  if (o.quaternion.w !== 1) j.q = o.quaternion.toArray();
  if (o.scale.x !== 1 || o.scale.y !== 1 || o.scale.z !== 1) j.s = o.scale.toArray();
  if (!o.visible) j.v = 0;
  if (moving.has(o)) j.mv = 1;
  if (EMIT.has(o)) j.em = EMIT.get(o);
  const mesh = o as THREE.Mesh;
  if (mesh.isMesh) {
    if ((o as THREE.InstancedMesh).isInstancedMesh) j.inst = 1;
    j.g = geoRef(mesh.geometry);
    j.m = Array.isArray(mesh.material) ? mesh.material.map(matRef) : matRef(mesh.material);
    if (mesh.castShadow) j.c = 1;
    if (mesh.receiveShadow) j.r = 1;
  } else if ((o as THREE.Light).isLight) {
    const l = o as THREE.PointLight;
    j.light = { type: l.type, color: l.color.getHexString(), intensity: l.intensity, distance: l.distance ?? 0, decay: l.decay ?? 2 };
  } else if ((o as THREE.Sprite).isSprite) j.sprite = matRef((o as THREE.Sprite).material);
  if (o.children.length) j.ch = o.children.map((c) => node(c, moving));
  return j;
}

// Welche Teile bewegen sich, werden ein-/ausgeblendet oder wechseln das Material? (wie autoFlattenFull)
function movingParts(m: ReturnType<typeof __raw>): Set<THREE.Object3D> {
  type Snap = { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3; v: boolean; mat: unknown };
  const snaps: Snap[] = [];
  m.detail.traverse((o) => snaps.push({ o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), v: o.visible, mat: (o as THREE.Mesh).material }));
  const moving = new Set<THREE.Object3D>([m.lamp, ...m.emitters]);
  for (const c of __probes) {
    m.update(c);
    for (const sn of snaps) {
      const o = sn.o;
      if (moving.has(o)) continue;
      if (!o.position.equals(sn.p) || !o.quaternion.equals(sn.q) || !o.scale.equals(sn.s) || o.visible !== sn.v || (o as THREE.Mesh).material !== sn.mat) moving.add(o);
    }
  }
  m.detail.traverse((o) => { if (!snaps.some((sn) => sn.o === o)) moving.add(o); });
  for (const sn of snaps) { sn.o.position.copy(sn.p); sn.o.quaternion.copy(sn.q); sn.o.scale.copy(sn.s); sn.o.visible = sn.v; (sn.o as THREE.Mesh).material = sn.mat as THREE.Material; }
  // Zur Laufzeit erzeugte Teile wieder entfernen
  m.detail.traverse((o) => { if (!snaps.some((sn) => sn.o === o)) o.parent?.remove(o); });
  return moving;
}

window.exportModel = (type: string) => {
  geometries = [];
  geoIds.clear();
  stats = { param: 0, raw: 0, rawBytes: 0 };
  const m = __raw(type);
  m.group.remove(m.lod);
  m.lamp.name = 'lamp';
  m.emitters.forEach((e, i) => { if (!e.name) e.name = 'emitter_' + i; });
  EMIT.clear(); m.emitters.forEach((e, i) => EMIT.set(e, i));
  const moving = movingParts(m);
  m.group.name = type;
  const root = node(m.group, moving);
  return { root, geometries, height: m.height, lamp: 'lamp', emitters: m.emitters.map((e) => e.name), stats };
};
window.exportShared = () => ({ materials, textures });
declare global { interface Window { geoTests: () => J[] } }
window.geoTests = () => {
  const raw = (g: THREE.BufferGeometry) => {
    const a = g.attributes;
    const j: J = { t: 'raw', pos: b64(a.position.array as Float32Array) };
    if (a.normal) j.nor = b64(a.normal.array as Float32Array);
    if (a.uv) j.uv = b64(a.uv.array as Float32Array);
    if (g.index) j.idx = b64(new Uint32Array(g.index.array as ArrayLike<number>));
    return j;
  };
  const out: J[] = [];
  const add = (spec: J, g: THREE.BufferGeometry) => out.push({ spec, raw: raw(g) });
  for (const a of [[1.2, 0.4, 0.7, 2, 0.06], [0.1, 0.9, 0.3, 2, 0.022], [2, 2, 2, 2, 0.001]]) add({ t: 'rbox', a }, new RoundedBoxGeometry(...(a as [number])));
  for (const a of [[1, 2, 3, 2, 3, 1], [0.5, 0.2, 0.1, 1, 1, 1]]) add({ t: 'BoxGeometry', a }, new THREE.BoxGeometry(...a));
  for (const a of [[0.3, 0.4, 1.2, 16, 1, false, 0, Math.PI * 2], [0.2, 0.2, 0.5, 8, 2, true, 0.3, 2]] as const) add({ t: 'CylinderGeometry', a }, new THREE.CylinderGeometry(...a));
  add({ t: 'ConeGeometry', a: [0.36, 1.4, 16, 1, false, 0, Math.PI * 2] }, new THREE.ConeGeometry(0.36, 1.4, 16));
  for (const a of [[0.42, 20, 12, 0, Math.PI * 2, 0, Math.PI], [0.55, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2], [0.22, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3]]) add({ t: 'SphereGeometry', a }, new THREE.SphereGeometry(...a));
  add({ t: 'TorusGeometry', a: [0.24, 0.025, 6, 20, Math.PI * 2] }, new THREE.TorusGeometry(0.24, 0.025, 6, 20));
  add({ t: 'PlaneGeometry', a: [1.05, 0.22, 2, 3] }, new THREE.PlaneGeometry(1.05, 0.22, 2, 3));
  add({ t: 'RingGeometry', a: [0.3, 0.5, 24, 2, 0, Math.PI * 2] }, new THREE.RingGeometry(0.3, 0.5, 24, 2));
  add({ t: 'CircleGeometry', a: [0.4, 20, 0, Math.PI * 2] }, new THREE.CircleGeometry(0.4, 20));
  const pts = [new THREE.Vector2(0, -0.5), new THREE.Vector2(0.3, -0.45), new THREE.Vector2(0.32, 0.4), new THREE.Vector2(0, 0.5)];
  add({ t: 'lathe', pts: pts.map((v) => [v.x, v.y]), a: [24, 0, Math.PI * 2] }, new THREE.LatheGeometry(pts, 24));
  return out;
};
window.ready = true;
