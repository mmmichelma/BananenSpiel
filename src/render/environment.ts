/*
 * Umgebung rund um die Fabrik: ferne Hügel und Berge, Einfahrtstor mit Straße,
 * Industrie-Props (Fässer, Paletten, Kisten, Poller, Rohre, Verteilerkästen, Container).
 * Alles deterministisch (fester Seed), instanziert und über VISUAL konfigurierbar.
 * Props am Hallenrand verschwinden automatisch, sobald dort gebaut wird.
 */
import * as THREE from 'three';
import { MAP_W, MAP_H } from '../sim/defs';
import { canvasTexture, rbox } from './assets';
import { t } from '../i18n';
import { VISUAL as V } from './visualConfig';

function rng(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

interface Item { x: number; z: number; m: THREE.Matrix4; c?: THREE.Color }
// Eine Gruppe gleicher Props; einzelne verschwinden, wenn die Felder darunter belegt sind
class PropSet {
  items: Item[] = [];
  constructor(public mesh: THREE.InstancedMesh) { mesh.count = 0; }
  add(x: number, z: number, m: THREE.Matrix4, color?: THREE.Color) {
    if (this.items.length >= this.mesh.instanceMatrix.count) return;
    this.items.push({ x, z, m, c: color?.clone() });
  }
  refresh(occupied: (x: number, z: number) => boolean) {
    let n = 0;
    for (const it of this.items) {
      if (occupied(it.x, it.z)) continue;
      this.mesh.setMatrixAt(n, it.m);
      if (it.c) this.mesh.setColorAt(n, it.c);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

export class Environment {
  group = new THREE.Group();
  private sets: PropSet[] = [];
  private version = -1;

  constructor() {
    const r = rng(2024);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    const compose = (x: number, y: number, z: number, ry: number, sx = 1, sy = 1, sz = 1) => { q.setFromAxisAngle(up, ry); return m4.clone().compose(v.set(x, y, z), q, s.set(sx, sy, sz)); };
    const dens = V.props.density;
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, cast = true) => {
      const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
      mesh.castShadow = cast; mesh.receiveShadow = true; mesh.frustumCulled = false;
      const set = new PropSet(mesh); this.sets.push(set); this.group.add(mesh); return set;
    };
    const std = (c: string, rough = 0.7, metal = 0.1) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal });

    // ---- Fässer (rot, blau, gelb), Paletten mit Holzkisten, Poller, Verteilerkästen, Rohre
    const N = Math.round(60 * dens);
    const barrels = mk(new THREE.CylinderGeometry(0.42, 0.42, 0.95, 14).translate(0, 0.475, 0), std('#ffffff', 0.45, 0.35), N);
    const pallets = mk(new THREE.BoxGeometry(1.3, 0.14, 1.3).translate(0, 0.07, 0), std('#a67c4e', 0.9, 0), Math.round(30 * dens));
    const crates = mk(new THREE.BoxGeometry(1.0, 0.8, 1.0).translate(0, 0.54, 0), std('#c99a5b', 0.85, 0), Math.round(60 * dens));
    const bollards = mk(new THREE.CylinderGeometry(0.13, 0.15, 0.9, 10).translate(0, 0.45, 0), std('#f2c21b', 0.5, 0.1), Math.round(70 * dens));
    const boxes = mk(new THREE.BoxGeometry(0.9, 1.3, 0.5).translate(0, 0.65, 0), std('#7e8791', 0.5, 0.5), Math.round(22 * dens));
    const pipes = mk(new THREE.CylinderGeometry(0.16, 0.16, 6, 10).rotateZ(Math.PI / 2).translate(0, 0.62, 0), std('#9aa3ad', 0.35, 0.7), Math.round(34 * dens));
    const posts = mk(new THREE.BoxGeometry(0.18, 0.62, 0.18).translate(0, 0.31, 0), std('#4a4f57', 0.6, 0.5), Math.round(70 * dens), false);
    const barrelCols = ['#c73b2b', '#2f6fb0', '#e0b020', '#3a8a4a'];
    // Randstreifen: 0,9–1,9 Felder von der Mauer (dort wird fast nie gebaut)
    const edge = (i: number) => 1.0 + (i % 2) * 0.6;
    for (let x = 6; x < MAP_W - 6; x += 5 + r() * 9) {
      for (const south of [false, true]) {
        const z = south ? MAP_H - edge(Math.floor(r() * 3)) : edge(Math.floor(r() * 3));
        if (south && Math.abs(x - MAP_W / 2) < 13) { r(); continue; } // Tordurchfahrt frei
        const kind = r();
        if (kind < 0.35) { for (let k = 0; k < 1 + Math.floor(r() * 3); k++) barrels.add(x + k * 0.9, z, compose(x + k * 0.9, 0, z, 0), col.set(barrelCols[Math.floor(r() * 4)])); }
        else if (kind < 0.65) { pallets.add(x, z, compose(x, 0, z, r() * 0.3)); for (let h = 0; h < 1 + Math.floor(r() * 2); h++) crates.add(x, z, compose(x + (r() - 0.5) * 0.15, h * 0.8, z, r() * 0.4)); }
        else if (kind < 0.8) { boxes.add(x, z, compose(x, 0, z, south ? Math.PI : 0)); }
        else { for (let k = 0; k < 4; k++) bollards.add(x + k * 1.4, z, compose(x + k * 1.4, 0, z, 0)); }
      }
    }
    for (let z = 10; z < MAP_H - 10; z += 6 + r() * 10) {
      for (const east of [false, true]) {
        const x = east ? MAP_W - edge(Math.floor(r() * 3)) : edge(Math.floor(r() * 3));
        const kind = r();
        if (kind < 0.4) { barrels.add(x, z, compose(x, 0, z, 0), col.set(barrelCols[Math.floor(r() * 4)])); barrels.add(x, z + 0.9, compose(x, 0, z + 0.9, 0), col.set(barrelCols[Math.floor(r() * 4)])); }
        else if (kind < 0.7) { pallets.add(x, z, compose(x, 0, z, r() * 0.3)); crates.add(x, z, compose(x, 0.14, z, r() * 0.4)); }
        else { for (let k = 0; k < 3; k++) bollards.add(x, z + k * 1.4, compose(x, 0, z + k * 1.4, 0)); }
      }
    }
    // Kabeltrassen: lange Rohre entlang der Nord- und Südwand auf Stützen
    for (let x = 12; x < MAP_W - 10; x += 6.2) {
      if (r() < 0.55) continue;
      pipes.add(x, 0.55, compose(x, 0, 0.55, 0));
      posts.add(x - 2.4, 0.55, compose(x - 2.4, 0, 0.55, 0)); posts.add(x + 2.4, 0.55, compose(x + 2.4, 0, 0.55, 0));
    }

    // ---- Verladetor mit Schild an der Südwand und Zufahrtsstraße nach draußen
    const gate = new THREE.Group();
    const GX = MAP_W / 2, GZ = MAP_H + 0.4;
    const shadowed = (o: THREE.Mesh) => { o.castShadow = true; o.receiveShadow = true; return o; };
    const put = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0) => { const o = shadowed(new THREE.Mesh(geo, mat)); o.position.set(x, y, z); o.rotation.y = ry; gate.add(o); return o; };
    const stripe = canvasTexture(64, 256, (ctx) => { ctx.fillStyle = '#f2c21b'; ctx.fillRect(0, 0, 64, 256); ctx.fillStyle = '#23262c'; for (let y = 0; y < 256; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(64, y + 24); ctx.lineTo(64, y + 52); ctx.lineTo(0, y + 28); ctx.fill(); } });
    const stripeMat = new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.45, metalness: 0.25 });
    const concrete = std('#b9b4aa', 0.9, 0);
    const steelM = std('#9aa3ad', 0.35, 0.75);
    const darkM = std('#2b2f36', 0.6, 0.4);
    const goldM = std('#e0a91c', 0.35, 0.55);
    const lampM = new THREE.MeshStandardMaterial({ color: '#fff4d6', emissive: '#ffd27a', emissiveIntensity: 1.6, roughness: 0.3 });
    const beaconM = new THREE.MeshStandardMaterial({ color: '#ff8a1f', emissive: '#ff6a00', emissiveIntensity: 1.4, roughness: 0.3 });
    for (const sx of [-9, 9]) {
      const x = GX + sx;
      put(rbox(2.4, 0.9, 2.4, 0.12), concrete, x, 0.45, GZ);                    // Betonfuß
      put(rbox(2.0, 0.25, 2.0, 0.06), darkM, x, 1.0, GZ);                      // Stahlflansch
      put(rbox(1.5, 9.0, 1.5, 0.14), stripeMat, x, 5.6, GZ);                   // Säule mit Schrägstreifen
      put(rbox(1.9, 0.35, 1.9, 0.08), darkM, x, 10.25, GZ);                    // Kopfplatte
      for (const sz of [-1, 1]) { put(rbox(0.5, 0.22, 0.3, 0.05), darkM, x, 9.4, GZ + sz * 0.9); const l = put(new THREE.BoxGeometry(0.42, 0.06, 0.24), lampM, x, 9.28, GZ + sz * 0.9); l.castShadow = false; }
      for (let k = 0; k < 4; k++) put(rbox(0.12, 0.6, 0.12, 0.03), steelM, x + (k < 2 ? -0.65 : 0.65), 1.4, GZ + (k % 2 ? -0.65 : 0.65)); // Ankerbolzen
    }
    // Fachwerk-Krone über dem Schild: zwei Gurte, Pfosten und Diagonalen
    for (const y of [13.75, 15.35]) for (const sz of [-0.35, 0.35]) put(new THREE.CylinderGeometry(0.12, 0.12, 19.6, 12).rotateZ(Math.PI / 2), steelM, GX, y, GZ + sz);
    for (let i = 0; i <= 8; i++) {
      const x = GX - 9.6 + i * 2.4;
      for (const sz of [-0.35, 0.35]) {
        put(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 8), steelM, x, 14.55, GZ + sz);
        if (i < 8) { const d = put(new THREE.CylinderGeometry(0.05, 0.05, Math.hypot(2.4, 1.6), 8), steelM, x + 1.2, 14.55, GZ + sz); d.rotation.z = (i % 2 ? 1 : -1) * Math.atan2(2.4, 1.6); }
      }
    }
    for (const sx of [-9.6, 9.6]) { put(new THREE.CylinderGeometry(0.32, 0.36, 0.22, 20), darkM, GX + sx, 15.55, GZ); const bc = put(new THREE.SphereGeometry(0.28, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), beaconM, GX + sx, 15.65, GZ); bc.castShadow = false; }
    put(rbox(19.6, 3.2, 0.6, 0.14), goldM, GX, 12.0, GZ);                         // Schildwanne
    // Pförtnerhaus mit Fensterband, Vordach und Klimagerät
    const BX = GX + 13, BZ = MAP_H + 4.5;
    put(rbox(3.6, 0.3, 3.0, 0.08), concrete, BX, 0.15, BZ);
    put(rbox(3.2, 2.4, 2.6, 0.1), std('#e9e4da', 0.75, 0.05), BX, 1.5, BZ);
    put(new THREE.BoxGeometry(3.24, 0.8, 2.64), std('#3a5f7d', 0.08, 0.3), BX, 1.9, BZ);   // Fensterband
    put(rbox(4.0, 0.22, 3.4, 0.06), darkM, BX, 2.85, BZ);                       // Dach mit Überstand
    put(rbox(0.9, 0.5, 0.7, 0.05), steelM, BX + 0.8, 3.2, BZ);                  // Klimagerät
    put(rbox(1.0, 2.0, 0.08, 0.03), darkM, BX - 0.9, 1.3, BZ - 1.32);           // Tür
    // Schranken (offen, damit LKW durchfahren) mit Pfosten
    const armTex = canvasTexture(256, 16, (ctx) => { for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? '#ffffff' : '#d8312a'; ctx.fillRect(i * 32, 0, 32, 16); } }, false);
    const armM = new THREE.MeshStandardMaterial({ map: armTex, roughness: 0.5 });
    for (const sx of [-1, 1]) {
      const px = GX + sx * 7.6, pz = MAP_H + 3.2;
      put(rbox(0.6, 1.2, 0.6, 0.06), std('#d8312a', 0.5, 0.2), px, 0.6, pz);
      const A = 1.48; // fast senkrecht = offen
      const arm = put(new THREE.BoxGeometry(6.5, 0.16, 0.16), armM, px - sx * 3.2 * Math.cos(A), 1.2 + 3.2 * Math.sin(A), pz);
      arm.rotation.z = -sx * A;
    }
    // Fahnenmasten mit Bananen-Fahnen
    const flagTex = canvasTexture(128, 80, (ctx) => { ctx.fillStyle = '#ffd21f'; ctx.fillRect(0, 0, 128, 80); ctx.fillStyle = '#1b1f27'; ctx.fillRect(0, 60, 128, 20); ctx.font = '900 44px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🍌', 64, 48); }, false);
    const flagM = new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.8 });
    for (let i = 0; i < 3; i++) {
      const fx = GX - 14 - i * 2.4, fz = MAP_H + 3;
      put(new THREE.CylinderGeometry(0.06, 0.09, 8, 10), steelM, fx, 4, fz);
      put(new THREE.SphereGeometry(0.12, 12, 8), goldM, fx, 8.05, fz);
      const f = put(new THREE.PlaneGeometry(2.0, 1.25, 8, 1), flagM, fx + 1.05, 7.2, fz); f.castShadow = false;
      const pos = f.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k < pos.count; k++) pos.setZ(k, Math.sin((pos.getX(k) + 1) * 2.2 + i) * 0.12 * (pos.getX(k) + 1));
      f.geometry.computeVertexNormals();
    }
    // Pflanzkübel mit Büschen links und rechts der Einfahrt
    const potM = std('#6d717a', 0.8, 0.1), bushM = std('#4f9a3a', 0.9, 0);
    for (const sx of [-1, 1]) for (let k = 0; k < 2; k++) {
      const x = GX + sx * (11 + k * 2.2), z = MAP_H + 1.6;
      put(rbox(1.5, 0.8, 1.5, 0.1), potM, x, 0.4, z);
      put(new THREE.IcosahedronGeometry(0.85, 1), bushM, x, 1.25, z);
    }
    const signTex = canvasTexture(1024, 160, (ctx) => {
      ctx.fillStyle = '#1b1f27'; ctx.fillRect(0, 0, 1024, 160);
      ctx.strokeStyle = '#ffd21f'; ctx.lineWidth = 8; ctx.strokeRect(8, 8, 1008, 144);
      ctx.fillStyle = '#ffd21f'; ctx.font = '900 100px Inter, Arial Black, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(t('BANANA MOUNTAIN'), 512, 88);
    }, false);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.5), new THREE.MeshBasicMaterial({ map: signTex }));
    sign.position.set(MAP_W / 2, 12.0, MAP_H + 0.4 + 0.32); gate.add(sign);
    const signBack = sign.clone(); signBack.rotation.y = Math.PI; signBack.position.z = MAP_H + 0.4 - 0.32; gate.add(signBack);
    // Straße hinaus mit gestrichelter Mittellinie
    const roadTex = canvasTexture(128, 512, (ctx) => {
      ctx.fillStyle = '#4a4d52'; ctx.fillRect(0, 0, 128, 512);
      for (let i = 0; i < 1400; i++) { const c = 70 + Math.random() * 30; ctx.fillStyle = `rgba(${c},${c},${c},0.35)`; ctx.fillRect(Math.random() * 128, Math.random() * 512, 2, 2); }
      ctx.fillStyle = '#f2d54a'; for (let y = 0; y < 512; y += 64) ctx.fillRect(61, y, 6, 32);
      ctx.fillStyle = '#e8e8e2'; ctx.fillRect(4, 0, 4, 512); ctx.fillRect(120, 0, 4, 512);
    });
    roadTex.wrapT = THREE.RepeatWrapping; roadTex.repeat.set(1, 14);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(14, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.8 }));
    road.position.set(MAP_W / 2, -0.02, MAP_H + 100); road.receiveShadow = true; gate.add(road);
    this.group.add(gate);

    // ---- Lagerplatz draußen: Frachtcontainer (gestapelt) neben der Zufahrt
    const contGeo = new THREE.BoxGeometry(6.1, 2.6, 2.4).translate(0, 1.3, 0);
    const conts = mk(contGeo, std('#ffffff', 0.55, 0.3), Math.round(26 * dens));
    const cc = ['#c8472f', '#2f6fb0', '#3a8a4a', '#d9a21b', '#8a8f98', '#e8e2d2'];
    for (let i = 0; i < Math.round(12 * dens); i++) {
      const x = MAP_W / 2 + 14 + (i % 4) * 6.6, z = MAP_H + 8 + Math.floor(i / 4) * 2.8;
      conts.add(x, z, compose(x, 0, z, 0), col.set(cc[Math.floor(r() * cc.length)]));
      if (r() < 0.5) conts.add(x, z, compose(x, 2.6, z, 0), col.set(cc[Math.floor(r() * cc.length)]));
    }

    // ---- Ferne Hügel und Berge: weich im Dunst, geben dem Ort Tiefe
    const hillGeo = new THREE.IcosahedronGeometry(1, 2);
    const hills = new THREE.InstancedMesh(hillGeo, new THREE.MeshStandardMaterial({ roughness: 1 }), Math.max(1, V.props.hills));
    const cx = MAP_W / 2, cz = MAP_H / 2;
    for (let i = 0; i < V.props.hills; i++) {
      const a = (i / V.props.hills) * Math.PI * 2 + r() * 0.2;
      const dist = 190 + r() * 110, h = 14 + r() * 30, w = 40 + r() * 50;
      v.set(cx + Math.cos(a) * dist, -4, cz + Math.sin(a) * dist);
      // Die Zufahrtsstraße (Richtung Süden) bleibt frei: kein Berg auf der Straße
      if (v.z > MAP_H && Math.abs(v.x - MAP_W / 2) < w + 12) v.x += (v.x < MAP_W / 2 ? -1 : 1) * (w + 24);
      q.setFromAxisAngle(up, r() * 6);
      hills.setMatrixAt(i, m4.compose(v, q, s.set(w, h, w * (0.7 + r() * 0.5))));
      hills.setColorAt(i, col.setHSL(0.27 + r() * 0.05, 0.38, 0.2 + r() * 0.1 + (dist - 190) / 900));
    }
    hills.frustumCulled = false;
    if (V.props.hills > 0) this.group.add(hills);
  }

  refresh(version: number, occupied: (x: number, z: number) => boolean) {
    if (version === this.version) return;
    this.version = version;
    for (const s of this.sets) s.refresh(occupied);
  }
}
