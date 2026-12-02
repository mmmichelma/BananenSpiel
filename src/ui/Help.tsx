/*
 * Hilfe: alle Tasten und Gesten auf einen Blick (H oder ? öffnet sie).
 */
import type { Engine } from '../engine';
import { Modal } from './Modals';

const KEYS: [string, string][] = [
  ['W A S D / Pfeile', 'Laufen (Laufen-Ansicht) · Kamera schieben (Bau-Ansicht)'],
  ['Shift', 'Rennen (oder gehen, wenn „Immer rennen“ an ist)'],
  ['Maus ziehen', 'Kamera drehen · Mausrad: zoomen'],
  ['E', 'Banane nehmen · an der Base: verkaufen'],
  ['C', 'Einen Schalenstreifen abziehen'],
  ['Leertaste', 'Springen (Laufen) · Banane nehmen (Bauen)'],
  ['V', 'Zwischen Laufen und Bau-Ansicht wechseln'],
  ['B', 'Förderband bauen (ziehen = ganze Strecke)'],
  ['R', 'Bauteil drehen'],
  ['X', 'Abriss-Werkzeug (100 % Erstattung)'],
  ['U', 'Ausgewähltes aufrüsten'],
  ['Entf', 'Ausgewähltes abreißen'],
  ['Strg + Z', 'Letzte Bauaktion rückgängig'],
  ['Strg + C / Strg + V', 'Bereich kopieren / einfügen'],
  ['Shift + Ziehen', 'Mehrere auswählen'],
  ['Esc', 'Werkzeug abbrechen / Auswahl aufheben'],
  ['P', 'Pause (allein)'],
  ['Klick ins Spiel', 'Fängt die Maus ein: Blick mit der Maus (Ego-Perspektive), Fadenkreuz in der Mitte; Esc gibt sie frei'],
  ['F3', 'Ego-Perspektive / Dritte Person wechseln'],
  ['Maus (Laufen)', 'Die Figur schaut und läuft zum Mauszeiger – W vor, S zurück, A/D seitwärts'],
  ['Tab', 'Bau-Menü öffnen/schließen (im Laufen-Modus am PC)'],
  ['F2', 'Fotomodus: alle Anzeigen ausblenden'],
  ['F8', 'Kreativmodus (Code KREATIVMODUS): Greifarm + Band zur Base'],
  ['F9', 'Kreativmodus: Mega-Fabrik rund um den Berg'],
  ['F10', 'Kreativmodus: Bananen-Kraftwerk mit Reaktoren'],
  ['🤖 oben', 'Roboter-Zentrale: Helfer-Drohnen und Manager-Roboter'],
  ['H oder ?', 'Diese Hilfe'],
];
const TOUCH: [string, string][] = [
  ['Joystick links', 'Laufen'],
  ['Ein Finger ziehen', 'Kamera drehen (Laufen) · Karte schieben (Bauen)'],
  ['Zwei Finger', 'Zoomen und drehen'],
  ['Greifen / Verkaufen', 'Banane nehmen bzw. an der Base verkaufen'],
  ['Schälen', 'Einen Streifen abziehen'],
  ['Antippen', 'Gebäude auswählen · Bauteil platzieren'],
  ['Band: Finger ziehen', 'Förderband-Strecke legen'],
];

export function HelpModal({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  void engine;
  return (
    <Modal title="Steuerung" onClose={onClose} wide>
      <div className="help">
        <section>
          <h4>Tastatur & Maus</h4>
          {KEYS.map(([k, v]) => <div key={k} className="help-row"><kbd>{k}</kbd><span>{v}</span></div>)}
        </section>
        <section>
          <h4>Touch (Tablet & Handy)</h4>
          {TOUCH.map(([k, v]) => <div key={k} className="help-row"><kbd>{k}</kbd><span>{v}</span></div>)}
          <h4>So läuft das Spiel</h4>
          <ol className="help-steps">
            <li>Banane am Berg nehmen, schälen, an der <b>Bananen-Base</b> verkaufen.</li>
            <li>Mit dem Geld einen <b>Greifarm</b> an den Bergrand bauen.</li>
            <li><b>Förderband</b> vom orangen Ausgang zur Base oder zu einem Verkaufsstand ziehen.</li>
            <li><b>Maschinen</b> dazwischen bauen: jeder Schritt macht die Banane wertvoller.</li>
            <li>Veredeln: Rezept-Maschinen (Leiste „Produktion“) brauchen <b>eine Banane + eine Zutat</b>. Zutaten bestellst du im <b>Shop 🛒</b> und lieferst sie mit der <b>Zutaten-Lieferstation</b> in den blauen Seitentrichter.</li>
            <li>Hochwertige Ware per <b>Frachtflughafen</b> ausfliegen (Bonus!) – die letzte Stufe, der <b>Fusions-Kern</b>, füttert den <b>Fusionsreaktor</b>.</li>
            <li>Ziel: alle <b>1.000.000 Bananen</b> verkaufen.</li>
          </ol>
        </section>
      </div>
    </Modal>
  );
}
