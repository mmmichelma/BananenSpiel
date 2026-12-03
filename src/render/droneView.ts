/*
 * Helfer-Drohnen in 3D: schwebender Roboter mit vier Rotoren, leuchtendem Visier
 * und einem Greifkorb, in dem die Bananen hängen.
 */
import * as THREE from 'three';
import type { Sim } from '../sim/sim';
import { rbox, bananaGeometry } from './assets';

interface DroneMesh { g: THREE.Group; body: THREE.Group; rotors: THREE.Object3D[]; load: THREE.Group; bananas: THREE.Mesh[]; yaw: number; y: number; light: THREE.Mesh }

export class DroneView {
  group = new THREE.Group();
  private list: DroneMesh[] = [];
  private mats = {
    shell: new THREE.MeshStandardMaterial({ color: '#f2f4f7', roughness: 0.35, metalness: 0.2 }),
    accent: new THREE.MeshStandardMaterial({ color: '#ffc21a', roughness: 0.4, metalness: 0.2 }),
    dark: new THREE.MeshStandardMaterial({ color: '#2a2f37', roughness: 0.5, metalness: 0.6 }),
    visor: new THREE.MeshStandardMaterial({ color: '#0d1b2a', roughness: 0.1, metalness: 0.3, emissive: '#1fd1ff', emissiveIntensity: 0.9 }),
    blade: new THREE.MeshStandardMaterial({ color: '#222', roughness: 0.6, transparent: true, opacity: 0.55 }),
    lamp: new THREE.MeshStandardMaterial({ color: '#3dff6a', emissive: '#22ff55', emissiveIntensity: 1.6 }),
    banana: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }),
  };
  private bananaGeo = bananaGeometry({ len: 0.36, radius: 0.048, bend: 0.1, seg: 8, radial: 6 });

  private make(): DroneMesh {
    const M = this.mats;
    const g = new THREE.Group();
    const body = new THREE.Group();
    g.add(body);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, p: THREE.Object3D = body) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; p.add(m); return m;
    };
    add(rbox(0.62, 0.26, 0.5, 0.11), M.shell, 0, 0, 0);
    add(rbox(0.64, 0.06, 0.52, 0.03), M.accent, 0, -0.08, 0);
    add(rbox(0.06, 0.13, 0.36, 0.04), M.visor, 0.31, 0.03, 0);       // Visier vorne
    add(new THREE.SphereGeometry(0.035, 10, 8), M.visor, 0.335, 0.05, 0.08);
    add(new THREE.SphereGeometry(0.035, 10, 8), M.visor, 0.335, 0.05, -0.08);
    const light = add(new THREE.SphereGeometry(0.04, 10, 8), M.lamp, -0.2, 0.15, 0);
    add(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 6), M.dark, -0.2, 0.1, 0);
    const rotors: THREE.Object3D[] = [];
    for (const [x, z] of [[0.34, 0.34], [0.34, -0.34], [-0.34, 0.34], [-0.34, -0.34]]) {
      const arm = add(rbox(0.5, 0.04, 0.06, 0.02), M.dark, x / 2, 0.06, z / 2);
      arm.rotation.y = Math.atan2(-z, x);
      add(new THREE.CylinderGeometry(0.05, 0.06, 0.07, 12), M.accent, x, 0.09, z);
      const rot = new THREE.Group();
      rot.position.set(x, 0.14, z);
      for (let k = 0; k < 2; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.008, 0.05), M.blade); b.rotation.y = k * Math.PI / 2; rot.add(b); }
      body.add(rot);
      rotors.push(rot);
    }
    // Greifkorb unten
    const load = new THREE.Group();
    load.position.y = -0.24;
    body.add(load);
    add(rbox(0.36, 0.05, 0.3, 0.02), M.dark, 0, -0.17, 0);
    for (const s of [-1, 1]) add(rbox(0.03, 0.14, 0.03, 0.01), M.dark, 0.14 * s, -0.24, 0);
    const bananas: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Mesh(this.bananaGeo, M.banana);
      b.position.set(((i % 3) - 1) * 0.09, -Math.floor(i / 3) * 0.06, (i % 2 ? 0.05 : -0.05));
      b.rotation.set(0.2 * (i % 2), i * 0.5, 0.1);
      b.castShadow = true;
      load.add(b);
      bananas.push(b);
    }
    this.group.add(g);
    return { g, body, rotors, load, bananas, yaw: 0, y: 2, light };
  }

  update(sim: Sim, dt: number, time: number, alpha: number, ground: (x: number, z: number) => number) {
    const ds = sim.drones;
    while (this.list.length < ds.length) this.list.push(this.make());
    while (this.list.length > ds.length) { const m = this.list.pop()!; this.group.remove(m.g); }
    ds.forEach((d, i) => {
      const m = this.list[i];
      m.g.visible = !(sim.stats.dronesOff && d.st === 0);
      const x = d.px + (d.x - d.px) * alpha, z = d.pz + (d.z - d.pz) * alpha;
      // Flughöhe: über dem Berg/Boden, beim Greifen tiefer
      const gy = ground(x, z);
      const target = gy + (d.st === 1 ? 0.75 : 2.2) + Math.sin(time * 2.3 + i * 1.7) * 0.08;
      m.y += (target - m.y) * (1 - Math.exp(-4 * dt));
      m.g.position.set(x, m.y, z);
      const vx = d.x - d.px, vz = d.z - d.pz;
      if (vx * vx + vz * vz > 1e-6) {
        const yaw = Math.atan2(-vz, vx);
        let dd = yaw - m.yaw;
        while (dd > Math.PI) dd -= Math.PI * 2;
        while (dd < -Math.PI) dd += Math.PI * 2;
        m.yaw += dd * (1 - Math.exp(-8 * dt));
        m.body.rotation.z = -0.18; // leicht nach vorne geneigt beim Fliegen
      } else m.body.rotation.z *= 0.9;
      m.g.rotation.y = m.yaw;
      for (const r of m.rotors) r.rotation.y += dt * 40;
      const n = Math.min(m.bananas.length, d.load);
      m.bananas.forEach((b, k) => { b.visible = k < n; });
      (m.light.material as THREE.MeshStandardMaterial) = this.mats.lamp;
    });
  }

  dispose() { this.group.clear(); this.list = []; }
}
