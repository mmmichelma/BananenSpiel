# 0004 – Start-Speicher statt Pflicht-Akku

**Kontext:** Strom war am Anfang zu hart; Akkus als Pflichtkauf bremsten den Einstieg.
**Entscheidung:** Jede Welt hat 50 kWh eingebauten Speicher (`stats.freeStore`), einmalig voll geladen (`storeFilled`). Das gilt auch für alte Spielstände, weil der Standardwert in `stats` beim Laden einfließt. Akku-Gebäude erweitern ihn weiter.
**Folgen:** Ein Spieltag dauert 10 Minuten, der Speicher leert sich deshalb nur langsam. Tests, die Strommangel prüfen, setzen `freeStore = 0`.
