# Banana Mountain als iPad-App (nur iPad, Querformat)

Eine fertige iPad-Datei (.ipa) kann man nur auf einem **Mac mit Xcode** bauen –
Apple erlaubt das nicht unter Windows oder Linux. Dieses Projekt ist dafür vorbereitet.

## Bauen auf einem Mac
1. Xcode aus dem App Store installieren (kostenlos).
2. Die aktuelle Spieldatei (mit Login, Freunden und Online-Mehrspieler) liegt schon in `www/index.html`.
   Einmalig im Ordner `ios-app` im Terminal ausführen:
   ```
   npm install
   npm run sync
   ```
   (`npm run update` holt eine neu gebaute Online-Version aus dem Hauptordner.)
3. `ios/App/App.xcodeproj` in Xcode öffnen.
4. Links auf „App“ klicken → „Signing & Capabilities“ → bei „Team“ die eigene Apple-ID wählen
   (eine kostenlose Apple-ID reicht zum Testen auf dem eigenen iPad).
5. iPad per Kabel anschließen, oben als Ziel auswählen und auf ▶ drücken.
6. Auf dem iPad: Einstellungen → Allgemein → VPN & Geräteverwaltung → dem Entwickler vertrauen.

Mit kostenloser Apple-ID läuft die App 7 Tage, danach einfach in Xcode neu installieren.

## Ohne Mac
Den Spiel-Link in **Safari** öffnen → Teilen-Knopf → **„Zum Home-Bildschirm“**.
Dann startet das Spiel wie eine App über ein eigenes Symbol.
