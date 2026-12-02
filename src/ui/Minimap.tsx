/*
 * Minikarte (Bau-Ansicht): Berg, Bänder, Gebäude und Spielfigur von oben. Klick = Kamera dorthin.
 */
import { useEffect, useRef } from 'react';
import type { Engine } from '../engine';
import { BUILDINGS, MAP_W, MAP_H } from '../sim/defs';

const COL: Record<string, string> = { collector: '#ff9a2e', machine: '#6ea8ff', sell: '#46d36a', storage: '#c49a6c', logistic: '#b8c0cc', power: '#ffe14a', supply: '#e9d34a', export: '#4aa3df' };

export function Minimap({ engine }: { engine: Engine }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef(0);
  useEffect(() => {
    const now = performance.now();
    if (now - last.current < 400 || !ref.current) return;
    last.current = now;
    const ctx = ref.current.getContext('2d')!;
    const sim = engine.sim;
    const img = ctx.createImageData(MAP_W, MAP_H);
    const d = img.data;
    for (let i = 0; i < MAP_W * MAP_H; i++) {
      const n = sim.pile[i];
      let r = 52, g = 56, b = 64;
      if (n) { const t = Math.min(1, n / 400); r = 150 + t * 105; g = 115 + t * 95; b = 20 + t * 20; }
      d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = 255;
    }
    for (const e of sim.ents.values()) {
      if (e.kind !== 'belt') continue;
      const i = e.y * MAP_W + e.x;
      d[i * 4] = 150; d[i * 4 + 1] = 205; d[i * 4 + 2] = 215;
    }
    ctx.putImageData(img, 0, 0);
    for (const e of sim.buildingList()) {
      ctx.fillStyle = e.type === 'base' ? '#ffffff' : COL[BUILDINGS[e.type].category];
      ctx.fillRect(e.x, e.y, e.w, e.h);
    }
    // Sichtbereich der Kamera und Spielfigur
    const r = engine.r;
    const cv = r?.renderer.domElement;
    if (r && cv) {
      const rc = cv.getBoundingClientRect();
      const pts = [[0.02, 0.12], [0.98, 0.12], [0.98, 0.98], [0.02, 0.98]].map(([fx, fy]) => r.groundPoint(rc.left + rc.width * fx, rc.top + rc.height * fy));
      if (pts.every(Boolean)) {
        ctx.strokeStyle = '#ffd21f'; ctx.lineWidth = 1.2;
        ctx.beginPath();
        pts.forEach((pt, i) => { if (i) ctx.lineTo(pt!.x, pt!.z); else ctx.moveTo(pt!.x, pt!.z); });
        ctx.closePath(); ctx.stroke();
      }
    }
    ctx.fillStyle = '#ff3b6b';
    ctx.beginPath(); ctx.arc(engine.player.x, engine.player.z, 2.2, 0, Math.PI * 2); ctx.fill();
  });
  const jump = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rc = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rc.left) / rc.width) * MAP_W, z = ((e.clientY - rc.top) / rc.height) * MAP_H;
    const c = engine.r?.cam;
    if (c) { c.tx = x; c.tz = z; }
  };
  return (
    <div className="minimap" title="Minikarte – klicken, um dorthin zu springen">
      <canvas ref={ref} width={MAP_W} height={MAP_H} onPointerDown={jump} onPointerMove={(e) => { if (e.buttons) jump(e); }} />
    </div>
  );
}
