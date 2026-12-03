# 0003 – Skilltree und Level-Kurve

**Kontext:** Spieler sollen nicht alles sofort bauen können; es braucht Langzeitmotivation und klare Progression.
**Entscheidung:** Level steigt mit verkauften Bananen: `levelStart(L) = 50·(L−1)²`. Jedes Level gibt 4 Skillpunkte. 44 Knoten in 5 Ästen schalten Gebäude frei, mit Voraussetzungen. Gating gilt nur mit `stats.skillGate` (neue Spiele und per Knopf in alten Spielständen); Kreativmodus ist ausgenommen. Beim Einschalten bleiben bereits gebaute Gebäude samt Vorstufen freigeschaltet.
**Folgen:** Die ganze Kurve hängt an `LEVEL_K` und `SKILL_POINTS` (früher 10.000 je Level, zu langsam). Der volle Baum (~700 Punkte) ist mit ca. 1,5 Mio verkauften Bananen erreichbar.
