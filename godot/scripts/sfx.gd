extends Node
## Geräusche und Hintergrundmusik – alles im Code erzeugt, keine Audiodateien.
## Die Musik ist der „Fabrik-Groove“ der Website (Akkorde, Bass, Arpeggio, Marimba, Schlagzeug),
## einmal im Hintergrund als Schleife berechnet.

const RATE := 22050
var streams := {}
var players: Array[AudioStreamPlayer] = []
var volume := 0.8:
	set(v):
		volume = v
		for p in players:
			p.volume_db = linear_to_db(maxf(0.0001, v))
var music: AudioStreamPlayer
var music_on := true
var music_vol := 0.5
var _thread: Thread
var _last := {}

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	var nz := func(): return randf() * 2.0 - 1.0
	streams["grab"] = _make(0.12, func(t): return nz.call() * exp(-t * 40.0) * 0.6 + sin(t * 900.0) * exp(-t * 30.0) * 0.3)
	streams["peel"] = _make(0.22, func(t): return nz.call() * (0.25 + 0.25 * sin(t * 120.0)) * exp(-t * 9.0))
	streams["sell"] = _make(0.35, func(t): return (sin(t * TAU * 1318.0) if t < 0.09 else sin(t * TAU * 1760.0)) * exp(-t * 7.0) * 0.35)
	streams["buy"] = _make(0.3, func(t): return sin(t * TAU * (660.0 + t * 900.0)) * exp(-t * 8.0) * 0.3)
	streams["build"] = _make(0.25, func(t): return (sin(t * TAU * 140.0 * (1.0 - t)) * 0.6 + nz.call() * 0.3) * exp(-t * 16.0))
	streams["demolish"] = _make(0.45, func(t): return nz.call() * exp(-t * 7.0) * 0.5 * (0.6 + 0.4 * sin(t * 60.0)))
	streams["upgrade"] = _make(0.4, func(t): return sin(t * TAU * (523.0 if t < 0.1 else (659.0 if t < 0.2 else 784.0))) * exp(-fmod(t, 0.1) * 12.0) * 0.3)
	streams["click"] = _make(0.05, func(t): return sin(t * TAU * 1200.0) * exp(-t * 90.0) * 0.3)
	streams["fanfare"] = _make(0.9, func(t):
		var n: float = [523.25, 659.25, 783.99, 1046.5][mini(3, int(t / 0.15))]
		return (sin(t * TAU * n) + 0.3 * sin(t * TAU * n * 2.0)) * exp(-fmod(t, 0.15) * 4.0) * 0.22 * (1.0 if t < 0.75 else (0.9 - t) / 0.15))
	for k in 8:
		var p := AudioStreamPlayer.new()
		add_child(p)
		players.append(p)
	music = AudioStreamPlayer.new()
	add_child(music)
	if not DisplayServer.get_name() == "headless":
		_thread = Thread.new()
		_thread.start(_render_music)

func _make(dur: float, f: Callable) -> AudioStreamWAV:
	var n := int(dur * RATE)
	var data := PackedByteArray()
	data.resize(n * 2)
	for i in n:
		var v: float = clampf(f.call(float(i) / RATE), -1.0, 1.0)
		data.encode_s16(i * 2, int(v * 32000.0))
	var s := AudioStreamWAV.new()
	s.format = AudioStreamWAV.FORMAT_16_BITS
	s.mix_rate = RATE
	s.data = data
	return s

func play(name: String) -> void:
	if not streams.has(name) or volume <= 0.001:
		return
	# dasselbe Geräusch nicht 20× pro Sekunde
	var now := Time.get_ticks_msec()
	if now - int(_last.get(name, -1000)) < 60:
		return
	_last[name] = now
	for p in players:
		if not p.playing:
			p.stream = streams[name]
			p.pitch_scale = randf_range(0.93, 1.07)
			p.play()
			return

func set_music(on: bool, vol: float) -> void:
	music_on = on
	music_vol = vol
	if music == null:
		return
	music.volume_db = linear_to_db(maxf(0.0001, vol * 0.9))
	if on and vol > 0.001 and music.stream != null and not music.playing:
		music.play()
	elif (not on or vol <= 0.001) and music.playing:
		music.stop()

func _music_ready(w: AudioStreamWAV) -> void:
	music.stream = w
	if _thread:
		_thread.wait_to_finish()
		_thread = null
	set_music(music_on, music_vol)

# ---------------------------------------------------------------- Musik berechnen (wie src/ui/music.ts)
const BPM := 96.0
const CHORDS := [[48, [60, 64, 67, 71, 74]], [45, [57, 60, 64, 67, 72]], [41, [57, 60, 65, 69, 72]], [43, [55, 59, 62, 64, 71]]]
const SCALE := [60, 62, 64, 67, 69, 72, 74, 76, 79]

static func _midi(n: float) -> float:
	return 440.0 * pow(2.0, (n - 69.0) / 12.0)

static func _phrase(seed: int) -> Array:
	var s := seed
	var r := func() -> float:
		s = (s * 16807) % 2147483647
		return float(s) / 2147483647.0
	var out: Array = []
	var idx := 4
	for i in 32:
		var x: float = r.call()
		var on := x < 0.75 if i % 4 == 0 else (x < 0.4 if i % 2 == 0 else x < 0.12)
		if not on:
			out.append(-1)
			continue
		idx = clampi(idx + roundi((r.call() - 0.5) * 4.0), 0, SCALE.size() - 1)
		out.append(SCALE[idx])
	return out

## Ton in den Puffer addieren: Welle (0 Sinus, 1 Dreieck, 2 weiche Säge), Hüllkurve Anstieg/Abklingen
static func _note(buf: PackedFloat32Array, start: int, f: float, dur: float, peak: float, a: float, wave: int) -> void:
	var n := int((a + dur) * RATE)
	var ph := 0.0
	var dp := f / RATE
	var na := maxi(1, int(a * RATE))
	var k := 6.9 / maxf(0.01, dur * RATE)
	for i in n:
		var j := start + i
		if j >= buf.size():
			j -= buf.size()
		var e := float(i) / na if i < na else exp(-(i - na) * k)
		var v: float
		if wave == 0:
			v = sin(ph * TAU)
		elif wave == 1:
			v = 1.0 - 4.0 * absf(ph - 0.5)
		else:
			v = sin(ph * TAU) + 0.5 * sin(ph * TAU * 2.0) + 0.33 * sin(ph * TAU * 3.0)
		buf[j] += v * e * peak
		ph += dp
		if ph >= 1.0:
			ph -= 1.0

static func _drum(buf: PackedFloat32Array, start: int, kind: int) -> void:
	var n := int(0.3 * RATE)
	var ph := 0.0
	var lp := 0.0
	var prev := 0.0
	for i in n:
		var j := (start + i) % buf.size()
		var t := float(i) / RATE
		var v := 0.0
		if kind == 0: # Kick
			var f := 130.0 * pow(42.0 / 130.0, minf(1.0, t / 0.14))
			ph += f / RATE
			v = sin(ph * TAU) * exp(-t * 14.0) * 0.5
		else:
			var w := randf() * 2.0 - 1.0
			var hp := w - prev # Hochpass: nur das Zischen
			prev = w
			lp += (w - lp) * 0.5
			if kind == 1: # Snare
				v = (lp * 0.6 + hp * 0.3) * exp(-t * 22.0) * 0.32
			elif kind == 2: # Hi-Hat
				v = hp * exp(-t * 70.0) * 0.07
			else: # Shaker
				v = hp * minf(1.0, t / 0.01) * exp(-t * 40.0) * 0.035
		buf[j] += v

func _render_music() -> void:
	var six := 60.0 / BPM / 4.0
	var bars := 16
	var total := int(bars * 16 * six * RATE)
	var buf := PackedFloat32Array()
	buf.resize(total)
	var phrases := [_phrase(11), _phrase(23), _phrase(11), _phrase(37)]
	for s in bars * 16:
		var bar := s / 16
		var pos := s % 16
		var t0 := int(s * six * RATE)
		var ch: Array = CHORDS[bar % 4]
		var section := 0 if bar < 4 else (1 if bar < 12 else 2)
		if pos == 0:
			for k in 4:
				_note(buf, t0, _midi(ch[1][k]), six * 16.0 * 0.55, 0.022, 0.5, 2)
		if section != 0 and pos in [0, 6, 8, 11, 14]:
			var n: int = ch[0] + 7 if pos == 14 else ch[0]
			_note(buf, t0, _midi(n), six * (3.0 if pos == 0 else 1.6), 0.15, 0.005, 1)
			_note(buf, t0, _midi(n - 12), six * 2.0, 0.11, 0.005, 0)
		if pos % 2 == 0:
			var notes: Array = ch[1]
			var n2: int = notes[(pos / 2 + bar) % notes.size()] + 12
			_note(buf, t0, _midi(n2), 0.22, 0.03, 0.004, 1)
		if section >= 1:
			var ph: Array = phrases[(bar / 2) % 4]
			var m: int = ph[(bar % 2) * 16 + pos]
			if m >= 0:
				_note(buf, t0, _midi(m), 0.35, 0.07, 0.003, 0)
				_note(buf, t0, _midi(m) * 4.0, 0.08, 0.012, 0.002, 0)
		if section == 1:
			if pos == 0 or pos == 8 or (pos == 10 and bar % 2 == 1):
				_drum(buf, t0, 0)
			if pos == 4 or pos == 12:
				_drum(buf, t0, 1)
			if pos % 2 == 1:
				_drum(buf, t0, 2)
		elif pos % 4 == 2:
			_drum(buf, t0, 3)
	# Hall: zwei leise Echos (wie ein kleiner Raum)
	var d1 := int(0.19 * RATE)
	var d2 := int(0.31 * RATE)
	var out := buf.duplicate()
	for i in total:
		out[i] += buf[(i - d1 + total) % total] * 0.22 + buf[(i - d2 + total) % total] * 0.14
	var mx := 0.0001
	for v in out:
		mx = maxf(mx, absf(v))
	var g := 0.8 / mx
	var data := PackedByteArray()
	data.resize(total * 2)
	for i in total:
		data.encode_s16(i * 2, int(clampf(out[i] * g, -1.0, 1.0) * 32000.0))
	var w := AudioStreamWAV.new()
	w.format = AudioStreamWAV.FORMAT_16_BITS
	w.mix_rate = RATE
	w.data = data
	w.loop_mode = AudioStreamWAV.LOOP_FORWARD
	w.loop_end = total
	call_deferred("_music_ready", w)
