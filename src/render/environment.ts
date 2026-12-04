/*
 * Umgebung rund um die Fabrik: ferne Hügel und Berge, Einfahrtstor mit Straße,
 * Industrie-Props (Fässer, Paletten, Kisten, Poller, Rohre, Verteilerkästen, Container).
 * Alles deterministisch (fester Seed), instanziert und über VISUAL konfigurierbar.
 * Props am Hallenrand verschwinden automatisch, sobald dort gebaut wird.
 */
import * as THREE from 'three';
import { MAP_W, MAP_H } from '../sim/defs';
import { canvasTexture } from './assets';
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
    const stripe = canvasTexture(64, 256, (ctx) => { ctx.fillStyle = '#f2c21b'; ctx.fillRect(0, 0, 64, 256); ctx.fillStyle = '#222'; for (let y = 0; y < 256; y += 64) ctx.fillRect(0, y, 64, 32); });
    for (const sx of [-9, 9]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.5, 10, 1.5), new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.5, metalness: 0.2 }));
      p.position.set(MAP_W / 2 + sx, 5, MAP_H + 0.4); p.castShadow = true; gate.add(p);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(21, 1.4, 1.2), new THREE.MeshStandardMaterial({ color: '#d9a21b', roughness: 0.45, metalness: 0.4 }));
    beam.position.set(MAP_W / 2, 10.2, MAP_H + 0.4); beam.castShadow = true; gate.add(beam);
    const signTex = canvasTexture(1024, 160, (ctx) => {
      ctx.fillStyle = '#1b1f27'; ctx.fillRect(0, 0, 1024, 160);
      ctx.strokeStyle = '#ffd21f'; ctx.lineWidth = 8; ctx.strokeRect(8, 8, 1008, 144);
      ctx.fillStyle = '#ffd21f'; ctx.font = '900 100px Inter, Arial Black, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(t('BANANA MOUNTAIN'), 512, 88);
    }, false);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.5), new THREE.MeshBasicMaterial({ map: signTex }));
    sign.position.set(MAP_W / 2, 12.2, MAP_H + 0.4 + 0.65); gate.add(sign);
    const signBack = sign.clone(); signBack.rotation.y = Math.PI; signBack.position.z = MAP_H + 0.4 - 0.65; gate.add(signBack);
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
