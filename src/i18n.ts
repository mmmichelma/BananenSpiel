/*
 * Sprache: Deutsch (Original) oder Englisch.
 * Die Oberfläche ist auf Deutsch geschrieben. Bei Englisch übersetzt ein Beobachter alle Texte
 * im Fenster anhand dieses Wörterbuchs (genaue Treffer, Muster mit Zahlen, Teilstücke).
 */
import { ls } from './storage/local';

export type Lang = 'de' | 'en';
let lang: Lang = 'de';
export const getLang = () => lang;
export const isEn = () => lang === 'en';
export function detectLang(saved?: string): Lang {
  if (saved === 'de' || saved === 'en') return saved;
  const nav = typeof navigator !== 'undefined' ? (navigator.language || '') : '';
  return /^de/i.test(nav) ? 'de' : 'en';
}

// ---------------------------------------------------------------- Wörterbuch (Deutsch -> Englisch)
const PAIRS: [string, string][] = [
  // Bauleiste & Werkzeuge
  ['Auswahl', 'Select'], ['Mehrere', 'Multi'], ['Drehen', 'Rotate'], ['Zurück', 'Undo'], ['Abriss', 'Demolish'],
  ['Sammeln', 'Collect'], ['Förderbänder', 'Belts'], ['Produktion', 'Production'], ['Logistik', 'Logistics'], ['Lager', 'Storage'], ['Verkauf', 'Selling'],
  ['Plätze', 'slots'], ['Mehrere auswählen (oder Shift + Ziehen)', 'Select multiple (or Shift + drag)'], ['Drehen (R)', 'Rotate (R)'],
  ['Letzte Bauaktion rückgängig (Strg+Z) – volle Erstattung', 'Undo last build (Ctrl+Z) – full refund'],
  ['Abreißen (X) – 100 % Erstattung', 'Demolish (X) – 100% refund'], ['Auswählen / Bananen nehmen (Esc)', 'Select / take bananas (Esc)'],
  // Aufgaben
  ['Jede Aufgabe bringt eine Geldbelohnung – sie wird sofort gutgeschrieben, wenn du sie schaffst.', 'Every goal pays a cash reward – credited the moment you complete it.'],
  ['Alle Aufgaben anzeigen', 'Show all goals'], ['Aufgaben', 'Goals'], ['erledigt', 'done'], ['Nächste Aufgabe', 'Next goal'], ['bisher:', 'so far:'],
  // Hilfe
  ['Tastatur & Maus', 'Keyboard & mouse'], ['Touch (Tablet & Handy)', 'Touch (tablet & phone)'], ['So läuft das Spiel', 'How to play'],
  ['Banane am Berg nehmen, schälen, an der', 'Take a banana from the mountain, peel it, sell it at the'], ['Bananen-Base', 'Banana Base'], ['verkaufen.', '.'],
  ['Mit dem Geld einen', 'Use the money to build a'], ['Greifarm', 'grabber arm'], ['an den Bergrand bauen.', 'at the edge of the mountain.'],
  ['Förderband', 'Conveyor belt'], ['vom orangen Ausgang zur Base oder zu einem Verkaufsstand ziehen.', 'from the orange output to the base or a sales stand.'],
  ['Maschinen', 'Machines'], ['dazwischen bauen: jeder Schritt macht die Banane wertvoller.', 'in between: every step makes the banana more valuable.'],
  ['Ziel: alle', 'Goal: sell all'], ['3.000.000 Bananen', '3,000,000 bananas'], ['W A S D / Pfeile', 'W A S D / arrows'],
  ['Laufen (Laufen-Ansicht) · Kamera schieben (Bau-Ansicht)', 'Walk (walk view) · pan camera (build view)'], ['Shift', 'Shift'],
  ['Rennen (oder gehen, wenn „Immer rennen“ an ist)', 'Run (or walk if "Always run" is on)'], ['Maus ziehen', 'Drag mouse'],
  ['Kamera drehen · Mausrad: zoomen', 'Rotate camera · wheel: zoom'], ['Banane nehmen · an der Base: verkaufen', 'Take banana · at the base: sell'],
  ['Einen Schalenstreifen abziehen', 'Pull off one peel strip'], ['Leertaste', 'Space'], ['Springen (Laufen) · Banane nehmen (Bauen)', 'Jump (walk) · take banana (build)'],
  ['Zwischen Laufen und Bau-Ansicht wechseln', 'Switch between walk and build view'], ['Förderband bauen (ziehen = ganze Strecke)', 'Build belt (drag = whole line)'],
  ['Bauteil drehen', 'Rotate part'], ['Abriss-Werkzeug (100 % Erstattung)', 'Demolish tool (100% refund)'], ['Ausgewähltes aufrüsten', 'Upgrade selection'],
  ['Entf', 'Del'], ['Ausgewähltes abreißen', 'Demolish selection'], ['Strg + Z', 'Ctrl + Z'], ['Letzte Bauaktion rückgängig', 'Undo last build'],
  ['Strg + C / Strg + V', 'Ctrl + C / Ctrl + V'], ['Bereich kopieren / einfügen', 'Copy / paste area'], ['Shift + Ziehen', 'Shift + drag'], ['Mehrere auswählen', 'Select multiple'],
  ['Werkzeug abbrechen / Auswahl aufheben', 'Cancel tool / clear selection'], ['Pause (allein)', 'Pause (single player)'],
  ['Fertig bauen: Greifarm + Band zur Base', 'Instant build: grabber + belt to base'], ['Fertig bauen: Mega-Fabrik rund um den Berg', 'Instant build: mega factory around the mountain'],
  ['Fertig bauen: Bananen-Kraftwerk mit Reaktoren', 'Instant build: banana power plant with reactors'],
  ['Abkürzung benutzt – dieser Spielstand zählt jetzt als Kreativ (ohne Steam-Erfolge).', 'Shortcut used – this save now counts as creative (no Steam achievements).'],
  ['Kreativmodus: Greifarm + Band zur Base bauen', 'Creative mode: build grabber + belt to base'], ['Kreativmodus: Mega-Fabrik rund um den Berg', 'Creative mode: mega factory around the mountain'],
  ['Kreativmodus: Bananen-Kraftwerk mit Reaktoren', 'Creative mode: banana power plant with reactors'], ['🤖 oben', '🤖 top bar'],
  ['Roboter-Zentrale: Helfer-Drohnen und Manager-Roboter', 'Robot center: helper drones and manager robot'], ['H oder ?', 'H or ?'], ['Diese Hilfe', 'This help'],
  ['Joystick links', 'Joystick (left)'], ['Laufen', 'Walk'], ['Ein Finger ziehen', 'Drag one finger'], ['Kamera drehen (Laufen) · Karte schieben (Bauen)', 'Rotate camera (walk) · pan map (build)'],
  ['Zwei Finger', 'Two fingers'], ['Zoomen und drehen', 'Zoom and rotate'], ['Greifen / Verkaufen', 'Grab / Sell'], ['Banane nehmen bzw. an der Base verkaufen', 'Take a banana or sell at the base'],
  ['Schälen', 'Peel'], ['Einen Streifen abziehen', 'Pull off one strip'], ['Antippen', 'Tap'], ['Gebäude auswählen · Bauteil platzieren', 'Select building · place part'],
  ['Band: Finger ziehen', 'Belt: drag finger'], ['Förderband-Strecke legen', 'Lay a belt line'], ['Steuerung', 'Controls'],
  // Infofenster
  ['Linie kopieren', 'Copy line'], ['Abreißen', 'Demolish'], ['Durchsatz', 'Throughput'], ['Inhalt', 'Contents'], ['Verschieben', 'Move'], ['Level', 'Level'],
  ['Geschwindigkeit', 'Speed'], ['Arbeitsradius', 'Work radius'], ['Bananen im Radius', 'Bananas in radius'], ['Verarbeitung', 'Processing'], ['Qualitätsbonus', 'Quality bonus'],
  ['Kapazität', 'Capacity'], ['Verkauft', 'Sold'], ['Auslastung', 'Utilisation'], ['Eingang', 'Input'], ['Ausgang', 'Output'], ['Bestand', 'Stock'], ['Ausgabe', 'Output'],
  ['Puffer', 'Buffer'], ['Stufe', 'Tier'], ['Unterwegs', 'In transit'], ['Verbindung', 'Link'], ['Gesamt', 'Total'], ['Upgrade-Kosten', 'Upgrade cost'], ['Ausgänge', 'Outputs'],
  ['Verteilung', 'Distribution'], ['Gleichmäßig', 'Even'], ['Vorne zuerst', 'Front first'], ['Zusammenführen', 'Merging'], ['Fair abwechselnd', 'Fair round-robin'],
  ['Hinten hat Vorfahrt', 'Back has priority'], ['Bananen fahren geradeaus über die Kreuzung – von links nach rechts und von oben nach unten, ohne sich zu vermischen.', 'Bananas go straight across – left to right and top to bottom, without mixing.'],
  ['Geradeaus durchlassen (mehrere möglich) – alle anderen gehen zur Seite:', 'Let through straight (multiple allowed) – all others go to the side:'],
  ['Kopieren', 'Copy'], ['Arbeitet', 'Working'], ['Keine Bananen', 'No bananas'], ['Ausgang blockiert', 'Output blocked'], ['Deaktiviert', 'Disabled'],
  ['Mit Ausgang verbunden', 'Linked to exit'], ['Kein Ausgang in Reichweite (6 Felder, gleiche Richtung)', 'No exit in range (6 tiles, same direction)'],
  ['Vorne', 'Front'], ['Rechts', 'Right'], ['Links', 'Left'],
  ['Alles geht nach vorne. Erst wenn es dort staut, läuft der Rest zur Seite über.', 'Everything goes forward. Only when it backs up does the rest overflow to the sides.'],
  ['Reihum auf alle aktiven Ausgänge. Ist einer voll, bekommt der nächste die Banane.', 'Round-robin over all active outputs. If one is full, the next one gets the banana.'],
  ['Das Band von hinten geht immer vor – die Seiten füllen nur Lücken.', 'The belt from behind always goes first – the sides only fill gaps.'],
  ['Alle Eingänge kommen reihum dran.', 'All inputs take turns.'], ['Deaktivieren', 'Disable'], ['Aktivieren', 'Enable'],
  ['Minikarte – klicken, um dorthin zu springen', 'Minimap – click to jump there'],
  // Statistik
  ['Fortschritt & Statistik', 'Progress & statistics'], ['Ursprüngliche Menge', 'Original amount'], ['Im Haufen', 'In the pile'], ['In der Fabrik', 'In the factory'],
  ['Im Handbereich', 'In your hands'], ['Abgebaut (entnommen)', 'Mined (taken)'], ['Abbaufortschritt', 'Mining progress'], ['Gesamtfortschritt (verkauft)', 'Overall progress (sold)'],
  ['Einnahmen pro Sekunde', 'Income per second'], ['Entnahme pro Sekunde', 'Mining per second'], ['Verkauf pro Sekunde', 'Sales per second'], ['Geschätzte Restzeit', 'Estimated time left'],
  ['Spielzeit', 'Play time'], ['Umsatz gesamt', 'Total revenue'], ['Ø Wert pro Banane', 'Avg. value per banana'], ['Höchster Kontostand', 'Highest balance'],
  ['Bananen in der Fabrik nach Zustand', 'Bananas in the factory by stage'],
  // Menü
  ['Menü', 'Menu'], ['Code eingeben', 'Enter code'], ['Einlösen', 'Redeem'], ['GELD 5000 · GELD 2 MIO · BANANENREGEN · MILLIONÄR', 'GELD 5000 · GELD 2 MIO · BANANENREGEN · MILLIONÄR'],
  ['z. B. GELD 5000', 'e.g. GELD 5000'], ['Angemeldet als', 'Signed in as'], ['Abmelden', 'Sign out'], ['Offline-Modus (ohne Konto)', 'Offline mode (no account)'], ['Anmelden für Online', 'Sign in for online'],
  ['Demo: Greifarm + Förderband bauen (F8)', 'Demo: build grabber + belt (F8)'], ['🍌 Mega-Fabrik um den Berg bauen (F9)', '🍌 Build mega factory around the mountain (F9)'],
  ['☢ Endausbau: Bananen-Kraftwerk bauen (F10)', '☢ Endgame: build banana power plant (F10)'], ['Jetzt speichern', 'Save now'], ['Spielstand exportieren', 'Export save'],
  ['Spielstand importieren', 'Import save'], ['Neues Spiel starten …', 'Start new game …'], ['Wirklich? Die aktuelle Fabrik wird gelöscht.', 'Really? The current factory will be deleted.'],
  ['Ja, normal', 'Yes, normal'], ['Kreativmodus', 'Creative mode'], ['Abbrechen', 'Cancel'], ['Einstellungen (Grafik, Audio, Steuerung)', 'Settings (graphics, audio, controls)'],
  ['Tutorial neu starten', 'Restart tutorial'], ['Hauptmenü', 'Main menu'], ['Spiel beenden', 'Quit game'], ['Gespeichert.', 'Saved.'],
  ['Der Besitzer der Fabrik speichert automatisch.', 'The factory owner saves automatically.'], ['Online gespeichert', 'Saved online'], ['Automatisch gespeichert', 'Saved automatically'],
  ['Wenn das Spiel geschlossen ist, steht die Fabrik still.', 'While the game is closed, the factory stands still.'],
  // Ende
  ['Der Bananenberg ist verschwunden! 🚀', 'The banana mountain is gone! 🚀'], ['Alle Bananen wurden verkauft – die Welt gehört den Bananen.', 'All bananas have been sold – the world belongs to the bananas.'], ['Alle 3.000.000 Bananen wurden verkauft.', 'All 3,000,000 bananas have been sold.'],
  ['Gesamte Spielzeit', 'Total play time'], ['Gesamter Umsatz', 'Total revenue'], ['Ø Verkaufswert pro Banane', 'Avg. sale value per banana'], ['Gebaute Maschinen', 'Machines built'],
  ['Länge aller Förderbänder', 'Total belt length'], ['Höchste Produktion', 'Peak production'], ['Manuell geschält', 'Peeled by hand'], ['Automatisch verarbeitet', 'Processed automatically'],
  ['Fabrik weiter ansehen', 'Keep looking at the factory'], ['Neues Spiel', 'New game'],
  // Tipps
  ['Verbinde den orangen Ausgangspfeil des Greifarms mit Förderbändern (ziehen!) bis zur Verkaufsstation.', 'Connect the grabber\'s orange output arrow with belts (drag!) to a sales station.'],
  ['Baue eine Schälmaschine in die Linie – geschälte Bananen bringen 3 $ statt 1 $. Eingang = grüne Pfeile.', 'Add a peeler to the line – peeled bananas earn $3 instead of $1. Input = green arrows.'],
  ['Nächster Schritt: Schneidemaschine hinter die Schälmaschine – 6 $ pro Banane!', 'Next step: a slicer after the peeler – $6 per banana!'],
  // Anmeldung / Freunde / Chat
  ['3.000.000 Bananen. Eine Fabrik. Du und deine Freunde.', '3,000,000 bananas. One factory. You and your friends.'], ['Anmelden', 'Sign in'], ['Konto erstellen', 'Create account'],
  ['Spielername', 'Player name'], ['Passwort', 'Password'], ['Passwort wiederholen', 'Repeat password'],
  ['Kein E-Mail nötig. Name: 3–16 Zeichen (Buchstaben, Zahlen, _ und -). Merk dir dein Passwort gut!', 'No e-mail needed. Name: 3–16 characters (letters, digits, _ and -). Remember your password!'],
  ['oder', 'or'], ['Ohne Konto offline spielen', 'Play offline without an account'], ['Mit Konto wird deine Fabrik online gespeichert und Freunde können mitspielen.', 'With an account your factory is saved online and friends can join.'],
  ['Freunde', 'Friends'], ['Bestenliste', 'Leaderboard'], ['Du bist angemeldet als', 'You are signed in as'], ['Hinzufügen', 'Add'], ['Anfragen an dich', 'Requests to you'],
  ['Annehmen', 'Accept'], ['Ablehnen', 'Decline'], ['Deine Freunde', 'Your friends'], ['Noch keine Freunde – füge oben jemanden hinzu!', 'No friends yet – add someone above!'],
  ['Beitreten', 'Join'], ['Gesendete Anfragen', 'Sent requests'], ['wartet …', 'waiting …'], ['Zurückziehen', 'Withdraw'], ['Zurück in meine Fabrik', 'Back to my factory'],
  ['Lade …', 'Loading …'], ['Noch keine Einträge.', 'No entries yet.'], ['Chat', 'Chat'], ['Schreib deinen Mitspielern!', 'Write to your teammates!'],
  ['Die Passwörter sind nicht gleich.', 'The passwords don\'t match.'], ['Einen Moment …', 'One moment …'], ['Anmelden & spielen', 'Sign in & play'], ['Konto erstellen & spielen', 'Create account & play'],
  ['du bist in dieser Fabrik', 'you are in this factory'], ['in seiner Fabrik', 'in their factory'], ['⚠ Verbindung unterbrochen …', '⚠ Connection lost …'], ['Verbinde …', 'Connecting …'],
  ['Deine Fabrik', 'Your factory'], ['z. B. Bananenboss', 'e.g. BananaBoss'], ['Name eines Freundes', 'Friend\'s name'], ['Entfernen', 'Remove'], ['Nachricht …', 'Message …'],
  // Schälbereich
  ['Schälbereich', 'Peeling area'], ['Werkstatt', 'Workshop'], ['Hände', 'hands'], ['Ungeschälte Bananen bringen nur 1 $.', 'Unpeeled bananas only earn $1.'],
  ['Drück E (oder klick hier), um eine Banane zu nehmen.', 'Press E (or click here) to take a banana.'], ['Lauf zum Bananenberg, um eine Banane zu nehmen.', 'Walk to the banana mountain to take a banana.'],
  ['Fertig geschält! Jetzt verkaufen (E).', 'Fully peeled! Now sell (E).'], ['Fertig geschält! Bring sie zur Bananen-Base.', 'Fully peeled! Take it to the Banana Base.'],
  ['Ziehe die Schale nach unten – oder drück C.', 'Pull the peel down – or press C.'], ['Lauf näher an den Bananenberg', 'Walk closer to the banana mountain'], ['Banane nehmen', 'Take banana'],
  ['Zum Berg laufen', 'Walk to the mountain'], ['Lauf zur Bananen-Base, um zu verkaufen', 'Walk to the Banana Base to sell'], ['Zur Base laufen', 'Walk to base'], ['Max', 'Max'],
  ['Schälbereich öffnen', 'Open peeling area'], ['Verkaufen', 'Sell'], ['Greifen', 'Grab'], ['Springen', 'Jump'],
  ['Solarmodul (klein)', 'Solar module (small)'], ['Solarfeld (mittel)', 'Solar field (medium)'], ['Solarpark (groß)', 'Solar park (large)'], ['Sechs Module: liefert 30 kW Strom.', 'Six modules: supplies 30 kW of power.'], ['Nachgeführte Modulreihen: liefert 100 kW Strom.', 'Sun-tracking panel rows: supplies 100 kW of power.'],
  ['Kein Strom – Solarmodul bauen!', 'No power – build a solar module!'], ['Solarmodul', 'Solar module'], ['Ohne Strom läuft keine Maschine! Liefert 2 kW.', 'No machine runs without power! Supplies 2 kW.'], ['Liefert 30 kW Strom, ganz ohne Brennstoff.', 'Supplies 30 kW of power, no fuel needed.'], ['Verbrennt Bananenschalen: 400 kW Strom.', 'Burns banana peels: 400 kW of power.'],
  ['Strom: Solarmodul', 'Power: solar module'], ['Ohne Strom läuft keine Maschine! Spar 15 $ und bau unter „Strom“ ein Solarmodul (+2 kW) direkt neben den Greifarm – dann legt er los.', 'No machine runs without power! Save $15 and build a solar module (+2 kW) under “Power” right next to the grabber – then it gets going.'],
  // Berater, Banner, Franchise, Fakten
  ['Fotomodus: alle Anzeigen ausblenden', 'Photo mode: hide all overlays'], ['Franchise: dauerhafter Bonus aus gewonnenen Partien', 'Franchise: permanent bonus from games you won'],
  ['Neue Phase erreicht!', 'New phase reached!'], ['🔥 Bananen-Hype!', '🔥 Banana hype!'], ['📉 Überangebot', '📉 Oversupply'], ['Verkäufe der Fabrik ×0,75 für 2 Minuten – nicht ärgern, es geht vorbei', 'Factory sales ×0.75 for 2 minutes – don\'t worry, it passes'],
  ['🏆 Geschafft!', '🏆 Done!'], ['Neues Spiel+ bringt dauerhaft mehr Erlös', 'New Game+ gives a permanent revenue bonus'], ['📷 Fotomodus – F2 beendet ihn. Mach einen Screenshot mit deinem Gerät!', '📷 Photo mode – F2 exits. Take a screenshot with your device!'],
  ['⚡ Alles steht still: Ohne Strom läuft keine Maschine. Baue unter „Strom“ ein Solarmodul (15 $).', '⚡ Everything stopped: no machine runs without power. Build a solar module (15 $) under “Power”.'],
  ['🍌 Ein Sammler findet keine Bananen mehr in Reichweite. Wähle ihn aus und versetze ihn näher an den Berg.', '🍌 A collector has no bananas left in range. Select it and move it closer to the mountain.'],
  ['🔬 Du hast genug Geld für deine erste Forschung! Oben auf das Mikroskop klicken – Sammel-Technik macht alle Sammler schneller.', '🔬 You can afford your first research! Click the microscope at the top – collection tech speeds up every collector.'],
  ['🧠 Tipp: Der Manager-Roboter (🤖 oben) rüstet deine Fabrik automatisch auf.', '🧠 Tip: the manager robot (🤖 at the top) upgrades your factory automatically.'],
  ['Wusstest du? Botanisch sind Bananen Beeren – Erdbeeren dagegen nicht.', 'Did you know? Botanically, bananas are berries – strawberries are not.'],
  ['Wusstest du? Die Bananenstaude ist kein Baum, sondern die größte krautige Pflanze der Erde.', 'Did you know? The banana plant is not a tree but the largest herbaceous plant on Earth.'],
  ['Wusstest du? Weltweit werden jedes Jahr über 100 Millionen Tonnen Bananen geerntet.', 'Did you know? Over 100 million tonnes of bananas are harvested worldwide every year.'],
  ['Wusstest du? Fast alle Bananen im Supermarkt gehören zur Sorte Cavendish.', 'Did you know? Almost all supermarket bananas are the Cavendish variety.'],
  ['Wusstest du? Bananen sind ganz leicht radioaktiv – wegen ihres Kaliums. Harmlos!', 'Did you know? Bananas are very slightly radioactive because of their potassium. Harmless!'],
  ['Wusstest du? Bananen wachsen krumm, weil sie dem Licht entgegen nach oben wachsen.', 'Did you know? Bananas grow curved because they grow upward toward the light.'],
  ['Tipp: Ohne Solarmodul läuft keine Maschine. Strom zuerst!', 'Tip: no machine runs without a solar module. Power first!'], ['Tipp: Die Fabrik-Analyse (📊) zeigt dir, wo es stockt.', 'Tip: the factory analysis (📊) shows you where it jams.'], ['Tipp: Mit Strg+C und Strg+V kopierst du ganze Produktionslinien.', 'Tip: Ctrl+C and Ctrl+V copy whole production lines.'],
  ['. Wenn das Spiel geschlossen ist, steht die Fabrik still.', '. While the game is closed, the factory stands still.'], ['Bananen/s verkauft', 'bananas/s sold'], ['/s Einnahmen', '/s income'],
  ['Großanlage: Roh, Geschält oder Geschnitten → Gebacken', 'Large plant: Raw, Peeled or Sliced → Baked'], ['Großanlage: Gebacken bis Schoko → Glasiert', 'Large plant: Baked through Choco → Glazed'], ['Großanlage: Glasiert bis Verpackt → Premium', 'Large plant: Glazed through Packed → Premium'],
  ['Roh / Geschält / Geschnitten → Gebacken', 'Raw / Peeled / Sliced → Baked'], ['Gebacken / Karamell / Schoko → Glasiert', 'Baked / Caramel / Choco → Glazed'], ['Glasiert / Veredelt / Verpackt → Premium', 'Glazed / Refined / Packed → Premium'],
  ['Großanlage: Roh → Gebacken.', 'Large plant: Raw → Baked.'], ['Großanlage: Gebacken → Glasiert.', 'Large plant: Baked → Glazed.'], ['Großanlage: Glasiert → Premium.', 'Large plant: Glazed → Premium.'],
  ['Ersetzt Schäler, Schneider und Backofen. Führe einfach rohe Bananen vom Sammler hinein. Heraus kommen Gebackene – die passen direkt ins Süßwarenwerk.', 'Replaces peeler, cutter and oven. Just feed raw bananas from a collector. Out come baked ones – they fit straight into the sweets works.'],
  ['Ersetzt Karamellisierer, Schoko- und Glasiermaschine. Füttere es mit Gebackenen Bananen (kommen aus dem Bananenwerk oder dem Backofen). Heraus kommen Glasierte – die passen direkt ins Veredelungswerk.', 'Replaces caramelizer, choco and glazing machine. Feed it baked bananas (from the banana works or an oven). Out come glazed ones – they fit straight into the refining works.'],
  ['Ersetzt Veredelung, Verpackung und Premium-Maschine. Füttere es mit Glasierten Bananen (kommen aus dem Süßwarenwerk oder der Glasiermaschine). Heraus kommt direkt Premium – das Wertvollste.', 'Replaces refining, packing and premium machine. Feed it glazed bananas (from the sweets works or a glazing machine). Out comes Premium directly – the most valuable.'],
  ['Plasmawerk', 'Plasma works'], ['Premium → Plasma → Fusions-Kern', 'Premium → plasma → fusion core'], ['Großanlage: Premium → Fusions-Kern. Schaltet auch den Fusionsreaktor frei.', 'Large plant: Premium → fusion core. Also unlocks the fusion reactor.'],
  ['Die Stufe nach dem Veredelungswerk. Füttere es mit Premium-Bananen (kommen aus dem Veredelungswerk). Drinnen werden sie zu Plasma und dann zum Fusions-Bananen-Kern – ganz ohne Katalysator oder Helium. Die Kerne fährst du per Band in den Bananen-Fusionsreaktor: der zahlt sie aus und zündet die Fusion (viel Strom, +50 % Erlös, +25 % Tempo).', 'The step after the refining works. Feed it premium bananas (from the refining works). Inside they become plasma and then a fusion banana core – no catalyst or helium needed. Belt the cores into the banana fusion reactor: it pays them out and ignites fusion (lots of power, +50 % revenue, +25 % speed).'],
  ['Das letzte Glied der Kette: Fahre die Fusions-Kerne aus dem Plasmawerk hier hinein (Eingang mit dem grünen Pfeil). Am Ausgang ein Band zum Bananen-Raumhafen legen – der schießt die Ware ins Weltall. Jeder Kern zündet die Fusion und kommt als leuchtende Sternen-Banane (12.000 $) hinten raus – die kauft nur der Raumhafen. Die Fusion brennt: viel Strom, +50 % Erlös und +25 % Tempo für die ganze Fabrik.', 'The last link of the chain: belt the fusion cores from the plasma works in here (input with the green arrow). Run a belt from the exit to the banana spaceport – it rockets the goods into space. Every core ignites fusion and leaves as a glowing star banana ($12,000) – only the spaceport buys it. Fusion burns: lots of power, +50 % revenue and +25 % speed for the whole factory.'],
  ['Das Kraftwerk der Bananen – verwertet die Fusions-Kerne aus dem Plasmawerk.', 'The banana power plant – uses the fusion cores from the plasma works.'],
  ['an einem der 3 grünen Eingänge – 3 Ausgänge gegenüber', 'at one of the 3 green inputs – 3 outputs opposite'],
  ['So geht’s', 'How to use'], ['Band anschließen', 'Connect belt'], ['nur mittig an der grünen Pfeil-Seite (1 Band breit)', 'only in the middle of the green-arrow side (1 belt wide)'], ['Nimmt an', 'Accepts'], ['Gibt aus', 'Outputs'],
  ['Einlässe', 'Inlets'], ['Haupt: Bodentunnel (grün) · Neben: Trichter (blau)', 'Main: floor tunnel (green) · Side: hopper (blue)'],
  ['Maus-Steuerung (PC)', 'Mouse control (PC)'], ['Figur läuft und schaut zum Mauszeiger; Tab öffnet das Bau-Menü', 'Character walks and looks toward the cursor; Tab opens the build menu'],
  ['Maus (Laufen)', 'Mouse (walking)'], ['Die Figur schaut und läuft zum Mauszeiger – W vor, S zurück, A/D seitwärts', 'The character looks and walks toward the cursor – W forward, S back, A/D sideways'],
  ['Tab', 'Tab'], ['Bau-Menü öffnen/schließen (im Laufen-Modus am PC)', 'Open/close the build menu (walk mode on PC)'],
  ['🖱 Die Figur läuft zum Mauszeiger (W vor, S zurück, A/D seitwärts). Tab öffnet das Bau-Menü.', '🖱 The character walks toward the cursor (W forward, S back, A/D sideways). Tab opens the build menu.'],
  ['Ego-Perspektive (PC)', 'First person (PC)'], ['Klick ins Spiel fängt die Maus ein; F3 wechselt', 'Click into the game to capture the mouse; F3 switches'],
  ['Klick ins Spiel', 'Click into the game'], ['Fängt die Maus ein: Blick mit der Maus (Ego-Perspektive), Fadenkreuz in der Mitte; Esc gibt sie frei', 'Captures the mouse: look with the mouse (first person), crosshair in the middle; Esc releases it'], ['Ego-Perspektive / Dritte Person wechseln', 'Switch first person / third person'],
  ['Klicke ins Spiel, um die Maus zu steuern', 'Click into the game to control with the mouse'], ['Esc gibt die Maus frei · Tab Bau-Menü · F3 Dritte Person', 'Esc releases the mouse · Tab build menu · F3 third person'],
  ['👁 Ego-Perspektive', '👁 First person'], ['🧍 Dritte Person', '🧍 Third person'],
  ['👁 Klicke ins Spiel, dann steuerst du mit der Maus. W/A/S/D laufen, Tab = Bau-Menü, Esc gibt die Maus frei, F3 = Dritte Person.', '👁 Click into the game to control with the mouse. W/A/S/D walk, Tab = build menu, Esc releases the mouse, F3 = third person.'],
  ['Ego-Perspektive', 'First person'], ['Ich-Sicht: PC = Klick fängt die Maus ein (F3 wechselt), Handy = Wischen zum Umschauen', 'First person: PC = click captures the mouse (F3 switches), phone = swipe to look around'],
  ['👁 Ich-Perspektive: Joystick links zum Laufen, Wischen zum Umschauen. Umschalten in den Einstellungen.', '👁 First person: joystick on the left to walk, swipe to look around. Switch in the settings.'],
  // Nebenprodukte
  ['Bananenchips', 'Banana chips'], ['Chips', 'Chips'], ['Bananen-Smoothie', 'Banana smoothie'], ['Smoothie', 'Smoothie'], ['Smoothie-Mixer', 'Smoothie mixer'], ['Chips-Fritteuse', 'Chip fryer'],
  ['Geschält → Smoothie (schnelles Geld)', 'Peeled → Smoothie (quick cash)'], ['Geschnitten → Chips (schnelles Geld)', 'Sliced → Chips (quick cash)'],
  // Karten & Szenarien
  ['Karte', 'Map'], ['Szenario', 'Scenario'], ['Frei spielen', 'Free play'], ['Kein Zeitlimit – spiele in deinem Tempo.', 'No time limit – play at your own pace.'], ['Neues Spiel: Karte & Szenario', 'New game: map & scenario'], ['Start', 'Start'], ['Kreativ', 'Creative'],
  ['Bananenberg', 'Banana mountain'], ['Ein großer Kegel in der Mitte – der Klassiker.', 'One big cone in the middle – the classic.'], ['Zwillingshügel', 'Twin hills'], ['Zwei Hügel nebeneinander: mehr Platz für lange Linien.', 'Two hills side by side: more room for long lines.'],
  ['Vulkankrater', 'Volcano crater'], ['Ein Ring mit leerem Krater in der Mitte.', 'A ring with an empty crater in the middle.'], ['Bergkamm', 'Mountain ridge'], ['Ein langer, schmaler Rücken quer durch die Halle.', 'A long, narrow ridge across the yard.'],
  ['Sprint', 'Sprint'], ['Verkaufe 20.000 Bananen in 30 Minuten.', 'Sell 20,000 bananas in 30 minutes.'], ['Schnell reich', 'Get rich quick'], ['Verdiene 5 Mio. $ in 40 Minuten.', 'Earn $5M in 40 minutes.'], ['Stromnetz', 'Power grid'], ['Baue in 25 Minuten ein Stromnetz mit 300 kW – ohne Mangel.', 'Build a 300 kW power grid in 25 minutes – with no shortage.'],
  ['🎯 Szenario geschafft!', '🎯 Scenario complete!'], ['⏱ Szenario gescheitert – die Zeit ist abgelaufen. Du kannst trotzdem weiterspielen.', '⏱ Scenario failed – time is up. You can keep playing.'],
  // Analyse
  ['Fabrik-Analyse', 'Factory analysis'], ['Fabrik-Analyse: wo stockt es?', 'Factory analysis: where does it jam?'], ['Auf einen Blick', 'At a glance'], ['Sammler', 'Collectors'], ['Hier stockt es', 'Where it jams'], ['Ein Klick springt zum Gebäude.', 'Click to jump to the building.'], ['Nichts blockiert – alles läuft rund.', 'Nothing blocked – everything runs smoothly.'], ['Der Strom reicht.', 'Power is sufficient.'], ['Keine Bananen mehr in Reichweite', 'No bananas left in range'],
  ['Strommangel! Alle Maschinen laufen nur mit', 'Power shortage! All machines only run at'],
  // Strom & Markt
  ['Akku', 'Battery'],
  ['Eingeschaltet – ausschalten', 'On – switch off'],
  ['Ausgeschaltet – einschalten', 'Off – switch on'],
  ['Strom', 'Power'], ['Solarfeld', 'Solar field'], ['Liefert 12 kW Strom, ganz ohne Brennstoff.', 'Supplies 12 kW of power, no fuel needed.'], ['Schalen-Kraftwerk', 'Peel power plant'], ['Verbrennt Bananenschalen: 150 kW Strom.', 'Burns banana peels: 150 kW of power.'],
  ['Das Kraftwerk der Bananen: macht aus jeder Banane sofort ein Premium-Produkt, schickt es über den Ausgang weiter (am besten zum Raumhafen) und liefert 300 kW Strom.', 'The banana power plant: turns every banana straight into a premium product, sends it out of its exit (best to the spaceport) and supplies 300 kW of power.'],
  ['Strom: Verbrauch / Erzeugung – bei Mangel arbeiten alle Maschinen langsamer', 'Power: use / supply – when short, all machines slow down'], ['Marktpreis: schwankt, alle Verkäufe zählen mit diesem Faktor', 'Market price: fluctuates, every sale is multiplied by it'], ['Strombedarf', 'Power use'], ['Stromerzeugung', 'Power generation'],
  // Forschung
  ['Forschung', 'Research'], ['Erforschen', 'Research'], ['Sammel-Technik', 'Collection tech'], ['Alle Sammler arbeiten schneller.', 'All collectors work faster.'], ['Verarbeitungs-Technik', 'Processing tech'], ['Alle Produktionsmaschinen arbeiten schneller.', 'All production machines work faster.'], ['Marktforschung', 'Market research'], ['Alle Bananen bringen mehr Geld.', 'Every banana earns more money.'], ['Jetzt', 'Now'], ['Nächste Stufe', 'Next level'], ['Forschung abgeschlossen!', 'Research complete!'], ['Forschung gilt für die ganze Fabrik und bleibt im Spielstand.', 'Research applies to the whole factory and stays in the save.'],
  // Roboter
  ['Roboter-Zentrale', 'Robot center'], ['Helfer-Drohnen', 'Helper drones'], ['Fliegen selbstständig zum Berg, schälen im Flug und verkaufen an der Base (4 $ pro Banane).', 'Fly to the mountain on their own, peel in flight and sell at the base ($4 per banana).'],
  ['Tempo', 'Speed'], ['Korb', 'Basket'], ['Manager-Roboter', 'Manager robot'],
  ['Rüstet alle 2 Sekunden das günstigste arbeitende Gebäude (Sammler und Maschinen) auf – höchstens 30 % deines Geldes.', 'Every 2 seconds upgrades the cheapest working building (collectors and machines) – at most 30% of your money.'],
  ['Die Roboter gehören allen – bezahlt wird aus der gemeinsamen Kasse.', 'The robots belong to everyone – paid from the shared funds.'], ['Nicht genug Geld.', 'Not enough money.'],
  ['Neue Drohne startet!', 'New drone takes off!'], ['Maximum erreicht', 'Maximum reached'], ['Drohnen fliegen schneller!', 'Drones fly faster!'], ['Tempo: max', 'Speed: max'],
  ['Größere Greifkörbe!', 'Bigger baskets!'], ['Korb: max', 'Basket: max'], ['Eingeschaltet – ausschalten', 'On – switch off'], ['Ausgeschaltet – einschalten', 'Off – switch on'],
  ['Der Manager-Roboter übernimmt die Aufrüstung!', 'The manager robot takes over upgrading!'], ['Drohne kaufen', 'Buy drone'], ['Schneller', 'Faster'], ['Größerer Korb', 'Bigger basket'], ['Manager kaufen', 'Buy manager'],
  ['Verkauft', 'Sold'],
  // Mehrspieler
  ['Mehrspieler', 'Multiplayer'], ['Rangliste', 'Ranking'], ['Spieler', 'Player'], ['Von Hand', 'By hand'], ['Gebaut', 'Built'],
  ['Punkte = von Hand verdientes Geld + 5 je gebautem Teil. Die Fabrik gehört allen zusammen.', 'Points = money earned by hand + 5 per part built. The factory belongs to everyone.'],
  ['Mehrspieler im Browser geht nur auf der', 'Browser multiplayer only works on the'], ['claude.ai-Seite', 'claude.ai page'], ['des Spiels, wenn du dort angemeldet bist.', 'of the game, when you are signed in there.'],
  ['In der APK oder in der heruntergeladenen Datei spielst du allein.', 'In the APK or the downloaded file you play alone.'], ['Dein Name', 'Your name'], ['Speichern', 'Save'],
  ['Deine Fabrik ist', 'Your factory is'], ['offen', 'open'], ['. Freunde sehen sie unter „Offene Fabriken“, wenn sie diese Seite öffnen.', '. Friends see it under "Open factories" when they open this page.'],
  ['Du spielst in der Fabrik von', 'You are playing in the factory of'], ['Einladungscode', 'Invite code'], ['Kopieren', 'Copy'], ['Kopiert ✓', 'Copied ✓'],
  ['Verbindung unterbrochen – es wird automatisch neu verbunden …', 'Connection lost – reconnecting automatically …'], ['Fabrik öffentlich öffnen', 'Open factory publicly'],
  ['Private Partie (nur mit Code)', 'Private game (code only)'], ['Offene Fabriken', 'Open factories'], ['Gerade ist keine andere Fabrik offen. Wenn ein Freund seine Fabrik öffnet, erscheint sie hier.', 'No other factory is open right now. When a friend opens theirs, it shows up here.'],
  ['So spielen deine Freunde mit: Teile diese Seite über „Teilen“ mit ihnen. Sie öffnen sie, klicken auf „Mehrspieler“ und treten deiner Fabrik bei. Geht der Gastgeber, übernimmt automatisch ein Mitspieler – die Fabrik läuft weiter. Wer die Seite neu lädt, kommt von selbst zurück.', 'How friends join: share this page with them via "Share". They open it, click "Multiplayer" and join your factory. If the host leaves, another player takes over automatically – the factory keeps running. Anyone who reloads the page comes back on their own.'],
  ['Spieler (weg)', 'Player (gone)'], ['Privat: nur wer den Code hat, kann beitreten.', 'Private: only people with the code can join.'], ['Öffentlich: steht auch unter „Offene Fabriken“.', 'Public: also listed under "Open factories".'],
  ['Fabrik schließen (allein weiterspielen)', 'Close factory (continue alone)'], ['Verlassen – zurück in meine Fabrik', 'Leave – back to my factory'], ['Name', 'Name'], ['Einladungscode, z. B. K7MQ2', 'Invite code, e.g. K7MQ2'],
  // Einstellungen
  ['Einstellungen', 'Settings'], ['Läuft es ruckelig? Qualität „Niedrig“ wählen oder die Auflösung senken.', 'Stuttering? Choose quality "Low" or lower the resolution.'],
  ['Die Musik wird live im Browser erzeugt. Sie startet nach dem ersten Klick.', 'The music is generated live in the browser. It starts after the first click.'], ['Tasten', 'Keys'],
  ['– zwischen Laufen und Bau-Ansicht wechseln', '– switch between walk and build view'], ['Laufen:', 'Walk:'], ['Bau-Ansicht:', 'Build view:'],
  ['WASD bewegen · Shift rennen · Leertaste springen · E Banane greifen / verkaufen · C schälen · Maus ziehen = umsehen', 'WASD move · Shift run · Space jump · E grab / sell banana · C peel · drag mouse = look around'],
  ['Maus ziehen = verschieben · rechte Maus = drehen · Mausrad = zoomen · WASD/Q/E', 'Drag = pan · right mouse = rotate · wheel = zoom · WASD/Q/E'], ['drehen ·', 'rotate ·'], ['Förderband ·', 'belt ·'], ['Abriss ·', 'demolish ·'],
  ['abbrechen ·', 'cancel ·'], ['verbessern ·', 'upgrade ·'], ['abreißen', 'demolish'], ['mehrere auswählen ·', 'select multiple ·'],
  ['Handy/Tablet: Joystick links unten, Knöpfe rechts; zwei Finger zoomen & drehen', 'Phone/tablet: joystick bottom left, buttons right; two fingers zoom & rotate'],
  ['Alle Einstellungen zurücksetzen', 'Reset all settings'], ['Wirklich alles zurücksetzen?', 'Really reset everything?'], ['Ja', 'Yes'], ['Nein', 'No'], ['Grafik', 'Graphics'], ['Audio', 'Audio'],
  ['Spiel', 'Game'], ['Wie Qualität', 'Like quality'], ['An', 'On'], ['Aus', 'Off'], ['Bau-Ansicht', 'Build view'], ['Qualität', 'Quality'], ['Schatten', 'Shadows'],
  ['Plastische Schatten (AO)', 'Ambient occlusion (AO)'], ['Auflösung', 'Resolution'], ['Sichtweite (Details)', 'Detail distance'], ['Sichtfeld', 'Field of view'], ['Bildrate begrenzen', 'Limit frame rate'],
  ['Automatische Qualität', 'Automatic quality'], ['senkt die Grafik, wenn es ruckelt', 'lowers graphics when it stutters'], ['Effekte', 'Effects'], ['Dampf, Funken, kullernde Bananen', 'Steam, sparks, rolling bananas'],
  ['Vollbild', 'Fullscreen'], ['auch mit F11', 'also with F11'], ['Tag und Nacht', 'Day and night'], ['ein Tag dauert 10 Minuten, nachts gehen die Hallenlampen an', 'a day lasts 10 minutes, the hall lights switch on at night'],
  ['FPS anzeigen', 'Show FPS'], ['Gesamtlautstärke', 'Master volume'], ['Musik', 'Music'], ['Musik-Lautstärke', 'Music volume'], ['Maus-Empfindlichkeit', 'Mouse sensitivity'],
  ['Kamera folgt beim Laufen', 'Camera follows while walking'], ['schwenkt automatisch hinter die Figur', 'swings behind the character automatically'], ['Kamera oben/unten umkehren', 'Invert camera up/down'],
  ['Immer rennen', 'Always run'], ['Shift zum Gehen', 'Shift to walk'], ['Ansicht beim Start', 'View at start'], ['Tipps anzeigen', 'Show tips'], ['Sprache', 'Language'],
  ['Niedrig', 'Low'], ['Mittel', 'Medium'], ['Hoch', 'High'], ['Ultra', 'Ultra'],
  // Hauptmenü
  ['Fabrik-Simulator · 3.000.000 Bananen', 'Factory simulator · 3,000,000 bananas'], ['Dein Spielstand', 'Your save'], ['Kreativmodus (alles frei, Geld-Codes)', 'Creative mode (everything unlocked, money codes)'],
  ['Den alten Spielstand löschen?', 'Delete the old save?'], ['Beenden', 'Quit'], ['Weiterspielen', 'Continue'], ['Spiel starten', 'Start game'],
  ['Steam nicht verbunden – Erfolge werden nicht übertragen', 'Steam not connected – achievements are not reported'], ['Statistik', 'Statistics'], ['Kreativ', 'Creative'],
  ['Kontostand', 'Balance'], ['Verbleibende Bananen im Haufen', 'Bananas left in the pile'], ['Gesamtfortschritt (verkaufte Bananen)', 'Overall progress (bananas sold)'],
  ['Entnommene Bananen pro Sekunde', 'Bananas mined per second'], ['Ansicht wechseln (V)', 'Switch view (V)'], ['Roboter-Zentrale (Drohnen & Manager)', 'Robot center (drones & manager)'],
  ['Steuerung & Hilfe (H)', 'Controls & help (H)'], ['Der Bananenberg wird aufgeschüttet …', 'Piling up the banana mountain …'], ['📱↻ Dreh dein Gerät quer', '📱↻ Turn your device sideways'],
  ['So siehst du viel mehr von deiner Fabrik. (Antippen zum Schließen)', 'You\'ll see much more of your factory. (Tap to close)'], ['Pausiert', 'Paused'], ['P oder Klick zum Weiterspielen', 'P or click to continue'],
  ['Überspringen', 'Skip'], ['Bergungskiste:', 'Salvage crate:'], ['Freunde', 'Friends'],
  // Meldungen
  ['Spielstand geladen – die Fabrik läuft genau dort weiter.', 'Save loaded – the factory continues right where it was.'], ['Spielstand konnte nicht geladen werden – neues Spiel.', 'Save could not be loaded – new game.'],
  ['Dein Offline-Spielstand wurde in dein Konto übernommen.', 'Your offline save was moved into your account.'], ['Deine eigene Fabrik wurde angelegt!', 'Your own factory has been created!'],
  ['Im Mehrspieler läuft die Fabrik für alle weiter.', 'In multiplayer the factory keeps running for everyone.'], ['Tutorial geschafft! Jetzt gehört die Fabrik dir – schau dir die Aufgaben an (Pokal oben).', 'Tutorial complete! The factory is yours now – check out the goals (trophy at the top).'],
  ['Du darfst auf dieser Seite keine Partie eröffnen (Bearbeiten-Rechte nötig).', 'You can\'t open a game on this page (edit rights needed).'], ['Deine Fabrik ist offen – Freunde können jetzt beitreten!', 'Your factory is open – friends can join now!'],
  ['Diese Partie gibt es nicht (mehr) – zurück in deine Fabrik.', 'This game doesn\'t exist (anymore) – back to your factory.'], ['Der Code hat 5 Zeichen, z. B. K7MQ2.', 'The code has 5 characters, e.g. K7MQ2.'], ['Gastgeber', 'Host'],
  ['Der Gastgeber ist gegangen – du führst die Fabrik jetzt weiter!', 'The host left – you are running the factory now!'], ['Nur in deiner eigenen Fabrik möglich.', 'Only possible in your own factory.'],
  ['Spielstand importiert.', 'Save imported.'], ['Das gibt es nur im Kreativmodus (Hauptmenü → Neues Spiel → Kreativmodus).', 'Only available in creative mode (main menu → new game → creative mode).'],
  ['Ein neues Spiel geht nur in deiner eigenen Fabrik.', 'A new game is only possible in your own factory.'], ['Kreativmodus: Geld-Codes, F8, F9 und F10 sind freigeschaltet.', 'Creative mode: money codes, F8, F9 and F10 are unlocked.'],
  ['Neues Spiel: 3.000.000 Bananen warten auf dich!', 'New game: 3,000,000 bananas are waiting for you!'], ['Ruckelt es? Plastische Schatten (AO) wurden ausgeschaltet.', 'Stuttering? Ambient occlusion was switched off.'],
  ['Auflösung automatisch gesenkt, damit es flüssig läuft.', 'Resolution lowered automatically to keep it smooth.'], ['Drehen nicht möglich – kein Platz.', 'Can\'t rotate – no space.'], ['Schon auf dem höchsten Level.', 'Already at the highest level.'],
  ['Kein freier Platz für die Demo-Linie gefunden.', 'No free space found for the demo line.'], ['Demo gebaut: Greifarm greift Bananen, das Förderband bringt sie zur Base und verkauft sie!', 'Demo built: the grabber takes bananas, the belt carries them to the base and sells them!'],
  ['Nichts zum Rückgängigmachen.', 'Nothing to undo.'], ['Rückgängig gemacht – Geld erstattet.', 'Undone – money refunded.'], ['Bitte einen Code eingeben.', 'Please enter a code.'],
  ['Codes gehen nur in deiner eigenen Fabrik.', 'Codes only work in your own factory.'], ['Geld-Codes gibt es nur im Kreativmodus.', 'Money codes are only available in creative mode.'], ['Unbekannter Code. Beispiel: GELD 5000', 'Unknown code. Example: GELD 5000'],
  ['Bergungskiste wird verkauft.', 'Selling the salvage crate.'], ['Schon fertig geschält – bring sie zur Base!', 'Already peeled – take it to the base!'], ['Du hältst keine Banane – nimm eine am Berg (E).', 'You\'re not holding a banana – take one at the mountain (E).'],
  ['Bring die Bananen zur Bananen-Base – nur dort kannst du verkaufen.', 'Take the bananas to the Banana Base – you can only sell there.'], ['Deine Hände sind voll – erst schälen!', 'Your hands are full – peel first!'],
  ['Keine Bananen mehr im Berg.', 'No bananas left in the mountain.'], ['Geh näher an den Bananenberg, um eine Banane zu nehmen.', 'Go closer to the banana mountain to take a banana.'], ['Zu weit weg – lauf näher an den Berg.', 'Too far away – walk closer to the mountain.'],
  ['Nicht genug Geld für alle Felder – es wird gebaut, so weit das Geld reicht.', 'Not enough money for all tiles – building as far as the money goes.'], ['Zu wenig Geld für Förderbänder.', 'Not enough money for belts.'],
  ['Hier ist kein Platz (Bananen oder Gebäude im Weg).', 'No space here (bananas or buildings in the way).'], ['Hier ist kein Platz.', 'No space here.'], ['Einfügen nicht möglich (Platz oder Geld).', 'Can\'t paste (space or money).'],
  ['(zu wenig Geld)', '(not enough money)'], ['(kein Platz)', '(no space)'], ['Bananen', 'bananas'], ['Felder', 'tiles'],
  // Tutorial
  ['Willkommen in Banana Mountain!', 'Welcome to Banana Mountain!'], ['Vor dir liegt ein Berg aus 3.000.000 Bananen. Lauf mit dem Joystick unten links zum Berg – der gelbe Pfeil zeigt dir den Weg.', 'In front of you lies a mountain of 3,000,000 bananas. Walk to it with the joystick at the bottom left – the yellow arrow shows the way.'],
  ['Vor dir liegt ein Berg aus 3.000.000 Bananen. Lauf mit W A S D zum Berg – der gelbe Pfeil zeigt dir den Weg.', 'In front of you lies a mountain of 3,000,000 bananas. Walk to it with W A S D – the yellow arrow shows the way.'],
  ['Nimm eine Banane', 'Take a banana'], ['Tippe auf „Greifen“, um eine Banane vom Berg zu nehmen.', 'Tap "Grab" to take a banana from the mountain.'], ['Drück E, um eine Banane vom Berg zu nehmen.', 'Press E to take a banana from the mountain.'],
  ['Schäl die Banane', 'Peel the banana'], ['Tippe 3× auf „Schälen“ – oder zieh im Schälbereich links die Schale nach unten.', 'Tap "Peel" 3× – or pull the peel down in the peeling area.'],
  ['Drück 3× C – oder zieh im Schälbereich links die Schale mit der Maus nach unten.', 'Press C 3× – or drag the peel down with the mouse in the peeling area.'], ['Ab zur Bananen-Base', 'Off to the Banana Base'],
  ['Geschält ist sie 3 $ wert statt 1 $. Bring sie zur Bananen-Base – dem Haus mit dem gelben Dach.', 'Peeled it\'s worth $3 instead of $1. Take it to the Banana Base – the house with the yellow roof.'],
  ['Verkaufen!', 'Sell!'], ['Tippe auf „Verkaufen“.', 'Tap "Sell".'], ['Drück E (oder „Verkaufen“ im Schälbereich).', 'Press E (or "Sell" in the peeling area).'], ['Spar auf deinen ersten Greifarm', 'Save up for your first grabber'],
  ['Super, dein erstes Geld! Hol mehr Bananen, schäl sie und verkauf sie. Bei 50 $ kannst du einen Greifarm kaufen, der für dich arbeitet. Tipp: In der „Werkstatt“ im Schälbereich gibt es Upgrades für deine Hände.', 'Great, your first money! Get more bananas, peel and sell them. At $50 you can buy a grabber arm that works for you. Tip: the "Workshop" in the peeling area has upgrades for your hands.'],
  ['Bau einen Greifarm', 'Build a grabber arm'], ['Wechsle oben rechts in die „Bau-Ansicht“ (Taste V).', 'Switch to "Build view" at the top right (key V).'],
  ['Unten auf „Sammeln“ → „Kleiner Greifarm“ und setz ihn an den Rand des Berges. Der gelbe Kreis zeigt, wie weit er greifen kann.', 'At the bottom: "Collect" → "Small grabber" and place it at the edge of the mountain. The yellow circle shows how far it reaches.'],
  ['Förderband zur Base', 'Belt to the base'], ['Der Greifarm legt Bananen am orangen Ausgang ab. Wähl „Förderbänder“ und zieh ein Band vom Ausgang bis an die Bananen-Base – dort wird automatisch verkauft.', 'The grabber drops bananas at the orange output. Choose "Belts" and drag a belt from the output to the Banana Base – it sells automatically there.'],
  ['Deine erste Maschine', 'Your first machine'], ['Deine Fabrik läuft! Mit 100 $ kannst du eine Schälmaschine („Produktion“) in die Linie bauen: Band rein bei den grünen Pfeilen, raus beim orangen. Geschälte Bananen bringen 3 $.', 'Your factory is running! With $100 you can add a peeler ("Production") to the line: belt in at the green arrows, out at the orange one. Peeled bananas earn $3.'],
  ['Tutorial', 'Tutorial'], ['Schritt', 'Step'], ['von', 'of'],
  // Spielwerte: Zustände, Gebäude, Bänder, Hand-Upgrades, Phasen, Aufgaben
  ['Rohe Banane', 'Raw banana'], ['Roh', 'Raw'], ['Geschälte Banane', 'Peeled banana'], ['Geschält', 'Peeled'], ['Geschnittene Banane', 'Sliced banana'], ['Geschnitten', 'Sliced'],
  ['Gebackene Banane', 'Baked banana'], ['Gebacken', 'Baked'], ['Karamellisierte Banane', 'Caramelised banana'], ['Karamell', 'Caramel'], ['Schokolierte Banane', 'Chocolate banana'], ['Schoko', 'Choco'],
  ['Glasierte Banane', 'Glazed banana'], ['Glasiert', 'Glazed'], ['Veredelte Banane', 'Refined banana'], ['Veredelt', 'Refined'], ['Verpackte Banane', 'Packed banana'], ['Verpackt', 'Packed'],
  ['Premium-Bananenprodukt', 'Premium banana product'], ['Premium', 'Premium'], ['Karamellisiert', 'Caramelised'], ['Schokoliert', 'Chocolated'],
  ['Kleiner Greifarm', 'Small grabber'], ['Greift Bananen aus dem Haufen.', 'Grabs bananas from the pile.'], ['Doppelgreifarm', 'Double grabber'], ['Zwei Arme, doppelt so fleißig.', 'Two arms, twice as busy.'],
  ['Bananensauger', 'Banana vacuum'], ['Saugt Bananen durch einen Schlauch.', 'Sucks bananas through a hose.'], ['Sammelroboter', 'Collector robot'], ['Ein Roboter mit vier Greifern.', 'A robot with four grippers.'],
  ['Industrieller Bagger', 'Industrial excavator'], ['Schaufelt ganze Ladungen.', 'Shovels whole loads.'], ['Mega-Sammler', 'Mega collector'], ['Ein riesiges Schaufelrad.', 'A giant bucket wheel.'],
  ['Saugturm', 'Suction tower'], ['Ein hoher Turm mit schwenkbarem Saugrüssel.', 'A tall tower with a swivelling suction trunk.'], ['Portalkran', 'Gantry crane'],
  ['Riesiger Kran: die Laufkatze greift ganze Ladungen aus dem Berg.', 'Huge crane: the trolley grabs whole loads from the mountain.'], ['Schaufelradbagger', 'Bucket-wheel excavator'],
  ['Das größte Fahrzeug der Welt: Schaufelrad am Ausleger, frisst sich durch den Berg.', 'The world\'s largest vehicle: a bucket wheel on a boom, eating its way through the mountain.'],
  ['Schälmaschine', 'Peeler'], ['Schneidemaschine', 'Slicer'], ['Backofen', 'Oven'], ['Karamellisierer', 'Caramelizer'], ['Schokoladenmaschine', 'Chocolate machine'], ['Glasiermaschine', 'Glazing machine'],
  ['Veredelungsmaschine', 'Refining machine'], ['Verpackungsmaschine', 'Packing machine'], ['Premium-Produktionsmaschine', 'Premium production machine'], ['Bananenwerk', 'Banana works'],
  ['Süßwarenwerk', 'Confectionery works'], ['Veredelungswerk', 'Refinery works'], ['Bananen-Fusionsreaktor', 'Banana fusion reactor'],
  ['Das Kraftwerk der Bananen: macht aus jeder Banane sofort ein Premium-Produkt.', 'The banana power plant: turns every banana straight into a premium product.'],
  ['Bananen-Base', 'Banana Base'], ['Deine Base: Hier verkaufst du Bananen aus deinen Händen. Förderbänder können von allen Seiten anliefern (20/s).', 'Your base: sell bananas from your hands here. Belts can deliver from any side (20/s).'],
  ['Standard-Verkauf', 'Sales stand'], ['Verkauft 10 Bananen/s. Nimmt von allen Seiten an.', 'Sells 10 bananas/s. Accepts from all sides.'], ['Großhandel', 'Wholesale'], ['Verkauft 50 Bananen/s.', 'Sells 50 bananas/s.'],
  ['Exportzentrum', 'Export center'], ['Verkauft 250 Bananen/s.', 'Sells 250 bananas/s.'], ['Globales Vertriebszentrum', 'Global distribution center'], ['Verkauft 1.000 Bananen/s.', 'Sells 1,000 bananas/s.'],
  ['Bananen-Raumhafen', 'Banana spaceport'], ['Schießt Bananen per Rakete ins Weltall (5.000/s) – ohne LKW und Straße. Ideal hinter dem Bananen-Fusionsreaktor.', 'Rockets bananas into space (5,000/s) – no trucks or road. Ideal behind the Banana Fusion Reactor.'],
  ['Kleiner Zwischenspeicher (50).', 'Small buffer (50).'], ['Großes Lager (1.000).', 'Large storage (1,000).'], ['Bananensilo', 'Banana silo'], ['Riesiges Silo (20.000).', 'Huge silo (20,000).'],
  ['Förderbandteiler', 'Splitter'], ['Teilt ein Band auf vorne, rechts und links – gleichmäßig oder mit Vorfahrt. Auch direkt auf ein Band setzbar.', 'Splits a belt to front, right and left – evenly or with priority. Can be placed directly on a belt.'],
  ['Förderbandverbinder', 'Merger'], ['Führt bis zu drei Bänder fair zu einem zusammen.', 'Fairly merges up to three belts into one.'], ['Filter', 'Filter'],
  ['Gewählte Zustände gehen geradeaus, alle anderen zur Seite.', 'Selected stages go straight, all others to the side.'], ['Kreuzung', 'Crossing'], ['Zwei Bänder kreuzen sich, ohne sich zu vermischen.', 'Two belts cross without mixing.'],
  ['Tunnel-Eingang', 'Tunnel entrance'], ['Unterirdisches Band – verbindet sich mit dem nächsten Ausgang (max. 6 Felder).', 'Underground belt – connects to the next exit (max. 6 tiles).'], ['Tunnel-Ausgang', 'Tunnel exit'], ['Ende eines unterirdischen Bandes.', 'End of an underground belt.'],
  ['Standard', 'Standard'], ['Schnell', 'Fast'], ['Turbo', 'Turbo'], ['Industriell', 'Industrial'], ['Hyper', 'Hyper'], ['Quanten', 'Quantum'], ['Sternen-Banane', 'Star banana'], ['Plasma', 'Plasma'], ['Warp', 'Warp'], ['Gravitron', 'Gravitron'], ['Singularität', 'Singularity'],
  ['Geschickte Finger', 'Nimble fingers'], ['Du musst weniger weit ziehen, um einen Streifen abzuschälen.', 'You need to pull less to peel off a strip.'], ['Profi-Schältechnik', 'Pro peeling technique'],
  ['Ein Zug schält 2 Streifen – auf der höchsten Stufe alle 3.', 'One pull peels 2 strips – all 3 at the highest level.'], ['Mehr Hände', 'More hands'], ['Du hältst eine Banane mehr. Alle werden gleichzeitig geschält.', 'You hold one more banana. All are peeled at once.'],
  ['Bananenzange', 'Banana tongs'], ['Ein Klick auf den Berg füllt alle freien Hände.', 'One click on the mountain fills all free hands.'], ['Verkaufskorb', 'Sales basket'],
  ['An einer Verkaufsstation werden geschälte Bananen automatisch verkauft – du musst nur hinlaufen.', 'Peeled bananas are sold automatically at a sales station – just walk there.'], ['Nachschub-Rutsche', 'Supply chute'],
  ['Leere Hände werden automatisch aus dem Berg gefüllt.', 'Empty hands are refilled from the mountain automatically.'], ['Schäl-Lehrling', 'Peeling apprentice'], ['Ein Helfer schält automatisch Streifen ab.', 'A helper peels strips automatically.'],
  ['Phase 1 – Handarbeit', 'Phase 1 – Manual labour'], ['Phase 2 – Erste Automatisierung', 'Phase 2 – First automation'], ['Phase 3 – Kleine Fabrik', 'Phase 3 – Small factory'],
  ['Phase 4 – Industrielle Fabrik', 'Phase 4 – Industrial factory'], ['Phase 5 – Megafabrik', 'Phase 5 – Mega factory'], ['Phase 6 – Geschafft!', 'Phase 6 – Done!'],
  ['Erster Verkauf', 'First sale'], ['Verkaufe deine erste Banane.', 'Sell your first banana.'], ['Schälprofi', 'Peeling pro'], ['Verkaufe 25 von Hand geschälte Bananen.', 'Sell 25 hand-peeled bananas.'],
  ['Helfende Hand', 'Helping hand'], ['Baue deine erste Sammelmaschine.', 'Build your first collector.'], ['Die Fabrik läuft', 'The factory is running'], ['Lass die Fabrik eine Banane verkaufen.', 'Let the factory sell a banana.'],
  ['Maschinenbauer', 'Machine builder'], ['Baue deine erste Produktionsmaschine.', 'Build your first production machine.'], ['Bandwurm', 'Tapeworm'], ['Verlege 25 Förderbänder.', 'Lay 25 belts.'],
  ['Tausendsassa', 'Jack of all trades'], ['Verkaufe 1.000 Bananen.', 'Sell 1,000 bananas.'], ['Aus dem Ofen', 'Fresh from the oven'], ['Verkaufe eine gebackene Banane.', 'Sell a baked banana.'],
  ['Verkehrsplaner', 'Traffic planner'], ['Baue einen Teiler, Verbinder, Filter oder eine Kreuzung.', 'Build a splitter, merger, filter or crossing.'], ['Aufgerüstet', 'Upgraded'], ['Rüste Gebäude insgesamt 10-mal auf.', 'Upgrade buildings 10 times in total.'],
  ['Sammelleidenschaft', 'Collector\'s passion'], ['Besitze 5 Sammelmaschinen.', 'Own 5 collectors.'], ['Geldmaschine', 'Money machine'], ['Erreiche 100 $ pro Sekunde.', 'Reach $100 per second.'],
  ['Schokoladenseite', 'Sweet side'], ['Verkaufe eine schokolierte Banane.', 'Sell a chocolate banana.'], ['Zehntausend', 'Ten thousand'], ['Verkaufe 10.000 Bananen.', 'Sell 10,000 bananas.'],
  ['Großbaustelle', 'Mega site'], ['Besitze 40 Gebäude.', 'Own 40 buildings.'], ['Verkaufe eine veredelte Banane.', 'Sell a refined banana.'], ['Goldesel', 'Golden goose'], ['Erreiche 1.000 $ pro Sekunde.', 'Reach $1,000 per second.'],
  ['Premium!', 'Premium!'], ['Verkaufe ein Premium-Bananenprodukt.', 'Sell a premium banana product.'], ['Hunderttausend', 'Hundred thousand'], ['Verkaufe 100.000 Bananen.', 'Sell 100,000 bananas.'],
  ['Bergfest', 'Halfway there'], ['Trage den halben Bananenberg ab.', 'Clear half of the banana mountain.'], ['Fast geschafft', 'Almost done'], ['Verkaufe 900.000 Bananen.', 'Sell 900,000 bananas.'],
  ['Roboter-Staffel', 'Robot squadron'], ['Besitze 5 Helfer-Drohnen.', 'Own 5 helper drones.'],
  // 3D-Schilder
  ['BANANEN-BASE', 'BANANA BASE'], ['ANKAUF · VERKAUF', 'BUY · SELL'], ['VERKAUF', 'SALES'], ['BANANENWERK', 'BANANA WORKS'], ['SÜSSWARENWERK', 'CONFECTIONERY'], ['VEREDELUNGSWERK', 'REFINERY'], ['BANANEN-KRAFTWERK', 'BANANA POWER PLANT'],
  ['Zutat bestellt', 'Ingredient ordered'], ['Bestelle die erste Zutat im Shop (Zutaten-Lieferstation).', 'Order your first ingredient from the shop (ingredient depot).'], ['Luftfracht', 'Air freight'], ['Schicke einen Frachtflug vom Flughafen los.', 'Send off a cargo flight from the airport.'], ['Fusion!', 'Fusion!'], ['Zünde den Fusionsreaktor mit einem Fusions-Bananen-Kern.', 'Ignite the fusion reactor with a fusion banana core.'],
  ['Veredeln: Rezept-Maschinen (Leiste „Produktion“) brauchen eine Banane + eine Zutat. Zutaten bestellst du im Shop 🛒 und lieferst sie mit der Zutaten-Lieferstation in den blauen Seitentrichter.', 'Refine: recipe machines (“Production” bar) need one banana + one ingredient. Order ingredients in the shop 🛒 and deliver them with the Ingredient Depot into the blue side hopper.'],
  ['Hochwertige Ware per Frachtflughafen ausfliegen (Bonus!) – die letzte Stufe, der Fusions-Kern, füttert den Fusionsreaktor.', 'Fly out high-value goods via the cargo airport (bonus!) – the final tier, the fusion core, feeds the fusion reactor.'],
  ['Konto & Freunde', 'Account & friends'], ['Konto & Freunde (Claude-Konto)', 'Account & friends (Claude account)'], ['Konto', 'Account'], ['Angemeldet mit deinem Claude-Konto', 'Signed in with your Claude account'], ['Spielername', 'Player name'], ['Jetzt online speichern', 'Save online now'], ['Online gespeichert.', 'Saved online.'], ['Name gespeichert.', 'Name saved.'],
  ['Spieler finden', 'Find players'], ['Alle, die dieses Spiel über diesen Link spielen.', 'Everyone playing this game via this link.'], ['Name suchen …', 'Search name …'], ['Keine weiteren Spieler gefunden.', 'No other players found.'], ['Als Freund', 'Add friend'], ['Mitspielen', 'Join'], ['Entfernen', 'Remove'], ['Gerade da', 'Here now'], ['Offline', 'Offline'], ['Spielt gerade – Fabrik ist offen', 'Playing – factory is open'],
  ['Grün = gerade da. Hat ein Freund seine Fabrik geöffnet, kannst du direkt mitspielen.', 'Green = here now. If a friend has opened their factory, you can join right away.'], ['Noch keine Freunde. Suche unten nach Spielern und füge sie hinzu.', 'No friends yet. Search for players below and add them.'],
  ['Meine Fabrik für Freunde öffnen', 'Open my factory for friends'], ['Deine Fabrik ist offen – Freunde können jetzt mitspielen.', 'Your factory is open – friends can join now.'], ['Rangliste', 'Leaderboard'], ['Verkaufte Bananen aller Spieler dieses Links.', 'Bananas sold by every player of this link.'], ['Noch niemand in der Rangliste.', 'Nobody on the leaderboard yet.'],
  ['Online-Spielstand aus deinem Claude-Konto geladen.', 'Online save loaded from your Claude account.'],
  ['Du darfst auf dieser Seite nur zuschauen: Deine Fabrik wird nur in diesem Browser gespeichert. Für Online-Speichern muss dich der Besitzer im „Teilen“-Menü als Bearbeiter einladen.', 'You can only view this page: your factory is saved in this browser only. To save online, the owner must invite you as an editor in the “Share” menu.'],
  ['Rüste deine Hände auf', 'Upgrade your hands'], ['möchte in deine Fabrik.', 'wants to join your factory.'], ['Erlauben', 'Allow'], ['Ablehnen', 'Decline'], ['Alle Bänder verbessern auf:', 'Upgrade all belts to:'], ['Alle Bänder sind schon so gut oder besser', 'All belts are already this good or better'], ['Alle Bänder sind schon mindestens auf dieser Stufe.', 'All belts are already at least this tier.'], ['Nicht genug Geld für alle Bänder.', 'Not enough money for all belts.'], ['Hand', 'Hand'], ['Grabegabel', 'Digging fork'], ['Profi-Schaufel', 'Pro shovel'], ['Rohe Banane', 'Raw banana'], ['Geschälte Banane', 'Peeled banana'], ['Banane (halb geschält)', 'Banana (half peeled)'], ['geschält – ab zur Base!', 'peeled – take it to the base!'], ['wird geschält …', 'peeling …'], ['roh', 'raw'], ['Verkaufsstände dürfen nicht im gelben Kreis um den Berg stehen.', 'Sales stands cannot be built inside the yellow circle around the mountain.'], ['Erneut verbinden', 'Reconnect'], ['Schaufel', 'Shovel'], ['Werkzeug in der Hand: Schaufel → Grabegabel → Profi-Schaufel. Ein Klick schaufelt 2 / 3 / 4 Bananen auf einmal.', 'Tool in hand: shovel → digging fork → pro shovel. One click scoops 2 / 3 / 4 bananas at once.'], ['Anmelden', 'Sign in'], ['Anmelden & spielen', 'Sign in & play'], ['Abmelden / Name ändern', 'Sign out / change name'],
  ['🟢 Angemeldet (online gespeichert)', '🟢 Signed in (saved online)'], ['🟡 Angemeldet (nur dieser Browser)', '🟡 Signed in (this browser only)'],
  ['✓ Claude-Konto erkannt: Deine Fabrik wird online gespeichert und ist auf jedem Gerät da.', '✓ Claude account detected: your factory is saved online and available on every device.'],
  ['Claude-Konto erkannt, aber Online-Speichern ist für dich nicht freigegeben (der Besitzer muss dich per E-Mail als Bearbeiter einladen). Deine Fabrik bleibt in diesem Browser.', 'Claude account detected, but online saving is not enabled for you (the owner must invite you by email as an editor). Your factory stays in this browser.'],
  ['Mit deinem Claude-Konto wirst du automatisch angemeldet. Ist keins erkennbar, spielst du mit deinem Namen und die Fabrik bleibt in diesem Browser.', 'You are signed in automatically with your Claude account. If none is detected, you play under your name and the factory stays in this browser.'],
  ['Akku-Speicher', 'Battery storage'],
  ['Großspeicher', 'Large battery hall'],
  [' (nur tagsüber)', ' (daytime only)'],
  // Wirtschaft: Banane + 1 Zutat, Shop, Flughafen, Fusionsreaktor
  ['Wirtschaft', 'Economy'], ['Shop', 'Shop'], ['Zutaten-Shop', 'Ingredient shop'], ['🛒 Zutaten-Shop', '🛒 Ingredient shop'], ['🔗 Produktionskette', '🔗 Production chain'], ['✈ Flughafen & ⚛ Reaktor', '✈ Airport & ⚛ Reactor'],
  ['Wirtschaft: Zutaten-Shop, Produktionskette, Flughafen & Reaktor', 'Economy: ingredient shop, production chain, airport & reactor'],
  ['Zutaten', 'Ingredients'], ['Export', 'Export'], ['Zutaten-Mischer', 'Ingredient Mixer'], ['Veredler', 'Refiner'], ['Plasma-Presse', 'Plasma Press'], ['Kern-Synthese', 'Core Synthesis'],
  ['Frachtflughafen', 'Cargo Airport'], ['Fusionsreaktor', 'Fusion Reactor'], ['Zutaten-Lieferstation', 'Ingredient Depot'],
  ['Frittieröl', 'Frying oil'], ['Mehl', 'Flour'], ['Milch', 'Milk'], ['Flüssigschokolade', 'Liquid chocolate'], ['Karamell', 'Caramel'], ['Nuss-Extrakt', 'Nut extract'], ['Katalysator', 'Catalyst'], ['Flüssig-Helium', 'Liquid helium'],
  ['Knusper-Chips', 'Crispy chips'], ['Bananenbrot', 'Banana bread'], ['Bananen-Nektar', 'Banana nectar'], ['Schoko-Bananenchips', 'Choco banana chips'], ['Karamell-Bananenkuchen', 'Caramel banana cake'], ['Bananen-Proteinriegel', 'Banana protein bar'], ['Plasma-Bananenzelle', 'Plasma banana cell'], ['Fusions-Bananen-Kern', 'Fusion banana core'],
  ['Schoko-Chips', 'Choco chips'], ['Kuchen', 'Cake'], ['Riegel', 'Bar'], ['Plasma-Zelle', 'Plasma cell'], ['Fusions-Kern', 'Fusion core'], ['Brot', 'Bread'], ['Nektar', 'Nectar'], ['Knusper', 'Crispy'], ['Öl', 'Oil'], ['Schoko', 'Choc'], ['Nuss', 'Nut'], ['Helium', 'Helium'],
  ['Stufe 1: Banane + Öl / Mehl / Milch → Chips, Brot, Nektar.', 'Tier 1: banana + oil / flour / milk → chips, bread, nectar.'],
  ['Stufe 2: Produkt + Schoko / Karamell / Nuss → Schoko-Chips, Kuchen, Riegel.', 'Tier 2: product + chocolate / caramel / nut → choco chips, cake, bar.'],
  ['Stufe 3: Veredeltes Produkt + Katalysator → Plasma-Bananenzelle.', 'Tier 3: refined product + catalyst → plasma banana cell.'],
  ['Stufe 4: Plasma-Zelle + Flüssig-Helium → Fusions-Bananen-Kern.', 'Tier 4: plasma cell + liquid helium → fusion banana core.'],
  ['Hochwertige Ware wird in Chargen per Frachtflugzeug exportiert – mit Luftfracht- und Kombo-Bonus.', 'High-value goods are exported in batches by cargo plane – with air-freight and combo bonuses.'],
  ['Riesiges Kraftwerk: liefert ständig 6.000 kW Strom – ganz ohne Brennstoff, wie die anderen Kraftwerke.', 'Huge power plant: delivers 6,000 kW all the time – no fuel needed, like the other power plants.'], ['⚛ Fusion zündet!', '⚛ Fusion ignites!'], ['keiner nötig – läuft wie die anderen Kraftwerke', 'none needed – runs like the other power plants'], ['In Betrieb', 'Running'],
  ['Bestellt die gewählte Zutat im Shop und liefert sie aufs Band (6/s). Bezahlt wird pro Stück.', 'Orders the chosen ingredient from the shop and puts it on the belt (6/s). Paid per piece.'],
  ['Jedes Bananen-Produkt braucht eine Banane + genau eine Zutat. Die Zutat bestellst du hier: Schalte sie frei, baue eine Zutaten-Lieferstation (Leiste „Zutaten“), stelle die Zutat ein und führe das Band in den Seitentrichter (blau) der Maschine. Die Banane kommt über das Hauptband (grüner Bodentunnel).', 'Every banana product needs one banana + exactly one ingredient. Order the ingredient here: unlock it, build an Ingredient Depot (“Ingredients” bar), pick the ingredient and lead the belt into the machine’s side hopper (blue). The banana arrives on the main belt (green floor tunnel).'],
  ['Band voll – Zutat wird nicht nachbestellt', 'Belt full – no reorder'], ['Noch nicht freigeschaltet (Shop 🛒)', 'Not unlocked yet (shop 🛒)'], ['Kein Geld für die Bestellung', 'No money for the order'], ['Liefert', 'Delivering'], ['Stück', 'pcs'],
  ['Stufe 1 · Basis-Verarbeitung', 'Tier 1 · Basic processing'], ['Stufe 2 · Veredelung', 'Tier 2 · Refining'], ['Stufe 3 · Fusions-Vorstufe', 'Tier 3 · Fusion precursor'], ['Stufe 4 · Finale: Fusions-Kern', 'Tier 4 · Finale: fusion core'],
  ['Freigeschaltet', 'Unlocked'], ['Freischalten', 'Unlock'], ['pro Stück', 'per piece'], ['Der Weg einer Banane', 'The path of a banana'], ['Roh-Banane → Püree (geschält) → Produkt (+ Zutat) → … → Flughafen-Export oder Fusionsreaktor.', 'Raw banana → purée (peeled) → product (+ ingredient) → … → airport export or fusion reactor.'],
  ['Frachtflughafen', 'Cargo airport'], ['Luftfracht-Aufschlag', 'Air-freight premium'], ['Kombo-Bonus', 'Combo bonus'], ['Volle Ladung', 'Full load'], ['Flughäfen', 'Airports'], ['Flüge', 'Flights'], ['Fracht-Erlös', 'Freight revenue'], ['Reaktoren', 'Reactors'], ['Brennen', 'Burning'], ['Kerne verbrannt', 'Cores burned'], ['Leistung', 'Output'],
  ['Brennstoff', 'Fuel'], ['Aktueller Kern', 'Current core'], ['Verbrannt', 'Burned'], ['Nimmt an', 'Accepts'], ['Flugzeug', 'Airplane'], ['Fracht im Terminal', 'Cargo in terminal'], ['Letzter Flug', 'Last flight'], ['Boni', 'Bonuses'], ['Zutat', 'Ingredient'], ['Geliefert', 'Delivered'],
  ['Wird beladen', 'Loading'], ['Rollt zum Start', 'Taking off'], ['Unterwegs', 'In transit'], ['Im Landeanflug', 'On approach'], ['Wartet auf Fracht', 'Waiting for cargo'], ['Terminal voll', 'Terminal full'], ['Heruntergefahren – Kern fehlt', 'Shut down – core missing'], ['Brennt', 'Burning'],
  ['Heruntergefahren – Fusions-Bananen-Kern fehlt!', 'Shut down – fusion banana core missing!'], ['Banane / Produkt über das Hauptband', 'Banana / product via the main belt'], ['Port A (grün)', 'Port A (green)'], ['Port B (blau)', 'Port B (blue)'], ['Rezepte', 'Recipes'], ['Es fehlt', 'Missing'],
  ['Welche Zutat soll diese Station aus dem Shop liefern?', 'Which ingredient should this depot order from the shop?'], ['Flugzeug-Fracht', 'Plane cargo'],
  ['Reaktor heruntergefahren – es fehlt ein Fusions-Bananen-Kern!', 'Reactor shut down – a fusion banana core is missing!'], ['Fusionsreaktor läuft: +Strom, +Erlös, +Tempo', 'Fusion reactor online: +power, +revenue, +speed'],
  ['Zutat freigeschaltet – stelle sie an einer Lieferstation ein!', 'Ingredient unlocked – set it on a depot!'], ['Nicht genug Geld für die Freischaltung.', 'Not enough money to unlock.'],
  // Nachtrag: Kombi-Maschinen, Generator, Einladungen, Texte der letzten Überarbeitung
  ['Schäl-Schneider', 'Peel & Slice'],
  ['Back-Straße', 'Baking Line'],
  ['Edel-Straße', 'Gourmet Line'],
  ['Premium-Straße', 'Premium Line'],
  ['Stufe 2 (verarbeitet mehrere Stücke gleichzeitig): Produkt + Schoko / Karamell / Nuss → Schoko-Chips, Kuchen, Riegel.', 'Tier 2 (handles several pieces at once): product + chocolate / caramel / nut → choco chips, cake, bars.'],
  ['Stufe 3 (Großanlage, viele Stücke gleichzeitig): Veredeltes Produkt + Katalysator → Plasma-Bananenzelle.', 'Tier 3 (large plant, many pieces at once): refined product + catalyst → plasma banana cell.'],
  ['Stufe 4 (Großanlage, viele Stücke gleichzeitig): Plasma-Zelle + Flüssig-Helium → Fusions-Bananen-Kern.', 'Tier 4 (large plant, many pieces at once): plasma cell + liquid helium → fusion banana core.'],
  ['Verbrennt rohe Bananen (1 alle 4 s) und liefert 12 kW – für die ersten Nächte. Bananen per Band zuführen.', 'Burns raw bananas (1 every 4 s) for 12 kW – for the first nights. Feed bananas by belt.'],
  ['Bananen-Generator', 'Banana Generator'],
  ['Speichert Überschuss-Strom für die Nacht: 10 kWh.', 'Stores surplus power for the night: 10 kWh.'],
  ['Große Batteriehalle: speichert 100 kWh für die Nacht.', 'Large battery hall: stores 100 kWh for the night.'],
  ['Fährt selbst zu den Bananen.', 'Drives to the bananas itself.'],
  ['Großer Sammelradius.', 'Large collection radius.'],
  ['Gräbt große Mengen ab.', 'Digs up huge amounts.'],
  ['Der größte Sammler.', 'The biggest collector.'],
  ['Schneidemaschine und Smoothie-Mixer.', 'Slicer and smoothie mixer.'],
  ['Kombi-Maschine: schält und schneidet.', 'Combo machine: peels and slices.'],
  ['Kombi-Maschine: backen und karamellisieren.', 'Combo machine: bakes and caramelizes.'],
  ['Kombi-Maschine: Verpacken und Premium.', 'Combo machine: packs and makes premium.'],
  ['Kombi-Maschine: Schoko, Glasur, Veredelung.', 'Combo machine: chocolate, glaze, refining.'],
  ['Kombi: Roh → Geschält → Geschnitten in einer Maschine.', 'Combo: raw → peeled → sliced in one machine.'],
  ['Kombi: Geschnitten → Gebacken → Karamell.', 'Combo: sliced → baked → caramel.'],
  ['Kombi: Karamell → Schoko → Glasiert → Veredelt.', 'Combo: caramel → chocolate → glazed → refined.'],
  ['Kombi: Veredelt → Verpackt → Premium.', 'Combo: refined → packed → premium.'],
  ['Großanlage.', 'Large plant.'],
  ['Das Kraftwerk der Bananen.', 'The banana power plant.'],
  ['Raketen in die ganze Welt.', 'Rockets to the whole world.'],
  ['Fliegt Produkte aus.', 'Flies products out.'],
  ['30 kW tagsüber.', '30 kW by day.'],
  ['Großer Solarpark.', 'Large solar park.'],
  ['Strom für die Nacht.', 'Power for the night.'],
  ['Strom aus Bananenschalen.', 'Power from banana peels.'],
  ['Sortiert nach Stufe.', 'Sorts by stage.'],
  ['Bänder kreuzen.', 'Crossing belts.'],
  ['Unter Gebäuden hindurch.', 'Underneath buildings.'],
  ['Schäle von Hand und rüste deine Hände in der Werkstatt auf.', 'Peel by hand and upgrade your hands in the workshop.'],
  ['Die erste Fabrik', 'The first factory'],
  ['Sammler holen Bananen, Schäler und Bänder bringen sie zur Base.', 'Collectors fetch bananas; peelers and belts bring them to the base.'],
  ['Banane + eine Zutat: Chips, Brot und Nektar bringen ein Vielfaches.', 'Banana + one ingredient: chips, bread and nectar earn many times more.'],
  ['Der Veredler macht aus Stufe-1-Produkten Schoko-Chips, Kuchen und Riegel.', 'The refiner turns tier-1 products into choco chips, cake and bars.'],
  ['Verkaufe Überschuss-Strom, speichere ihn in Akkus für die Nacht.', 'Sell surplus power and store it in batteries for the night.'],
  ['Der Frachtflughafen bringt Luftfracht-Aufschläge und Kombo-Boni.', 'The cargo airport brings air-freight premiums and combo bonuses.'],
  ['Plasma-Zellen, Fusions-Kerne und der Reaktor liefern gewaltigen Strom.', 'Plasma cells, fusion cores and the reactor deliver enormous power.'],
  ['Baue den Bananen-Raumhafen und erreiche den großen Umsatz. Das Spiel ist erst zu Ende, wenn der ganze Bananenberg weg ist.', 'Build the banana spaceport and reach the big revenue. The game only ends once the whole banana mountain is gone.'],
  ['ausgelastet – hier ist die Engstelle: mehr/stärkere davon bauen', 'at capacity – this is the bottleneck: build more or stronger ones'],
  ['bekommt zu wenig Zulauf – Bänder/Teiler davor prüfen', 'starved – check the belts/splitters before it'],
  ['läuft rund', 'running smoothly'],
  ['Engpass in der Kette', 'Bottleneck in the chain'],
  ['Gerade ist niemand sonst online.', 'Nobody else is online right now.'],
  ['Deine Fabrik ist offen – andere können jetzt mitspielen.', 'Your factory is open – others can join now.'],
  ['Meine Fabrik für andere öffnen', 'Open my factory to others'],
  ['Für Zutaten ausgegeben:', 'Spent on ingredients:'],
  ['⚠ Ein Reaktor ist heruntergefahren: Es fehlt ein Fusions-Bananen-Kern.', '⚠ A reactor has shut down: a fusion banana core is missing.'],
  ['So benutzt du den Veredler', 'How to use the refiner'],
  ['Maschinen brauchen Strom. Wird er knapp, läuft alles langsamer. Prüfe das ⚡-Feld oben.', 'Machines need power. If it runs short, everything slows down. Check the ⚡ chip at the top.'],
  ['Aufstellen und anschließen', 'Place and connect'],
  ['so drehen, dass die', 'rotate so that the'],
  ['Rückseite', 'back'],
  ['zum Zulauf zeigt. Der Ausgang ist vorne.', 'faces the inflow. The output is at the front.'],
  ['Das Band mit dem Stufe-1-Produkt führt in die', 'The belt with the tier-1 product leads into the'],
  ['gerade in die Maschine', 'straight into the machine'],
  ['zeigen, von der Seite nimmt sie nichts an.', 'pointing in; it accepts nothing from the side.'],
  ['Stelle eine', 'Place a'],
  ['Vorne führt ein Band weiter zum Verkauf, zum Flughafen, oder zur Plasma-Presse.', 'At the front a belt continues to sales, the airport or the plasma press.'],
  ['Läuft er? So prüfst du es', 'Is it running? How to check'],
  ['Lampe grün:', 'Lamp green:'],
  ['der Ausgang ist voll, das Band dahinter staut.', 'the output is full, the belt behind it is backed up.'],
  ['Fehlt eine Seite, steht er still. Banane ohne Zutat bringt nichts, und umgekehrt. Er nimmt nur Produkte an, die in einem Rezept vorkommen.', 'If one side is missing it stands still. A banana without ingredient is useless and vice versa. It only accepts products that appear in a recipe.'],
  ['mehr Tempo und bessere Qualität. Prüfe aber, ob der Mischer davor genug liefert.', 'more speed and better quality. Check that the mixer before it delivers enough, though.'],
  ['Rechne nach:', 'Do the math:'],
  ['Gewinn je Stück = Verkaufswert − Wert des Vorprodukts − Zutatenpreis. Den findest du im Tab „🔗 Produktionskette“.', 'Profit per piece = sale value − value of the input product − ingredient price. You will find it in the “🔗 Production chain” tab.'],
  ['an einer Linie sind sinnvoll, wenn der Mischer davor schneller ist.', 'on one line make sense if the mixer before it is faster.'],
  ['noch nicht', 'not yet'],
  ['Der Stufenplan ist dein roter Faden: Schaffe alle Ziele einer Stufe, dann gibt es eine Belohnung und die nächste Stufe beginnt. Die letzte Stufe ist das Finale.', 'The stage plan is your guide: complete all goals of a stage to get a reward and start the next one. The last stage is the finale.'],
  ['eine Banane + eine Zutat', 'one banana + one ingredient'],
  ['. Zutaten bestellst du im', '. You order ingredients in the'],
  ['und lieferst sie mit der', 'and deliver them with the'],
  [', füttert den', ', feeds the'],
  ['An / Aus', 'On / Off'], ['Zusammen verschieben', 'Move together'], ['Zusammen drehen', 'Rotate together'],
  ['nur Fusions-Bananen-Kerne, von allen Seiten', 'fusion banana cores only, from all sides'],
  ['Du hast den Berg abgetragen', 'You have cleared the mountain'],
  ['Mit Freunden gebaut, mit Bananen bezahlt', 'Built with friends, paid in bananas'],
  ['Danke fürs Spielen! 🍌', 'Thanks for playing! 🍌'],
  ['Finale: Die Welt gehört den Bananen! 🚀', 'Finale: the world belongs to the bananas! 🚀'],
  ['Du hast alle acht Stufen geschafft – vom ersten Schälen bis zur Rakete vom Bananen-Raumhafen.', 'You completed all eight stages – from the first peel to the rocket from the banana spaceport.'],
  ['Level 1: der normale Berg mit 3 Millionen Bananen.', 'Level 1: the normal mountain with 3 million bananas.'],
  ['. Gib deinen Namen an Freunde weiter, damit sie dich hinzufügen können.', '. Share your name with friends so they can add you.'],
  ['du bist hier', 'you are here'],
  ['niemand drin – du kannst sie starten', 'nobody inside – you can start it'],
  ['Einladung zurückziehen', 'Withdraw invitation'],
  ['In deine Welt einladen – auch wenn er offline ist', 'Invite to your world – even if they are offline'],
  ['Gemeinsame Welten', 'Shared worlds'],
  ['Eingeladen ✓', 'Invited ✓'],
  ['Einladen', 'Invite'],
  ['gerade offen – spring rein', 'open right now – jump in'],
  ['Welt von', 'World of'],
  ['Baut nichts Neues: Wenn ein Sammler keine Bananen mehr erreicht, nimmt er ihn und schiebt ihn so nah wie möglich an den Berg. Das Förderband davor bleibt stehen, der Sammler dockt mit einem neuen Stück daran an. Gilt für alle deine Sammler.', 'Builds nothing new: when a collector can no longer reach bananas, it picks it up and moves it as close to the mountain as possible. The belt before it stays, and the collector docks onto it with a new piece. Applies to all your collectors.'],
  ['Der Bau-Manager legt los!', 'The construction manager gets to work!'],
  ['Bau-Manager kaufen', 'Buy construction manager'],
  ['Bau-Manager', 'Construction manager'],
  ['👥 Mit anderen zusammen spielen', '👥 Play together with others'],
  ['⬇ entlädt', '⬇ draining'],
  ['Beitreten nicht möglich:', 'Cannot join:'],
  ['⚛ Fusionsreaktor zündet!', '⚛ Fusion reactor ignites!'],
  ['Gewaltige Energie · +50 % Erlös · +25 % Tempo', 'Enormous energy · +50% revenue · +25% speed'],
  ['⚛ Reaktor heruntergefahren – es fehlt ein Fusions-Bananen-Kern!', '⚛ Reactor shut down – a fusion banana core is missing!'],
  ['📦 Lieferauftrag erfüllt – Belohnung kassiert!', '📦 Delivery order complete – reward collected!'],
  ['10 Mio $ geschafft – noch mehr dauerhafter Erlösbonus', '$10M reached – even more permanent revenue bonus'],
  ['Du hast Banana Mountain durchgespielt!', 'You have beaten Banana Mountain!'],
  ['Ziel: 10 Mio $ Kontostand · dauerhaft mehr Erlös', 'Goal: $10M balance · permanently more revenue'],
  ['✨ Goldene Banane gefunden! Dein Helm glänzt jetzt golden.', '✨ Golden banana found! Your helmet now shines gold.'],
  ['👑 Du bist der Bananen-Boss! Alle Arbeiter jubeln.', '👑 You are the banana boss! All the workers cheer.'],
  ['🪩 Konami-Code! Disco-Schicht mit Bananenregen.', '🪩 Konami code! Disco shift with banana rain.'],
  ['Bringt:', 'Yields:'],
  ['Gewinn pro Stück', 'profit per piece'],
  ['Strom:', 'Power:'],
  ['Strom & Speicher', 'Power & storage'],
  ['Verkaufe 25 von Hand geschälte', 'Sell 25 hand-peeled'],
  ['Kaufe Hand-Upgrades in der Werkstatt', 'Buy hand upgrades in the workshop'],
  ['Level & Skilltree: jedes Level bringt Skillpunkte – mit verkauften Bananen steigst du auf', 'Level & skill tree: every level gives skill points – sell bananas to level up'], ['Deine Figur', 'Your character'], ['Figur anpassen', 'Customize character'], ['Hautfarbe', 'Skin'], ['Augen', 'Eyes'], ['Frisur', 'Hairstyle'], ['Haarfarbe', 'Hair colour'], ['Bart', 'Beard'], ['Statur', 'Build'], ['T-Shirt', 'T-shirt'], ['Warnweste', 'Safety vest'], ['Hose', 'Trousers'], ['Helm', 'Helmet'], ['Zufällig', 'Random'], ['Fertig', 'Done'],
  ['Kurz', 'Short'], ['Seitenscheitel', 'Side part'], ['Lang', 'Long'], ['Zopf', 'Ponytail'], ['Locken', 'Curls'], ['Glatze', 'Bald'], ['Kein Bart', 'No beard'], ['Dreitagebart', 'Stubble'], ['Vollbart', 'Full beard'], ['Schlank', 'Slim'], ['Kräftig', 'Strong'],
  ['Gemeinsame Welten', 'Shared worlds'], ['Neue Welt', 'New world'], ['Einladen', 'Invite'], ['Betreten', 'Enter'],
  ['Punkte gegen Geld tauschen geht erst ab Level', 'Trading points for money unlocks at level'],
  ['Jedes Level bringt +8 Skillpunkte – anfangs geht es schnell (Level 2 nach 16 verkauften Bananen), später brauchst du mehr.', 'Every level gives +8 skill points – it starts fast (level 2 after 16 sold bananas), later you need more.'],
  ['Veredeln: Rezept-Maschinen (Leiste „Produktion“) brauchen', 'Refining: recipe machines (“Production” bar) need'],
  ['eine Banane + eine Zutat', 'one banana + one ingredient'],
  ['Zutaten bestellst du im', 'You order ingredients in the'],
  ['Shop 🛒', 'shop 🛒'],
  ['und lieferst sie mit der', 'and deliver them with the'],
  ['Zutaten-Lieferstation', 'Ingredient Depot'],
  ['in den blauen Seitentrichter.', 'into the blue side hopper.'],
  ['Hochwertige Ware per', 'Fly high-value goods out via the'],
  ['ausfliegen (Bonus!) – die letzte Stufe, der', '(bonus!) – the final stage, the'],
  ['füttert den', 'feeds the'],
];
const DICT = new Map<string, string>(PAIRS);

// Texte mit Zahlen/Namen: Muster -> Übersetzung
const PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Skilltree komplett – ab jetzt gibt es nur noch \+1 Skillpunkt je Level\. Noch (.+) verkaufte Bananen bis Level (\d+)\.$/, (m) => `Skill tree complete – from now on only +1 skill point per level. ${m[1]} more sold bananas until level ${m[2]}.`],
  [/^Franchise (\d+) \(\+(\d+) %\)$/, (m) => `Franchise ${m[1]} (+${m[2]}%)`], [/^Neues Spiel\+ \(Franchise (\d+): \+(\d+) % Erlös\)$/, (m) => `New Game+ (Franchise ${m[1]}: +${m[2]}% revenue)`], [/^Verkäufe der Fabrik ×([\d.,]+) für 2 Minuten$/, (m) => `Factory sales ×${m[1]} for 2 minutes`],
  [/^⚡ Strommangel: Deine Maschinen laufen nur mit (\d+) %\. Baue ein Solarfeld oder einen Solarpark\.$/, (m) => `⚡ Power shortage: your machines only run at ${m[1]}%. Build a solar field or solar park.`],
  [/^🔎 (\d+) Gebäude sind blockiert – der Ausgang ist voll\. Öffne die Fabrik-Analyse \(📊 oben\) und lass dir zeigen, wo es stockt\.$/, (m) => `🔎 ${m[1]} buildings are blocked – the output is full. Open the factory analysis (📊 at the top) to see where it jams.`],
  [/^(\d+) arbeiten$/, (m) => `${m[1]} working`], [/^(\d+) blockiert$/, (m) => `${m[1]} blocked`], [/^(\d+) leer$/, (m) => `${m[1]} empty`], [/^Strom: (.+) kW$/, (m) => `Power: ${m[1]} kW`],
  [/^Strommangel! Alle Maschinen laufen nur mit (\d+) %\. Baue Solarfelder oder Schalen-Kraftwerke \(Leiste „Strom“\)\.$/, (m) => `Power shortage! All machines only run at ${m[1]}%. Build solar fields or peel power plants (the “Power” tab).`], [/^(.+) Einnahmen · (.+) Bananen\/s verkauft$/, (m) => `${m[1]} income · ${m[2]} bananas/s sold`],
  [/^(.+): geschafft!$/, (m) => `${tr(m[1])}: complete!`], [/^(.+): gescheitert$/, (m) => `${tr(m[1])}: failed`], [/^Markt ([+-]?\d+) %$/, (m) => `Market ${m[1]}%`],
  [/^Stufe (\d+)\/(\d+)$/, (m) => `Level ${m[1]}/${m[2]}`],
  [/^(.+) hat keine Bananen mehr in Reichweite – versetz ihn näher an den Berg\.$/, (m) => `${tr(m[1])} has no bananas in range – move it closer to the mountain.`],
  [/^🏆 Aufgabe geschafft: (.+) – \+(.+)$/, (m) => `🏆 Goal complete: ${tr(m[1])} – +${m[2]}`],
  [/^Verbinde mit der Fabrik von (.+) …$/, (m) => `Connecting to ${m[1]}'s factory …`],
  [/^Verbinde mit Partie (.+) …$/, (m) => `Connecting to game ${m[1]} …`],
  [/^Der Gastgeber ist gegangen – (.+) führt die Fabrik weiter\.$/, (m) => `The host left – ${m[1]} is running the factory now.`],
  [/^(.+) hat die Fabrik verlassen – zurück in deine eigene\.$/, (m) => `${m[1]} left the factory – back to your own.`],
  [/^Du bist in der Fabrik von (.+)!$/, (m) => `You are in ${m[1]}'s factory!`],
  [/^(.+) ist nicht mehr online – zurück in deine Fabrik\.$/, (m) => `${m[1]} is no longer online – back to your factory.`],
  [/^Fabrik von (.+)$/, (m) => `${m[1]}'s factory`],
  [/^Deine Fabrik · Code (.+)$/, (m) => `Your factory · code ${m[1]}`],
  [/^Private Partie offen – Einladungscode: (.+)$/, (m) => `Private game open – invite code: ${m[1]}`],
  [/^Grafik automatisch auf „(.+)“ gesenkt, damit es flüssig läuft\.$/, (m) => `Graphics lowered to "${tr(m[1])}" automatically to keep it smooth.`],
  [/^Abgerissen – (.+) erstattet\.$/, (m) => `Demolished – ${m[1]} refunded.`],
  [/^(\d+) Teile kopiert – klicke zum Einfügen \((.+)\)\.$/, (m) => `${m[1]} parts copied – click to paste (${m[2]}).`],
  [/^\+(.+) gutgeschrieben!$/, (m) => `+${m[1]} credited!`],
  [/^Mega-Fabrik gebaut \(Wert (.+) – geschenkt\)!.*$/, (m) => `Mega factory built (worth ${m[1]} – free)! Mega collectors, hyper ring and two chains up to premium.`],
  [/^Das Bananen-Kraftwerk steht \(Wert (.+) – geschenkt\)!.*$/, (m) => `The banana power plant is up (worth ${m[1]} – free)! Bucket-wheel excavators, fusion reactors and spaceports.`],
  [/^Einfügen – (.+)$/, (m) => `Paste – ${m[1]}`], [/^Abreißen: \+(.+) zurück$/, (m) => `Demolish: +${m[1]} back`],
  [/^(\d+) Teile ausgewählt\.$/, (m) => `${m[1]} parts selected.`], [/^(\d+) Teile abgerissen – (.+) erstattet\.$/, (m) => `${m[1]} parts demolished – ${m[2]} refunded.`],
  [/^Zu wenig Geld für (.+)\.$/, (m) => `Not enough money for ${tr(m[1])}.`], [/^(\d+) Felder – (.+)$/, (m) => `${m[1]} tiles – ${m[2]}`],
  [/^Verbessern auf Level (\d+)$/, (m) => `Upgrade to level ${m[1]}`], [/^Auf (.+) verbessern$/, (m) => `Upgrade to ${tr(m[1])}`],
  [/^Verkaufen (.+)$/, (m) => `Sell ${m[1]}`], [/^Drohne kaufen · (.+)$/, (m) => `Buy drone · ${m[1]}`], [/^Schneller · (.+)$/, (m) => `Faster · ${m[1]}`],
  [/^Größerer Korb · (.+)$/, (m) => `Bigger basket · ${m[1]}`], [/^Manager kaufen · (.+)$/, (m) => `Buy manager · ${m[1]}`], [/^Helfer-Drohnen \((.+)\)$/, (m) => `Helper drones (${m[1]})`],
  [/^Schon (.+)× aufgerüstet$/, (m) => `Upgraded ${m[1]}× so far`], [/^(.+) Felder\/s$/, (m) => `${m[1]} tiles/s`], [/^(.+) Bananen$/, (m) => `${m[1]} bananas`],
  [/^Aufgaben \((.+)\)$/, (m) => `Goals (${m[1]})`], [/^Nächste Aufgabe · (.+)$/, (m) => `Next goal · ${m[1]}`], [/^Tutorial · Schritt (\d+) von (\d+)$/, (m) => `Tutorial · step ${m[1]} of ${m[2]}`],
  [/^(.+) von (.+) Bananen verkauft$/, (m) => `${m[1]} of ${m[2]} bananas sold`], [/^(\d+) Tage$/, (m) => `${m[1]} days`],
  [/^Steam verbunden(.*)$/, (m) => `Steam connected${m[1]}`], [/^ – zu Gast bei (.+)$/, (m) => ` – guest at ${m[1]}`], [/^ \(zuletzt um (.+)\)$/, (m) => ` (last at ${m[1]})`],
  [/^(.+) als Freund entfernen\?$/, (m) => `Remove ${m[1]} as a friend?`], [/^Beitreten nicht möglich: (.*)$/, (m) => `Can't join: ${m[1]}`], [/^Import fehlgeschlagen: (.*)$/, (m) => `Import failed: ${m[1]}`],
  [/^Online-Fabrik konnte nicht geladen werden: (.*)$/, (m) => `Online factory could not be loaded: ${m[1]}`], [/^([\d.,]+) Plätze$/, (m) => `${m[1]} slots`],
  [/^· (.+)$/, (m) => `· ${tr(m[1])}`], [/^(.+) ·$/, (m) => `${tr(m[1])} ·`], [/^(.+) \(\+?$/, (m) => `${tr(m[1])} (${m[0].endsWith('+') ? '+' : ''}`],
  [/^\((\d+)× (.+)\)$/, (m) => `(${m[1]}× ${tr(m[2])})`], [/^(.+)\/s$/, (m) => `${tr(m[1])}/s`],
  [/^(\d+) Bänder auf „(.+)“ verbessert\.$/, (m) => `${m[1]} belts upgraded to “${tr(m[2])}”.`],
  [/^Anfrage an (.+) geschickt – warte auf die Antwort …$/, (m) => `Request sent to ${m[1]} – waiting for an answer …`], [/^(.+) hat nicht zugestimmt \(oder ist gerade nicht da\)\.$/, (m) => `${m[1]} did not agree (or isn’t here right now).`],
  [/^(.+) darf mitspielen\.$/, (m) => `${m[1]} may play along.`], [/^(.+) wurde abgelehnt\.$/, (m) => `${m[1]} was declined.`], [/^(.+) möchte in deine Fabrik\.$/, (m) => `${m[1]} wants to join your factory.`],
  [/^Freunde \((\d+)\)$/, (m) => `Friends (${m[1]})`], [/^(.+) ist jetzt dein Freund\.$/, (m) => `${m[1]} is now your friend.`],
  [/^Erst die Hände aufrüsten: (\d+)\/(\d+) Upgrades in der Werkstatt \(Schälbereich\)\.$/, (m) => `Upgrade your hands first: ${m[1]}/${m[2]} upgrades in the workshop (peeling area).`],
  [/^🔒 Erst (\d+) Hand-Upgrades \((\d+)\/(\d+)\)$/, (m) => `🔒 Needs ${m[1]} hand upgrades (${m[2]}/${m[3]})`],
  [/^Super, dein erstes Geld! Am Anfang ist Handarbeit alles: .*\((\d+)\/(\d+)\)\.$/, (m) => `Great, your first money! Early on, handwork is everything: buy hand upgrades in the “Workshop” (peeling area) – you can only build machines after ${m[2]} upgrades (${m[1]}/${m[2]}).`],
  [/^Deine Hände sind fit! Spar jetzt (.+) \$ für einen Greifarm, der für dich arbeitet\.$/, (m) => `Your hands are ready! Now save $${m[1]} for a grabber arm that works for you.`],
  [/^(\d+)× im Einsatz$/, (m) => `${m[1]}× in use`], [/^Maschine: (.+)$/, (m) => `Machine: ${tr(m[1])}`], [/^(\d+) Stück$/, (m) => `${m[1]} pcs`],
  [/^(.+) = \+(.+) Gewinn pro Stück$/, (m) => `${tr(m[1])} = +${m[2]} profit per piece`],
  [/^Verkaufe (\d+) von Hand geschälte (.+)$/, (m) => `Sell ${m[1]} hand-peeled bananas`],
  [/^Jedes Level bringt \+(\d+) Skillpunkte – anfangs geht es schnell \(Level 2 nach (\d+) verkauften Bananen\), später brauchst du mehr\. Noch (.+) verkaufte Bananen bis Level (\d+)\.$/, (m) => `Every level gives +${m[1]} skill points – it starts fast (level 2 after ${m[2]} sold bananas), later you need more. ${m[3]} more sold bananas until level ${m[4]}.`],
  [/^Für Zutaten ausgegeben: (.+)$/, (m) => `Spent on ingredients: ${m[1]}`],
  [/^Phase (\d) – (.+) · Kreativ$/, (m) => `${tr(`Phase ${m[1]} – ${m[2]}`)} · Creative`],
];

// Teilstücke („Name – $50,00“, „Tempo 3.5 Felder/s“ …) einzeln übersetzen
function tr(s: string): string {
  const d = DICT.get(s);
  if (d !== undefined) return d;
  for (const [re, f] of PATTERNS) { const m = s.match(re); if (m) return f(m); }
  for (const sep of [' – ', ' · ', ' → ', ': ']) {
    if (s.includes(sep)) {
      const parts = s.split(sep);
      const out = parts.map((p) => tr(p));
      if (out.some((p, i) => p !== parts[i])) return out.join(sep);
    }
  }
  return s;
}

export function t(s: string): string {
  if (lang === 'de' || !s) return s;
  const lead = s.match(/^\s*/)![0], trail = s.match(/\s*$/)![0];
  const core = s.trim();
  if (!core || !/[A-Za-zÄÖÜäöüß]/.test(core)) return s;
  const r = tr(core);
  return r === core ? s : lead + r + trail;
}

// ---------------------------------------------------------------- Beobachter für das ganze Fenster
const ORIG = new WeakMap<Node, string>();   // deutscher Originaltext eines Textknotens
const SHOWN = new WeakMap<Node, string>();  // was wir zuletzt hineingeschrieben haben
const ATTRS = ['title', 'placeholder', 'aria-label'];
let observer: MutationObserver | null = null;

function fixText(n: Text) {
  const cur = n.data;
  if (SHOWN.get(n) === cur) return;           // unsere eigene Änderung
  ORIG.set(n, cur);                           // React hat neuen (deutschen) Text gesetzt
  const out = t(cur);
  if (out !== cur) { SHOWN.set(n, out); n.data = out; }
}
function fixAttrs(el: Element) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const key = 'data-bm-' + a;
    if (el.getAttribute(key + '-en') === v) continue;
    el.setAttribute(key, v);
    const out = t(v);
    if (out !== v) { el.setAttribute(key + '-en', out); el.setAttribute(a, out); }
  }
}
function walk(root: Node) {
  if (root.nodeType === 3) { fixText(root as Text); return; }
  if (root.nodeType !== 1) return;
  const el = root as Element;
  if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'CANVAS') return;
  fixAttrs(el);
  for (const c of Array.from(el.childNodes)) walk(c);
}
function restore(root: Node) {
  if (root.nodeType === 3) { const o = ORIG.get(root); if (o !== undefined && (root as Text).data === SHOWN.get(root)) (root as Text).data = o; return; }
  if (root.nodeType !== 1) return;
  const el = root as Element;
  for (const a of ATTRS) { const o = el.getAttribute('data-bm-' + a); if (o && el.getAttribute('data-bm-' + a + '-en') === el.getAttribute(a)) el.setAttribute(a, o); }
  for (const c of Array.from(el.childNodes)) restore(c);
}

export function setLang(l: Lang, persist = true) {
  lang = l;
  if (typeof document === 'undefined') return;
  document.documentElement.lang = l;
  if (l === 'en') {
    walk(document.body);
    if (!observer) {
      observer = new MutationObserver((list) => {
        if (lang !== 'en') return;
        for (const m of list) {
          if (m.type === 'characterData') fixText(m.target as Text);
          else if (m.type === 'attributes') fixAttrs(m.target as Element);
          else m.addedNodes.forEach((n) => walk(n));
        }
      });
      observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    }
  } else {
    restore(document.body);
  }
  if (persist) ls.set('bm-lang', l);
}
