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
  // Eigenes Geräusch für jeden Gebäudetyp in der Nähe (vol 0..1, pan -1..1)
  machine: (type: string, vol: number, pan: number) => {
    if (vol < 0.02) return;
    const v = vol, later = (ms: number, f: () => void) => setTimeout(f, ms);
    switch (type) {
      case 'grab1': case 'grab2': case 'robot':          // Servomotor surrt hoch und runter
        tone(220 + Math.random() * 60, 0.25, 'sawtooth', 0.02 * v, 1.6, pan); later(260, () => tone(330, 0.2, 'sawtooth', 0.015 * v, 0.6, pan)); break;
      case 'vacuum': case 'tower':                       // Saugen: rauschender Luftstrom
        noise(0.6, 0.22 * v, 700, 'lowpass', pan); tone(140, 0.6, 'sine', 0.02 * v, 1.1, pan); break;
      case 'digger': case 'mega': case 'wheel': case 'crane': // schweres Gerät: Dieselbrummen und Klirren
        tone(55 + Math.random() * 10, 0.5, 'sawtooth', 0.04 * v, 1, pan); noise(0.08, 0.25 * v, 1200, 'bandpass', pan); later(200, () => noise(0.06, 0.2 * v, 2400, 'bandpass', pan)); break;
      case 'peeler':                                     // Bürsten und Schalen-Rascheln
        for (let i = 0; i < 3; i++) later(i * 70, () => noise(0.06, 0.2 * v, 2500 + Math.random() * 800, 'bandpass', pan)); break;
      case 'cutter':                                     // Kreissäge
        tone(900, 0.35, 'sawtooth', 0.018 * v, 1.15, pan); noise(0.3, 0.12 * v, 3500, 'highpass', pan); break;
      case 'oven':                                       // Flammen-Knistern
        noise(0.5, 0.25 * v, 300, 'lowpass', pan); for (let i = 0; i < 3; i++) later(80 + i * 110, () => noise(0.02, 0.25 * v, 3000, 'highpass', pan)); break;
      case 'caramel': case 'choco': case 'glaze':        // Blubbern
        for (let i = 0; i < 4; i++) later(i * 120 + Math.random() * 60, () => tone(180 + Math.random() * 160, 0.09, 'sine', 0.05 * v, 1.8, pan)); break;
      case 'refine':                                     // Glitzern
        for (let i = 0; i < 3; i++) later(i * 90, () => tone(1600 + i * 400, 0.25, 'triangle', 0.02 * v, 1, pan)); break;
      case 'pack': case 'premium':                       // Druckluft-Presse
        noise(0.12, 0.3 * v, 4000, 'highpass', pan); later(130, () => { tone(90, 0.15, 'sine', 0.12 * v, 0.6, pan); noise(0.06, 0.25 * v, 400, 'lowpass', pan); }); break;
      case 'works1': case 'works2': case 'works3': case 'works4':       // Fabrikhalle: Rattern und Stanzen
        for (let i = 0; i < 4; i++) later(i * 100, () => noise(0.05, 0.22 * v, 800 + i * 300, 'bandpass', pan)); tone(70, 0.5, 'square', 0.015 * v, 1, pan); break;
      case 'reactor':                                    // tiefes Kraftwerks-Brummen
        tone(50, 1.2, 'sine', 0.09 * v, 1, pan); tone(100, 1.2, 'sine', 0.04 * v, 1, pan); noise(1.0, 0.08 * v, 250, 'lowpass', pan); break;
      case 'port':                                       // Raketentriebwerk
        noise(1.2, 0.35 * v, 180, 'lowpass', pan); tone(45, 1.2, 'sawtooth', 0.04 * v, 0.8, pan); break;
      case 'base': case 'sell1': case 'sell2': case 'sell3': case 'sell4': // Kasse
        tone(1320, 0.07, 'square', 0.02 * v, 1, pan); later(70, () => tone(1980, 0.12, 'square', 0.016 * v, 1, pan)); break;
      default: noise(0.04, 0.08 * v, 2500, 'highpass', pan);
    }
  },
  fanfare: () => { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, i === 5 ? 0.4 : 0.14, 'triangle', 0.08), i * 110)); },
};

// Alte Schnittstelle (Menü-Knopf „Töne an/aus“)
let muted = false;
export function isMuted() { return muted; }
export function setMuted(m: boolean) { muted = m; }
