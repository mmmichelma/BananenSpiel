# Glossar – Banana Mountain

Einheitliche Begriffe für Code, Oberfläche und Gespräche. Wo es einen Code-Namen gibt, steht er in Klammern.

## Spielwelt
- **Bananenberg / Haufen** – der Berg aus Bananen (`pile`), Startmenge `TOTAL` = 3 Mio (Level 1) bzw. `TOTAL_L2` = 10 Mio (Level 2). Die Menge bleibt immer erhalten (`audit()`).
- **Halle** – das Baugitter, 256×224 Felder (`MAP_W`, `MAP_H`). Ein Feld = eine Einheit in der 3D-Welt.
- **Gelber Ring** – Warnring um den Berg (`PILE_RING`). Verkaufsstände (auch die Base) dürfen nicht hinein; 3 Felder Abstand für normale Stände.
- **Base** – die kostenlose Start-Verkaufsstelle (`base`), Handverkauf und Drohnen liefern hier ab.
- **Spielstand / Welt** – ein gespeicherter Zustand der Sim; kann online von mehreren Spielern geteilt werden.

## Wirtschaft
- **Stufe (Stage)** – Verarbeitungszustand einer Banane (roh, geschält, geschnitten …, Produkte, Zutaten). `STAGES`.
- **Zutat** – eine zweite Eingabe neben der Banane (Port B), wird im Shop freigeschaltet und per Lieferstation geliefert.
- **Rezept** – Banane + eine Zutat → Produkt (`RECIPES`).
- **Verkaufsstand** – Gebäude der Kategorie `sell`. Der Erlös bleibt als `pend` am Stand, bis der **LKW** abholt.
- **LKW-Abholung** – Auszahlung pro Stand im festen Takt (`TRUCK_EVERY`); sichtbar als LKW, der zum Stand fährt.
- **Marktsättigung** – viele gleiche Stände drücken den Preis (−10 % je Stand, mind. ×0,4); der Raumhafen zahlt ×1,5.
- **Franchise** – dauerhafter Erlösbonus (+10 % je Stufe) aus gewonnenen Spielen oder Prestige.
- **Prestige** – ab 1 Mio $ Neustart mit Franchise-Bonus; Ziel im neuen Lauf: 10 Mio $.
- **Lieferauftrag** – zeitlich begrenzte Aufgabe „liefere N Stück Produkt X“ mit Belohnung (`stats.ct`).

## Strom
- **Solar** – liefert nur tagsüber (`sunAt`). **Netz-Grundanschluss** (30 kW) gibt es nur noch in alten Spielständen.
- **Start-Speicher** – eingebaute 50 kWh (`stats.freeStore`), zu Beginn 100 % geladen, ohne Akku-Gebäude.
- **Akku** – zusätzliche Speicher-Gebäude (Kategorie `accu`), Einheit kWh.
- **Überschuss** – füllt zuerst den Speicher, der Rest wird verkauft; nachts ist der Strompreis höher (`powerPriceAt`).

## Fortschritt
- **Stufenplan** – 8 Stufen mit Zielen und Finale (`PLAN`); das Finale beendet das Spiel.
- **Aufgaben** – ältere Ziele-Liste (`GOALS`), max. 31 Einträge, nur anhängen.
- **Level** – steigt mit verkauften Bananen: `levelStart(L) = LEVEL_K·(L−1)²`, `LEVEL_K` = 50.
- **Skillpunkt** – 4 pro Level (`SKILL_POINTS`), werden im **Skilltree** ausgegeben.
- **Skilltree** – Technologiebaum aus 5 Ästen (Sammeln, Verarbeiten, Verkauf, Strom, Logistik); schaltet Gebäude frei (`SKILLS`, `START_BUILDINGS`). Nur in Spielen mit `skillGate`.

## Roboter
- **Drohne** – fliegt zum Berg, schält im Flug, verkauft an der Base; per Schalter abschaltbar.
- **Manager (Aufrüster)** – rüstet alle 2 s das günstigste arbeitende Gebäude auf.
- **Bau-Manager** – baut nichts Neues. Ein leergeräumter Sammler wird so nah wie möglich an den Berg gesetzt; das alte Band bleibt, ein neues Stück dockt an (`tickBuilder`).

## Technik
- **Sim** – deterministische Simulation mit 20 Schritten pro Sekunde (`SIM_HZ`), getrennt von der Grafik.
- **Lockstep** – alle Spieler führen dieselben Befehle (`Cmd`) im selben Takt aus; `simHash` prüft den Gleichschritt.
- **Befehl (Cmd)** – jede Spieleraktion (`place`, `skill`, `builder` …), vorher mit `validCmd` geprüft.
- **Migration** – Spielstände aus kleineren Hallen werden beim Laden verschoben (`migrateMap`).
