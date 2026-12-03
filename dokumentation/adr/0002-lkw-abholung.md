# 0002 – Erlös über LKW-Abholung und Marktsättigung

**Kontext:** Verkäufe sollten realistisch wirken; ein Stapel gleicher Verkaufszentren sollte nicht besser sein als das Raumhafen-Zentrum.
**Entscheidung:** Fabrik-Verkäufe zählen sofort in die Statistik, das Geld liegt aber als `pend` am Stand, bis ein LKW abholt (`TRUCK_EVERY`: 8–30 s je Standtyp, Base 20 s). Gleiche Stände sättigen den Markt (−10 % je Stand, mind. ×0,4), der Raumhafen zahlt ×1,5. Handverkäufe zahlen sofort.
**Folgen:** Beim Abriss wird wartendes Geld ausgezahlt. Tests, die Geld messen, müssen `pend` mitzählen. Der LKW ist rein visuell (`Yard.callTruck`).
