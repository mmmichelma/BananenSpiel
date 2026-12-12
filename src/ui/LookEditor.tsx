/*
 * Figuren-Editor: Aussehen der eigenen Spielfigur mit drehender 3D-Vorschau.
 */
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Engine } from '../engine';
import { Character, CharacterLook, DEFAULT_LOOK, LOOK_OPTIONS, CHAR_SCALE } from '../render/character';
import { IconClose } from './Icons';

const NAMES: Record<string, string> = {
  short: 'Kurz', side: 'Seitenscheitel', long: 'Lang', pony: 'Zopf', curly: 'Locken', bald: 'Glatze',
  none: 'Kein Bart', stubble: 'Dreitagebart', full: 'Vollbart', slim: 'Schlank', normal: 'Normal', strong: 'Kräftig',
};

function Preview({ look }: { look: CharacterLook }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const st = useRef<{ r: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera; ch: Character | null; raf: number; yaw: number } | null>(null);
  useEffect(() => {
    const cv = ref.current!;
    let r: THREE.WebGLRenderer;
    try { r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); } catch { return; }
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.setSize(cv.clientWidth, cv.clientHeight, false);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#fff6e8', '#5a5048', 1.6));
    const sun = new THREE.DirectionalLight('#ffffff', 2.2); sun.position.set(3, 4, 2); scene.add(sun);
    const rim = new THREE.DirectionalLight('#9fc8ff', 1.2); rim.position.set(-3, 2, -3); scene.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(0.6, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#3a3f47', roughness: 0.9 }));
    scene.add(floor);
    const cam = new THREE.PerspectiveCamera(30, cv.clientWidth / cv.clientHeight, 0.05, 20);
    const H = 1.72 * CHAR_SCALE;
    cam.position.set(2.1, H * 0.75, 0); cam.lookAt(0, H * 0.55, 0);
    const s = { r, scene, cam, ch: null as Character | null, raf: 0, yaw: -0.5 };
    st.current = s;
    let last = performance.now();
    const loop = () => {
      const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
      s.yaw += dt * 0.6;
      if (s.ch) { s.ch.root.rotation.y = s.yaw; s.ch.update(dt, 0, false); }
      r.render(scene, cam);
      s.raf = requestAnimationFrame(loop);
    };
    loop();
    return () => { cancelAnimationFrame(s.raf); r.dispose(); st.current = null; };
  }, []);
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    if (s.ch) s.scene.remove(s.ch.root);
    s.ch = new Character(look);
    s.scene.add(s.ch.root);
  }, [JSON.stringify(look)]);
  return <canvas ref={ref} className="look-preview" />;
}

function Swatches({ label, list, value, onPick }: { label: string; list: string[]; value: string; onPick: (v: string) => void }) {
  return (
    <div className="look-row"><span>{label}</span>
      <div className="look-sw">{list.map((c) => <button key={c} className={'sw' + (c === value ? ' on' : '')} style={{ background: c }} onClick={() => onPick(c)} aria-label={c} />)}</div>
    </div>
  );
}
function Choice({ label, list, value, onPick }: { label: string; list: string[]; value: string; onPick: (v: string) => void }) {
  return (
    <div className="look-row"><span>{label}</span>
      <div className="seg">{list.map((c) => <button key={c} className={c === value ? 'active' : ''} onClick={() => onPick(c)}>{NAMES[c] ?? c}</button>)}</div>
    </div>
  );
}

export function LookEditor({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  const [look, setLook] = useState<Required<CharacterLook>>({ ...DEFAULT_LOOK, ...engine.settings.look });
  const set = (k: keyof CharacterLook, v: string) => setLook((l) => ({ ...l, [k]: v }));
  const rnd = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  const random = () => {
    const O = LOOK_OPTIONS;
    setLook({ skin: rnd(O.skin), hair: rnd(O.hair), eyes: rnd(O.eyes), shirt: rnd(O.shirt), vest: rnd(O.vest), pants: rnd(O.pants), helmet: rnd(O.helmet), hairStyle: rnd(O.hairStyle), beard: Math.random() < 0.6 ? 'none' : rnd(O.beard), build: rnd(O.build) });
  };
  const done = () => { engine.setSettings({ look, lookDone: true }); onClose(); };
  const O = LOOK_OPTIONS;
  return (
    <div className="modal-bg" onPointerDown={(e) => { if (e.target === e.currentTarget) done(); }}>
      <div className="modal wide look-modal">
        <div className="panel-head"><b>Deine Figur</b><button className="x" onClick={done}><IconClose /></button></div>
        <div className="look-body">
          <Preview look={look} />
          <div className="look-opts">
            <Swatches label="Hautfarbe" list={O.skin} value={look.skin} onPick={(v) => set('skin', v)} />
            <Swatches label="Augen" list={O.eyes} value={look.eyes} onPick={(v) => set('eyes', v)} />
            <Choice label="Frisur" list={O.hairStyle} value={look.hairStyle} onPick={(v) => set('hairStyle', v)} />
            <Swatches label="Haarfarbe" list={O.hair} value={look.hair} onPick={(v) => set('hair', v)} />
            <Choice label="Bart" list={O.beard} value={look.beard} onPick={(v) => set('beard', v)} />
            <Choice label="Statur" list={O.build} value={look.build} onPick={(v) => set('build', v)} />
            <Swatches label="T-Shirt" list={O.shirt} value={look.shirt} onPick={(v) => set('shirt', v)} />
            <Swatches label="Warnweste" list={O.vest} value={look.vest} onPick={(v) => set('vest', v)} />
            <Swatches label="Hose" list={O.pants} value={look.pants} onPick={(v) => set('pants', v)} />
            <Swatches label="Helm" list={O.helmet} value={look.helmet} onPick={(v) => set('helmet', v)} />
          </div>
        </div>
        <div className="confirm" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={random}>🎲 Zufällig</button>
          <button className="btn" onClick={done}>Fertig</button>
        </div>
      </div>
    </div>
  );
}
