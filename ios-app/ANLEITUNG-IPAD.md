# Banana Mountain als iPad-App

Eine fertige iPad-Datei (.ipa) kann man nur auf einem **Mac mit Xcode** bauen –
Apple erlaubt das nicht unter Windows oder Linux. Dieses Projekt ist dafür vorbereitet.

## Bauen auf einem Mac
1. Xcode aus dem App Store installieren (kostenlos).
2. Die Spieldatei ist schon drin (`ios/App/App/public/index.html`).
   Nur wenn du eine neuere Version einspielen willst, im Ordner `ios-app` ausführen:
   ```
   npm install
   npm run sync
   ```
3. `ios/App/App.xcodeproj` in Xcode öffnen.
4. Links auf „App“ klicken → „Signing & Capabilities“ → bei „Team“ die eigene Apple-ID wählen
   (eine kostenlose Apple-ID reicht zum Testen auf dem eigenen iPad).
5. iPad per Kabel anschließen, oben als Ziel auswählen und auf ▶ drücken.
6. Auf dem iPad: Einstellungen → Allgemein → VPN & Geräteverwaltung → dem Entwickler vertrauen.

Mit kostenloser Apple-ID läuft die App 7 Tage, danach einfach in Xcode neu installieren.

## Ohne Mac
Den Spiel-Link in **Safari** öffnen → Teilen-Knopf → **„Zum Home-Bildschirm“**.
Dann startet das Spiel wie eine App über ein eigenes Symbol.
