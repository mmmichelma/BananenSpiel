# 0010 – Gemeinsame Welten (Einladung auch offline)

**Status:** angenommen

## Entscheidung
- Neue Tabelle `bm_invites (owner, guest)` und Datenbank-Funktionen `bm_invite`, `bm_uninvite`, `bm_invites_list`, `bm_world_members`, `bm_world_save_for`; `bm_world_load` erlaubt auch Eingeladene. Alles über Sitzungs-Token, Tabelle ohne direkte Rechte (RLS an).
- Wer eingeladen ist, sieht die Welt unter „Gemeinsame Welten“ und kann **jederzeit** beitreten, auch wenn der Besitzer offline ist.
- Ist der Besitzer online (Gastgeber): Beitritt als Gast, ohne Nachfrage.
- Ist er offline: der Eingeladene lädt den Stand vom Server und betreibt die Welt als Gastgeber (speichert in die Welt des Besitzers). Weitere Eingeladene steigen bei ihm ein.
- Kommt der Besitzer später online, prüft er (Lobby-Präsenz, `host`-Flag), ob jemand seine Welt betreibt, und steigt dort als Gast ein, statt eine zweite Kopie zu starten.

## Grenzen
Verlässt der stellvertretende Gastgeber die Welt, werden Gäste zurück in ihre eigene Welt geschickt (kein automatischer Gastgeber-Wechsel in Online-Welten).
