# 0005 – Größere Halle mit Migration alter Spielstände

**Kontext:** Mehr Platz für Fabrik, Straßen und Stände.
**Entscheidung:** Halle 256×224 (vorher 192×168). Der Berg bleibt oben, `PILE_CX` = 128. Alte Spielstände werden beim Laden verschoben (`migrateMap`): seitlich zentriert, in der Höhe nicht.
**Folgen:** Wird die Halle wieder geändert, muss `migrateMap` den neuen Versatz kennen, sonst verrutschen Gebäude gegen den Berg. Spielstände aus größeren Hallen werden abgelehnt.
