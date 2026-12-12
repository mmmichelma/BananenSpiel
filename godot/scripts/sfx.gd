extends Node
## Einfache, im Code erzeugte Geräusche (keine Audiodateien nötig).

var streams := {}
var players: Array[AudioStreamPlayer] = []

func _ready() -> void:
	streams["grab"] = _make(0.12, func(t, i): return (randf() * 2.0 - 1.0) * exp(-t * 40.0) * 0.6 + sin(t * 900.0) * exp(-t * 30.0) * 0.3)
	streams["peel"] = _make(0.22, func(t, i): return (randf() * 2.0 - 1.0) * (0.25 + 0.25 * sin(t * 120.0)) * exp(-t * 9.0))
	streams["sell"] = _make(0.35, func(t, i): return (sin(t * TAU * 1318.0) * (1.0 if t < 0.09 else 0.0) + sin(t * TAU * 1760.0) * (1.0 if t >= 0.09 else 0.0)) * exp(-t * 7.0) * 0.35)
	streams["buy"] = _make(0.3, func(t, i): return sin(t * TAU * (660.0 + t * 900.0)) * exp(-t * 8.0) * 0.3)
	for k in 6:
		var p := AudioStreamPlayer.new()
		add_child(p)
		players.append(p)

func _make(dur: float, f: Callable) -> AudioStreamWAV:
	var rate := 22050
	var n := int(dur * rate)
	var data := PackedByteArray()
	data.resize(n * 2)
	for i in n:
		var v: float = clampf(f.call(float(i) / rate, i), -1.0, 1.0)
		data.encode_s16(i * 2, int(v * 32000.0))
	var s := AudioStreamWAV.new()
	s.format = AudioStreamWAV.FORMAT_16_BITS
	s.mix_rate = rate
	s.data = data
	return s

func play(name: String) -> void:
	if not streams.has(name):
		return
	for p in players:
		if not p.playing:
			p.stream = streams[name]
			p.pitch_scale = randf_range(0.93, 1.07)
			p.play()
			return
