class_name Fmt
extends RefCounted
## Zahlen schön anzeigen (wie src/ui/format.ts und formatMoney)

static func en() -> bool:
	return TranslationServer.get_locale().begins_with("en")

## Dezimalzahl mit Komma (deutsch) oder Punkt (englisch)
static func dec(s: String) -> String:
	return s if en() else s.replace(".", ",")

static func _group(n: int, sep := "") -> String:
	if sep == "":
		sep = "," if en() else "."
	var s := str(absi(n))
	var out := ""
	while s.length() > 3:
		out = sep + s.substr(s.length() - 3) + out
		s = s.substr(0, s.length() - 3)
	return ("-" if n < 0 else "") + s + out

static func money(v: float) -> String:
	if v >= 1e9:
		return "$" + dec("%.2f" % (v / 1e9)) + ("B" if en() else " Mrd.")
	if v >= 1e6:
		return "$" + dec("%.2f" % (v / 1e6)) + ("M" if en() else " Mio.")
	if v >= 1000:
		return "$" + _group(floori(v))
	if v >= 100:
		return "$" + str(floori(v))
	return "$" + dec("%.2f" % v)

static func int_(n: float) -> String:
	return _group(floori(n))

static func num(n: float, digits := 1) -> String:
	if n >= 1000:
		return int_(n)
	return dec(("%." + str(digits) + "f") % n)

static func time(sec: float) -> String:
	if is_inf(sec) or is_nan(sec) or sec < 0:
		return "–"
	var s := floori(sec)
	var h := s / 3600
	var m := (s % 3600) / 60
	s = s % 60
	if h > 99:
		return "%d Tage" % (h / 24)
	return "%d:%02d:%02d h" % [h, m, s] if h > 0 else "%d:%02d min" % [m, s]
