# 0007 – Bau-Manager schiebt nur vorhandene Sammler

**Kontext:** Sammler werden leer, wenn der Berg zurückweicht; der Spieler muss sie sonst von Hand nachsetzen.
**Entscheidung:** Der Bau-Manager (80.000 $) baut nichts Neues. Alle 4 s sucht er einen Sammler ohne Bananen in Reichweite und setzt ihn so nah wie möglich an die Bergmitte. Das Band davor bleibt unangetastet, ein neues Stück verbindet den neuen Platz mit der alten Linie (BFS über freie Felder, nie frontal in ein Band).
**Folgen:** Eine frühere Version baute neue Sammler und riss Bandlinien ab; das wurde verworfen. Bei Geldmangel wartet er, ohne etwas abzubauen.
