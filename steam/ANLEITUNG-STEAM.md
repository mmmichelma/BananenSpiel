# Banana Mountain auf Steam veröffentlichen

Alles Technische ist vorbereitet. Was nur ihr selbst machen könnt, ist mit **👤** markiert.

## 1. Steamworks-Konto (👤 ein Erwachsener)
1. Auf https://partner.steamgames.com registrieren (Steam-Konto nötig).
2. „Steam Direct“-Gebühr bezahlen: **100 US-$ pro Spiel** (wird nach 1.000 $ Umsatz zurückerstattet).
3. Steuer- und Bankdaten eintragen (Pflicht, auch wenn das Spiel kostenlos ist).
4. Neue App anlegen → ihr bekommt eine **App-ID** (z. B. 3456780) und Depot-IDs.

## 2. App-ID ins Spiel eintragen
- In `desktop/steam.json` die `480` (Steams Testspiel „Spacewar“) durch eure App-ID ersetzen.
- Dann neu bauen (siehe Schritt 4).

## 3. Erfolge (Achievements) anlegen
Steamworks → App → „Erfolge“ → für jede Zeile aus `steam/achievements/achievements.csv`:
- API-Name: `GOAL_0`, `GOAL_1`, … (genau so!)
- Name und Beschreibung aus der Tabelle
- Symbol: `GOAL_x.png`, graues Symbol: `GOAL_x_grau.png`
Danach „Veröffentlichen“ drücken. Das Spiel meldet geschaffte Aufgaben automatisch.

## 4. Spiel bauen
```
cd banana-mountain
npm run solo                         # Spiel-Datei erzeugen
cp banana-mountain-solo.html desktop/game/index.html
cd desktop
npm install
npm run build:win                    # -> out/BananaMountain-win32-x64
npm run build:linux                  # -> out/BananaMountain-linux-x64
```
Zum Ausprobieren: `npm start` (mit laufendem Steam werden die Erfolge übertragen).

## 5. Hochladen (SteamCMD)
1. Steamworks SDK herunterladen (Steamworks → „SDK“), entpacken.
2. In `steam/upload/app_build.vdf` App-ID und Depot-IDs eintragen.
3. Ausführen:
   ```
   steamcmd +login DEIN_NAME +run_app_build PFAD/steam/upload/app_build.vdf +quit
   ```
4. In Steamworks → „SteamPipe → Builds“ den Build auf den Zweig „default“ setzen.
5. In den Installations-Einstellungen als Startprogramm eintragen:
   - Windows: `BananaMountain.exe`
   - Linux: `BananaMountain`

## 6. Shopseite (👤)
Alles liegt in `steam/store/`:
| Datei | Wofür |
|---|---|
| header_capsule_920x430.png | Kopfbild |
| small_capsule_462x174.png | kleines Bild |
| main_capsule_1232x706.png | Startseite |
| vertical_capsule_748x896.png | Aktionen |
| library_capsule_600x900.png | Bibliothek (Cover) |
| library_hero_3840x1240.png | Bibliothek (Banner) |
| library_logo_1280x720.png | Bibliothek (Logo, transparent) |
| page_background_1438x810.png | Seitenhintergrund |
| community_icon_184x184.png, icon.ico | Symbole |
| ../screenshots/*.png | Screenshots (1920×1080, mind. 5 nötig) |

Texte zum Einfügen: `steam/store/beschreibung.md`.
Fehlt noch: ein **Trailer-Video** (empfohlen, nicht Pflicht) – z. B. mit OBS aufnehmen.

## 7. Prüfung durch Valve
- Shopseite zur Prüfung einreichen (dauert ein paar Tage).
- Build zur Prüfung einreichen.
- Die Seite muss mindestens **2 Wochen** als „Demnächst erhältlich“ sichtbar sein, bevor ihr veröffentlichen dürft.

## Gut zu wissen
- Der Browser-Mehrspieler funktioniert nur auf der claude.ai-Seite, in der Steam-Version ist er ausgeblendet.
- Spielstände liegen unter `%APPDATA%\banana-mountain-desktop` (Windows) bzw. `~/.config/banana-mountain-desktop` (Linux).
- Schrift „Inter“: SIL Open Font License (frei nutzbar, Lizenz liegt bei). three.js und React: MIT-Lizenz.
