/*
 * Einsteiger-Tutorial: Schritt für Schritt vom ersten Griff bis zur ersten Maschine.
 * Jeder Schritt prüft den Spielzustand – man muss nichts wegklicken, nur spielen.
 * Ein gelber Pfeil in der 3D-Welt zeigt, wohin es geht.
 */
import type { Engine } from './engine';
import { BUILDINGS, MAP_W, HAND_GATE } from './sim/defs';

export interface TutView { i: number; n: number; title: string; text: string; progress: number | null }

interface Step {
  title: string;
  text: (e: Engine) => string;
  done: (e: Engine) => boolean;
  target?: (e: Engine) => { x: number; z: number } | null;
  progress?: (e: Engine) => number;
}

function count(e: Engine) {
  let collectors = 0, machines = 0, belts = 0;
  for (const x of e.sim.ents.values()) {
    if (x.kind === 'belt') belts++;
    else if (BUILDINGS[x.type].category === 'collector') collectors++;
    else if (BUILDINGS[x.type].category === 'machine') machines++;
  }
  return { collectors, machines, belts };
}
const touch = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const sold = (e: Engine) => e.sim.stats.manualPeeledSold + e.sim.stats.manualRawSold;
const slots = (e: Engine) => e.myManual().slots;

function pileTarget(e: Engine) {
  const p = e.player;
  const t = e.sim.nearestPileTile(Math.floor(p.x), Math.floor(p.z), 60);
  if (t < 0) return null;
  return { x: (t % MAP_W) + 0.5, z: Math.floor(t / MAP_W) + 0.5 };
}
function baseTarget(e: Engine) {
  const b = e.sim.buildingList().find((x) => x.type === 'base');
  return b ? { x: b.x + b.w / 2, z: b.y + b.h / 2 } : null;
}
// Bergrand nahe der Base – guter Platz für den ersten Greifarm
function edgeNearBase(e: Engine) {
  const b = baseTarget(e);
  if (!b) return null;
  const t = e.sim.nearestPileTile(Math.floor(b.x), Math.floor(b.z), 60);
  return t < 0 ? null : { x: (t % MAP_W) + 0.5, z: Math.floor(t / MAP_W) + 2.5 };
}

const STEPS: Step[] = [
  {
    title: 'Willkommen in Banana Mountain!',
    text: () => touch()
      ? 'Vor dir liegt ein Berg aus 3.000.000 Bananen. Lauf mit dem Joystick unten links zum Berg – der gelbe Pfeil zeigt dir den Weg.'
      : 'Vor dir liegt ein Berg aus 3.000.000 Bananen. Lauf mit W A S D zum Berg – der gelbe Pfeil zeigt dir den Weg.',
    done: (e) => e.pileNear || slots(e).length > 0 || sold(e) > 0,
    target: pileTarget,
  },
  {
    title: 'Nimm eine Banane',
    text: () => touch() ? 'Tippe auf „Greifen“, um eine Banane vom Berg zu nehmen.' : 'Drück E, um eine Banane vom Berg zu nehmen.',
    done: (e) => slots(e).length > 0 || sold(e) > 0,
    target: pileTarget,
  },
  {
    title: 'Schäl die Banane',
    text: () => touch() ? 'Tippe 3× auf „Schälen“ – oder zieh im Schälbereich links die Schale nach unten.' : 'Drück 3× C – oder zieh im Schälbereich links die Schale mit der Maus nach unten.',
    done: (e) => (slots(e).length > 0 && slots(e).every((s) => s.mask === 7)) || sold(e) > 0,
    progress: (e) => {
      const s = slots(e);
      if (!s.length) return 0;
      let n = 0;
      for (const b of s) for (let k = 0; k < 3; k++) if (b.mask & (1 << k)) n++;
      return n / (s.length * 3);
    },
  },
  {
    title: 'Ab zur Bananen-Base',
    text: () => 'Geschält ist sie 3 $ wert statt 1 $. Bring sie zur Bananen-Base – dem Haus mit dem gelben Dach.',
    done: (e) => !!e.stationNear || sold(e) > 0,
    target: baseTarget,
  },
  {
    title: 'Verkaufen!',
    text: () => touch() ? 'Tippe auf „Verkaufen“.' : 'Drück E (oder „Verkaufen“ im Schälbereich).',
    done: (e) => sold(e) > 0,
    target: baseTarget,
  },
  {
    title: 'Rüste deine Hände auf',
    text: (e) => `Super, dein erstes Geld! Am Anfang ist Handarbeit alles: Kauf in der „Werkstatt“ (im Schälbereich) Upgrades für deine Hände – erst nach ${HAND_GATE} Upgrades kannst du Maschinen bauen (${e.sim.handUpgrades()}/${HAND_GATE}).`,
    done: (e) => !e.sim.handLocked || count(e).collectors > 0,
    progress: (e) => Math.min(1, e.sim.handUpgrades() / HAND_GATE),
  },
  {
    title: 'Spar auf deinen ersten Greifarm',
    text: () => `Deine Hände sind fit! Spar jetzt ${BUILDINGS.grab1.price} $ für einen Greifarm, der für dich arbeitet.`,
    done: (e) => e.sim.money >= BUILDINGS.grab1.price || count(e).collectors > 0,
    progress: (e) => Math.min(1, e.sim.money / BUILDINGS.grab1.price),
  },
  {
    title: 'Bau einen Greifarm',
    text: (e) => (e.view === 'walk' ? 'Wechsle oben rechts in die „Bau-Ansicht“ (Taste V). ' : '')
      + 'Unten auf „Sammeln“ → „Kleiner Greifarm“ und setz ihn an den Rand des Berges. Der gelbe Kreis zeigt, wie weit er greifen kann.',
    done: (e) => count(e).collectors > 0,
    target: edgeNearBase,
  },
  {
    title: 'Strom: Solarmodul',
    text: () => `Ohne Strom läuft keine Maschine! Spar ${BUILDINGS.solarmini.price} $ und bau unter „Strom“ ein Solarmodul (+2 kW) direkt neben den Greifarm – dann legt er los.`,
    done: (e) => e.sim.power.supply > 0 || e.sim.buildingList().some((b) => (BUILDINGS[b.type].kw ?? 0) > 0),
    progress: (e) => Math.min(1, e.sim.money / BUILDINGS.solarmini.price),
    target: edgeNearBase,
  },
  {
    title: 'Förderband zur Base',
    text: () => 'Der Greifarm legt Bananen am orangen Ausgang ab. Wähl „Förderbänder“ und zieh ein Band vom Ausgang bis an die Bananen-Base – dort wird automatisch verkauft.',
    done: (e) => e.sim.stats.factorySold > 0,
    target: baseTarget,
  },
  {
    title: 'Deine erste Maschine',
    text: () => `Deine Fabrik läuft! Mit ${BUILDINGS.peeler.price} $ kannst du eine Schälmaschine („Produktion“) in die Linie bauen: Band rein bei den grünen Pfeilen, raus beim orangen. Geschälte Bananen bringen 3 $.`,
    done: (e) => count(e).machines > 0,
    progress: (e) => Math.min(1, e.sim.money / BUILDINGS.peeler.price),
  },
];

export const TUTORIAL_STEPS = STEPS.length;

export function tutorialStep(e: Engine, from: number): number {
  let i = Math.max(0, from);
  while (i < STEPS.length && STEPS[i].done(e)) i++;
  return i;
}

export function tutorialView(e: Engine, i: number): TutView | null {
  const s = STEPS[i];
  if (!s) return null;
  return { i, n: STEPS.length, title: s.title, text: s.text(e), progress: s.progress ? s.progress(e) : null };
}

export function tutorialTarget(e: Engine, i: number) {
  const s = STEPS[i];
  return s?.target ? s.target(e) : null;
}

// Schon fortgeschritten? Dann kein Tutorial mehr aufdrängen
export function alreadyExperienced(e: Engine) {
  const c = count(e);
  return c.collectors > 0 && c.belts > 0 && e.sim.stats.factorySold > 0;
}
