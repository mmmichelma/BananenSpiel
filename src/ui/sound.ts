/* Kleine Klänge mit WebAudio – keine Audiodateien nötig. Lautstärke über die Einstellungen. */
import { audioCtx, sfxOut } from './music';

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slide = 0, pan = 0) {
  const a = audioCtx(), out = sfxOut();
  if (!a || !out) return;
  try {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, a.currentTime);
    if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, a.currentTime + dur);
    g.gain.setValueAtTime(vol, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    if (pan && a.createStereoPanner) { const p = a.createStereoPanner(); p.pan.value = pan; o.connect(g).connect(p).connect(out); } else o.connect(g).connect(out);
    o.start();
    o.stop(a.currentTime + dur + 0.02);
  } catch { /* kein Ton möglich */ }
}

function noise(dur: number, vol: number, freq: number, type: BiquadFilterType = 'bandpass', pan = 0) {
  const a = audioCtx(), out = sfxOut();
  if (!a || !out) return;
  try {
    const buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = a.createBufferSource();
    src.buffer = buf;
    const f = a.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = a.createGain();
    g.gain.value = vol;
    if (pan && a.createStereoPanner) { const p = a.createStereoPanner(); p.pan.value = pan; src.connect(f).connect(g).connect(p).connect(out); } else src.connect(f).connect(g).connect(out);
    src.start();
  } catch { /* kein Ton möglich */ }
}

export const sfx = {
  peel: () => { noise(0.18, 0.35, 1800); tone(500, 0.12, 'triangle', 0.05, 0.6); },
  grab: () => tone(320, 0.08, 'sine', 0.08, 1.6),
  coin: () => { tone(1320, 0.07, 'square', 0.035); setTimeout(() => tone(1760, 0.1, 'square', 0.03), 60); },
  build: () => { tone(140, 0.15, 'sine', 0.15, 0.6); noise(0.08, 0.15, 500); },
  error: () => tone(160, 0.18, 'sawtooth', 0.05, 0.8),
  upgrade: () => { [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.12, 'triangle', 0.07), i * 70)); },
  step: () => noise(0.06, 0.12 + Math.random() * 0.05, 300 + Math.random() * 200, 'lowpass'),
  jump: () => tone(260, 0.16, 'triangle', 0.06, 1.8),
  land: () => noise(0.1, 0.25, 200, 'lowpass'),
  step2: () => { [659, 880].forEach((f, i) => setTimeout(() => tone(f, 0.14, 'sine', 0.08), i * 90)); },
  // Geräusche von Maschinen in der Nähe (vol 0..1, pan -1..1)
  machine: (kind: string, vol: number, pan: number) => {
    if (vol < 0.02) return;
    if (kind === 'collector') { tone(180 + Math.random() * 40, 0.22, 'sawtooth', 0.025 * vol, 1.5, pan); noise(0.05, 0.12 * vol, 900, 'bandpass', pan); }
    else if (kind === 'machine') { noise(0.07, 0.3 * vol, 400 + Math.random() * 500, 'bandpass', pan); setTimeout(() => noise(0.05, 0.18 * vol, 1500, 'bandpass', pan), 90); }
    else if (kind === 'sell') tone(1500, 0.06, 'square', 0.015 * vol, 1, pan);
    else noise(0.04, 0.08 * vol, 2500, 'highpass', pan);
  },
  fanfare: () => { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, i === 5 ? 0.4 : 0.14, 'triangle', 0.08), i * 110)); },
};

// Alte Schnittstelle (Menü-Knopf „Töne an/aus“)
let muted = false;
export function isMuted() { return muted; }
export function setMuted(m: boolean) { muted = m; }
