/*
 * Hand-Item rechts unten (wie in Minecraft): zeigt, was man gerade in der Hand hat –
 * die leere Hand oder rohe / teilweise / ganz geschälte Bananen mit Anzahl.
 * In der Ich-Perspektive ersetzt das die sichtbare Figur.
 */
import type { Engine } from '../engine';

const cnt = (m: number) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1);

function BananaIcon({ strips }: { strips: number }) {
  const peeled = strips >= 3;
  const body = peeled ? '#f6eecb' : '#ffd21f', edge = peeled ? '#b8a874' : '#a07800';
  return (
    <svg width="62" height="62" viewBox="0 0 64 64" aria-hidden>
      <path d="M8 38 Q30 60 56 20 Q51 15 46 20 Q34 44 10 32 Z" fill={body} stroke={edge} strokeWidth="2.5" strokeLinejoin="round" />
      {!peeled && strips > 0 && <path d="M12 36 Q31 54 51 23" fill="none" stroke="#f6eecb" strokeWidth={2 + strips * 2} strokeLinecap="round" opacity="0.9" />}
      {!peeled && <path d="M50 17 L56 12" stroke="#5a4a1a" strokeWidth="4" strokeLinecap="round" />}
    </svg>
  );
}
function HandIcon() {
  return (
    <svg width="62" height="62" viewBox="0 0 64 64" aria-hidden>
      <path d="M22 34 V16 a4 4 0 0 1 8 0 V30 M30 28 V12 a4 4 0 0 1 8 0 V30 M38 28 V16 a4 4 0 0 1 8 0 V38 c0 12 -6 20 -16 20 c-8 0 -12 -5 -16 -12 l-4 -8 a4 4 0 0 1 7 -4 l5 6" fill="#f0c9a0" stroke="#a87a4a" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function HeldBananas({ engine }: { engine: Engine }) {
  if (engine.view !== 'walk') return null;
  const m = engine.myManual();
  const slots = m.slots;
  const allPeeled = slots.length > 0 && slots.every((b) => cnt(b.mask) >= 3);
  const mostStrips = slots.reduce((a, b) => Math.max(a, cnt(b.mask)), 0);
  const holding = slots.length > 0;
  const mainName = holding ? (allPeeled ? 'Geschälte Banane' : mostStrips > 0 ? 'Banane (halb geschält)' : 'Rohe Banane') : 'Hand';
  return (
    <div className="hand-slots" aria-label="Hand-Item">
      <div className={'hand-slot main' + (allPeeled ? ' peeled' : '')} title={mainName}>
        {holding ? <BananaIcon strips={allPeeled ? 3 : mostStrips} /> : <HandIcon />}
        {holding && slots.length > 1 && <b className="hand-count">{slots.length}</b>}
        <small>{mainName}</small>
      </div>
    </div>
  );
}
