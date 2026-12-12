class_name HelpPanel
extends Modal
## Steuerung & Spielablauf (wie Help.tsx).

func _init(e: GameEngine) -> void:
	super(e, "Steuerung")

func signature() -> String:
	return "x"

func fill() -> void:
	btn(list, "Tutorial neu starten", func():
		eng.tut.restart()
		close(), UiTheme.BANANA)
	card("So läuft das Spiel", "1. Banane am Berg nehmen, schälen und an der Bananen-Base verkaufen.\n2. Mit dem Geld einen Sammler an den Bergrand bauen.\n3. Förderband vom orangen Ausgang zur Base oder zu einem Verkaufsstand ziehen.\n4. Maschinen dazwischen bauen: jeder Schritt macht die Banane wertvoller.\n5. Veredeln: Rezept-Maschinen (Leiste „Produktion“) brauchen eine Banane + eine Zutat. Zutaten bestellst du im Zutaten-Shop (Menü → Wirtschaft) und lieferst sie mit der Zutaten-Lieferstation in den blauen Seitentrichter.\n6. Hochwertige Ware per Frachtflughafen ausfliegen (Bonus!) – die letzte Stufe, der Fusions-Kern, füttert den Fusionsreaktor.\nZiel: alle 3.000.000 Bananen aus dem Berg verarbeiten.")
	card("Touch (Tablet & Handy)", "Laufen: Joystick links unten · Knöpfe rechts: Nehmen/Verkaufen, Schälen, Springen\nUmsehen: mit einem Finger wischen · Zoomen: zwei Finger auseinander/zusammen · Drehen: zwei Finger drehen · Neigen: zwei Finger hoch/runter\nBauen: oben „Bauen“ → unten Leiste wählen → Karte antippen → auf den Boden tippen\nFörderband: Finger vom Startfeld aus ziehen · Antippen eines Gebäudes zeigt Infos und Knöpfe\n„Mehrere“: Rahmen aufziehen, um viele Teile auf einmal zu verbessern, zu verschieben oder abzureißen")
	card("Tastatur & Maus", "V – zwischen Laufen und Bauen wechseln\nLaufen: WASD · Leertaste springen · E Banane nehmen / verkaufen · C schälen · Maus ziehen = umsehen\nBauen: Maus ziehen = verschieben · rechte Maus = drehen · Mausrad = zoomen · Q/E drehen\nR drehen · X Abriss · Esc abbrechen · Entf abreißen · Strg+Z rückgängig")
