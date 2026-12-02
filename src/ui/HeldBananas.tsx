/*
 * Bananen in der Hand: in der Ich-Perspektive sieht man die eigene Figur nicht –
 * darum zeigt diese Anzeige unten, was man gerade hält (roh, teilweise oder ganz geschält).
 */
import type { Engine } from '../engine';

function Banana({ strips }: { strips: number }) {
  const peeled = strips >= 3;
  const body = peeled ? '#f6eecb' : '#ffd21f', edge = peeled ? '#b8a874' : '#a07800';
  return (
    <svg className={'held-banana' + (peeled ? ' peeled' : '')} width="58" height="58" viewBox="0 0 64 64" aria-hidden>
      <path d="M8 38 Q30 60 56 20 Q51 15 46 20 Q34 44 10 32 Z" fill={body} stroke={edge} strokeWidth="2.5" strokeLinejoin="round" />
      {!peeled && strips > 0 && <path d="M12 36 Q31 54 51 23" fill="none" stroke="#f6eecb" strokeWidth={2 + strips * 2} strokeLinecap="round" opacity="0.9" />}
      {!peeled && <path d="M50 17 L56 12" stroke="#5a4a1a" strokeWidth="4" strokeLinecap="round" />}
    </svg>
  );
}

export function HeldBananas({ engine }: { engine: Engine }) {
  if (engine.view !== 'walk') return null;
  const slots = engine.myManual().slots;
  if (!slots.length) return null;
  const cnt = (m: number) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1);
  return (
    <div className="held-hud" aria-label="Bananen in der Hand">
      {slots.map((b, i) => <Banana key={i} strips={cnt(b.mask)} />)}
      <small>{slots.every((b) => cnt(b.mask) >= 3) ? 'geschält – ab zur Base!' : slots.some((b) => cnt(b.mask) > 0) ? 'wird geschält …' : 'roh'}</small>
    </div>
  );
}
