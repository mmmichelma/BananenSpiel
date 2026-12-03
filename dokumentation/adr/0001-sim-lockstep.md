# 0001 – Deterministische Sim mit Lockstep

**Kontext:** Mehrere Spieler sollen dieselbe Fabrik bauen, ohne dass der Server die Sim rechnet.
**Entscheidung:** Die Sim läuft mit festen 20 Schritten/s ohne Zufall aus der Umgebung. Spieleraktionen sind Befehle (`Cmd`), die auf allen Geräten im selben Takt angewendet werden. `simHash` prüft den Gleichschritt.
**Folgen:** Neue Spielregeln müssen deterministisch sein (keine `Math.random`, keine Uhrzeit). Zustand muss in `serialize()` stehen, abgeleitete Caches (z. B. Stand-Zähler, gemessene Raten) nicht. Neue Statistikfelder bekommen Standardwerte, damit alte Spielstände laden.
