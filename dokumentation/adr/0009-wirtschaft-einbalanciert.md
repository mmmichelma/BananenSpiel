# 0009 – Wirtschaft einbalanciert, Lager entfernt

**Status:** angenommen

## Entscheidung
- **Lager/Puffer/Silo** sind nicht mehr baubar (nur `hidden`, damit alte Spielstände laden). Der Start-Akku (50 kWh) bleibt.
- **Ausbau-Preis**: `Neupreis × 0,4 × 1,7^(Stufe−1)`. Vorher 2,4× – eine neue Maschine war immer billiger als ein Ausbau. Jetzt lohnt Ausbau früh, später lohnt eine zweite Maschine.
- **Amortisationszeit** (Preis ÷ Mehrertrag/s) wurde je Gebäudeklasse angeglichen, Ziel ca. 300–600 s bei den Maschinen:
  Schäler ~170 s, Schneider ~330 s, Ofen ~500 s, Karamell ~290 s, Schoko ~400 s, Glasur ~500 s, Veredler 500 s, Verpackung ~560 s, Premium ~1000 s.
- **Sammler** (Preis je Banane/s): 750 / 1.667 / 2.500 / 4.000 (Roboter) / 4.200 (Turm) / 5.000 (Bagger) / 6.000 (Kran) / 8.000 (Mega) / 10.000 (Schaufelrad) – vorher nicht monoton.
- **Strom**: Solarfeld 50 €/kW, Solarpark 60 €/kW (vorher 75/150), Akkus 750 / 500 €/kWh, Schalenkraftwerk 125 €/kW.
- **Werke** 1–3 ca. 2× billiger (Amortisation 1.500 / 2.300 / 6.250 s).
- Rezepte (Mischer → Veredler → Plasma → Synthese) bleiben: Amortisation 150–1.100 s, das ist gewollt der schnellere Weg.

## Konfetti
Siegesfeier: zusätzlich zum Feuerwerk regnet bunter Konfetti 28 s lang über die Halle.

## Strom am Anfang: Bananen-Generator statt Start-Akku
Neue Spiele haben keinen 50-kWh-Gratis-Akku mehr (`freeStore` = 0; alte Spielstände behalten ihn). Stattdessen gibt es von Anfang an den **Bananen-Generator** (2×2, 120 $): Er nimmt rohe Bananen per Band an (Trichter 20), verbrennt eine alle 4 s und liefert dann 12 kW. In den ersten Nächten füttert man ihn mit Bananen.

## Kombi-Maschinen
Vier Maschinen, die mehrere Stufen auf einmal können (Bereich `inStage`…`outStage`, wie die Werke): Schäl-Schneider (0→2), Back-Straße (2→4), Edel-Straße (4→7), Premium-Straße (7→9). Preis ca. 30 % über der Summe der Einzelmaschinen – man zahlt für gesparten Platz und Förderbänder. Freischaltung im Skilltree (Zweig „Herstellen“) nach der jeweils ersten Teil-Maschine.

## Maschinengrößen und Generator-Modell
Maschinen wachsen mit der Stufe (Grundfläche, quadratisch): Schäler/Schneider/Mixer/Fritteuse 2, Ofen/Karamell/Schoko 3, Glasur/Veredelung/Verpackung 4, Premium 5; Mischer 3, Veredler 4, Plasma 5, Synthese 6; Kombi-Maschinen 3/4/5/5. Spielstände vor Version 3 (`pv`): betroffene Maschinen werden beim Laden neu gesetzt; passen sie nicht mehr, werden sie abgebaut und das Geld kommt zurück (wie bei Reaktor/Raumhafen). Der Bananen-Generator hat ein eigenes 3D-Modell (Kessel, Bananen-Trichter, Generator mit Rotor, Schornstein).

## Größere Halle
Weil die Maschinen größer sind, wächst die Halle auf 320×288 Felder (vorher 256×224). Der Berg bleibt oben; ältere Spielstände werden seitlich mittig eingesetzt (`migrateMap`, Test „Halle 256×224“).

## Größen-Staffelung (Fläche wächst quadratisch)
Alle Maschinen sind n×n (Fläche n²) und deutlich gestaffelt: Schäler 2, Schneider 3, Ofen 4, Karamell 4, Schoko 5, Glasur 5, Veredelung 6, Verpackung 6, Premium 7; Mischer 3, Veredler 5, Plasma 7, Synthese 8; Kombi 4/5/7/8; Werke 8/9/10. Spielstandversion `pv` 4.

## Nachjustierung: Sammler teurer, Fusion billiger
Sammler waren zu billig: Preis je Banane/s jetzt 1.000 (Kleiner Greifarm) / 2.500 / 4.000 / 8.000 (Roboter) / 7.500 (Saugturm) / 9.000 (Bagger) / 12.000 (Kran) / 18.000 (Mega) / 20.000 (Schaufelrad). Fusionsreaktor (Strom) 8 Mio → 5 Mio (Basis), Bananen-Fusionsreaktor 250 Mio → 120 Mio (Basis).
