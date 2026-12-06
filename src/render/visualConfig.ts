/*
 * Zentrale Optik-Einstellungen.
 * Hier kannst du Lichtstimmung, Nebel, Nachbearbeitung, Partikel und Prop-Dichte feinjustieren.
 * Alles ist reine Darstellung – die Spiellogik bleibt unberührt.
 */
export const VISUAL = {
  // ---------------------------------------------------------------- Licht & Stimmung (späte Nachmittagssonne)
  sun: {
    color: '#ffbf7a',        // warmes Sonnenlicht
    intensity: 3.0,          // Stärke bei Tag
    offset: [-72, 30, -22],  // Richtung: je kleiner die Höhe (2. Wert), desto länger die Schatten
    shadowBias: -0.0004,
  },
  ambient: {
    sky: '#ffdcb8',          // helle, warme Seite
    ground: '#4a3f6b',       // kühl-violetter Schattenbereich (damit Schatten nicht tot wirken)
    intensity: 0.92,         // Fabrikbereich hell und kontrastreich
    fill: '#8aa0ff',         // kühles Gegenlicht (Rim-Kontrast)
    fillIntensity: 0.7,
    envIntensity: 0.5,       // Spiegelung von Metall, Lack, Glas
  },
  exposure: 1.08,            // Gesamthelligkeit (ACES Filmic Tonemapping)
  // ---------------------------------------------------------------- Himmel & Nebel
  sky: '#dca978',            // Horizontfarbe
  fog: { color: '#dca978', near: 170, far: 430 },
  // ---------------------------------------------------------------- Nachbearbeitung (ab Qualität „Hoch“)
  post: {
    bloomStrength: 0.34,     // Leuchten von Lampen, LEDs, Sonne auf Metall
    bloomRadius: 0.55,
    bloomThreshold: 0.9,     // nur wirklich helle Stellen leuchten
    aoIntensity: 0.85,       // Kontaktschatten (SSAO), nur bei AO = an
    vignette: 0.32,
    saturation: 1.12,
    contrast: 1.07,
  },
  // ---------------------------------------------------------------- Akzentfarben (Status, Eingänge, Energie, Boni)
  accent: {
    input: '#46ff7a',        // Haupt-Einlass (Band) – grün
    sideInput: '#38c8ff',    // Neben-Einlass / Zutaten-Trichter – blau
    energy: '#7fd4ff',       // Strom
    bonus: '#ffd21f',        // Bananengold: Boni, Aufträge, Upgrades
    warn: '#ff6b5a',         // Warnung (z. B. Reaktor ohne Brennstoff)
    build: '#6dff9a',        // frisch gebaut
  },
  // ---------------------------------------------------------------- Partikel
  particles: {
    steamDensity: 1,         // Dampf der Kühltürme (0 = aus, 2 = doppelt)
    dustDensity: 1,          // Staub, wo Bagger in den Berg greifen
    wind: [0.9, 0.35],       // Winddrift von Dampf & Rauch (x, z)
    pulse: 1,                // Boden-Ringe beim Bauen, Aufrüsten, Auswählen (0 = aus)
    snow: 1,                 // Schnee im Dezember
  },
  // ---------------------------------------------------------------- Umgebung & Props
  props: {
    density: 1,              // Fässer, Paletten, Container, Poller, Rohre … (0 = keine, 2 = doppelt)
    trees: 950,              // Palmen hinter der Mauer
    hills: 0,                // keine großen grünen Hügel mehr
    birds: 9,
    workers: 24,
    forklifts: 3,
    trucks: 3,
    lightCones: true,        // sichtbare Lichtkegel der Flutlichter (bei Dämmerung/Nacht)
  },
};
export type VisualConfig = typeof VISUAL;
