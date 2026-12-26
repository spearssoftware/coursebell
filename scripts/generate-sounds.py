"""Generate CourseBell's bell/alert sounds into assets/sounds/.

All sounds are original additive/modal synthesis — no licensed audio. Some are
"inspired by" familiar phone sounds (Morse-code SMS beeps, whistle, chiptune)
but none reproduce copyrighted or trademarked audio.

Run from the repo root:  python3 scripts/generate-sounds.py
"""
import wave, struct, math, random

SR = 44100
random.seed(11)


def new(dur):
    return [0.0] * int(dur * SR)


def partial(buf, start, freq, amp, decay, dur=None, phase=0.0):
    """Exponentially decaying sine partial mixed in at start (seconds)."""
    n0 = int(start * SR)
    assert n0 < len(buf), f'partial start {start}s is past the buffer end'
    n = min(int(((dur if dur else decay * 7)) * SR), len(buf) - n0)
    w = 2 * math.pi * freq / SR
    for i in range(n):
        buf[n0 + i] += amp * math.exp(-i / (decay * SR)) * math.sin(w * i + phase)


def noise_burst(buf, start, amp, decay, dur, brightness=0.7):
    """Short filtered-noise strike transient."""
    n0 = int(start * SR)
    assert n0 < len(buf), f'noise_burst start {start}s is past the buffer end'
    n = min(int(dur * SR), len(buf) - n0)
    prev = 0.0
    for i in range(n):
        white = random.uniform(-1, 1)
        hp = white - prev * (1 - brightness)
        prev = white
        buf[n0 + i] += amp * math.exp(-i / (decay * SR)) * hp


def tone(buf, start, dur, f0, amp, harmonics=((1, 1.0),), attack=0.006, release=0.03,
         glide_to=None, vib_hz=0.0, vib_depth=0.0):
    """Sustained tone with raised-cosine edges, optional glide and vibrato."""
    n0 = int(start * SR)
    n = min(int(dur * SR), len(buf) - n0)
    na, nr = int(attack * SR), int(release * SR)
    ph = 0.0
    for i in range(n):
        t = i / SR
        f = f0 if glide_to is None else f0 * (glide_to / f0) ** (t / dur)
        if vib_hz:
            f *= 1 + vib_depth * math.sin(2 * math.pi * vib_hz * t)
        ph += 2 * math.pi * f / SR
        s = sum(a * math.sin(k * ph) for k, a in harmonics)
        e = 1.0
        if i < na:
            e = 0.5 - 0.5 * math.cos(math.pi * i / na)
        if i > n - nr:
            e *= 0.5 - 0.5 * math.cos(math.pi * (n - i) / nr)
        buf[n0 + i] += amp * e * s


def bell_strike(buf, t, f0, amp, ratios, decays, detune=0.004, max_dur=None):
    """One metallic strike: transient + inharmonic partials."""
    noise_burst(buf, t, amp * 0.5, 0.007, 0.025)
    for r, d in zip(ratios, decays):
        f = f0 * r * (1 + random.uniform(-detune, detune))
        partial(buf, t, f, amp / (1 + 0.9 * (r - 1)), d,
                dur=(min(d * 6, max_dur) if max_dur else None),
                phase=random.uniform(0, 2 * math.pi))


def write_wav(name, buf, peak_dbfs=-1.0, fade_out=0.05):
    nfo = min(int(fade_out * SR), len(buf))
    for i in range(nfo):
        buf[-1 - i] *= i / nfo
    peak = max(abs(s) for s in buf) or 1.0
    g = 10 ** (peak_dbfs / 20) / peak
    samples = [max(-32768, min(32767, round(s * g * 32767))) for s in buf]
    w = wave.open(f'assets/sounds/{name}.wav', 'wb')
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(struct.pack('<%dh' % len(samples), *samples))
    w.close()
    print(name, f'{len(samples)/SR:.2f}s')


WARM = ((1, 1.0), (2, 0.22), (3, 0.05))
BEEPY = ((1, 1.0), (3, 0.18))
ROUNDED_SQUARE = ((1, 1.0), (3, 0.25), (5, 0.08))

# ============ ALARM / BELL SOUNDS ============

# School bell: electric bell — rapid clapper rattle over a gong hum
DUR = 3.6
buf = new(DUR)
t = 0.0
while t < 2.8:
    bell_strike(buf, t, 1250, 0.55, [1.0, 1.79, 2.52, 3.36, 4.07],
                [0.05, 0.045, 0.04, 0.03, 0.025])
    t += (1 / 17.0) * (1 + random.uniform(-0.02, 0.02))
partial(buf, 0, 620, 0.25, 1.4, DUR)
partial(buf, 0, 828, 0.18, 1.1, DUR)
write_wav('school_bell', buf, fade_out=0.5)

# Dinner bell: swung hand bell — slower, ringy clangs
DUR = 3.9
buf = new(DUR)
t = 0.0
while t < 2.3:
    amp = random.uniform(0.75, 1.0)
    bell_strike(buf, t, 660, amp, [1.0, 1.51, 2.06, 2.72, 3.55, 4.40],
                [0.55, 0.42, 0.36, 0.28, 0.22, 0.17], max_dur=DUR - t)
    t += (1 / 5.2) * (1 + random.uniform(-0.08, 0.08))
write_wav('dinner_bell', buf, fade_out=0.6)

# Chime: soft two-note ding-dong (G5 -> E5), tubular voicing
DUR = 3.6
buf = new(DUR)
for start, f0 in [(0.0, 784.0), (0.45, 659.3)]:
    noise_burst(buf, start, 0.12, 0.005, 0.015, brightness=0.4)
    for r, d, a in [(1.00, 2.2, 1.00), (2.00, 1.4, 0.30), (2.99, 0.9, 0.15), (4.02, 0.5, 0.06)]:
        partial(buf, start, f0 * r, a, d, DUR - start)
        partial(buf, start, f0 * r * 1.0015, a * 0.4, d, DUR - start)
write_wav('chime', buf, fade_out=0.5)

# Sonar alarm: repeating pings with echo
buf = new(4.0)
for base in (0.0, 1.9):
    for k in range(4):
        st = base + k * 0.42
        partial(buf, st, 830, 1.0, 0.20)
        partial(buf, st, 1245, 0.30, 0.09)
        partial(buf, st + 0.16, 830, 0.30, 0.25)
write_wav('sonar_alarm', buf, fade_out=0.4)

# Classic alarm: escalating digital beep groups
buf = new(3.4)
t = 0.0
for amp in [0.45, 0.62, 0.8, 1.0]:
    for k in range(4):
        tone(buf, t, 0.065, 1240, amp, BEEPY, attack=0.003, release=0.01)
        t += 0.13
    t += 0.32
write_wav('classic_alarm', buf)

# Melodic alarm: gentle plucked motif
buf = new(3.2)
for f, st in [(523, 0.0), (659, 0.35), (784, 0.7), (1047, 1.05), (784, 1.5), (659, 1.85), (523, 2.2)]:
    for k, (a, d) in enumerate([(1.0, 0.5), (0.4, 0.3), (0.18, 0.2), (0.08, 0.14)], start=1):
        partial(buf, st, f * k, a, d)
write_wav('melodic_alarm', buf, fade_out=0.4)

# ============ WARNING SOUNDS ============

# Double beep
buf = new(0.55)
tone(buf, 0.00, 0.10, 950, 1.0, WARM)
tone(buf, 0.17, 0.10, 950, 1.0, WARM)
write_wav('double_beep', buf)

# Up and down: short rise-and-fall sweep
buf = new(0.75)
tone(buf, 0.0, 0.30, 640, 1.0, WARM, glide_to=980, release=0.005)
tone(buf, 0.30, 0.32, 980, 1.0, WARM, attack=0.005, glide_to=620)
write_wav('up_and_down', buf)

# Retro SMS: Morse code for "SMS" (... -- ...)
buf = new(1.9)
DIT, F = 0.065, 1320
t = 0.0
for sym in '...|--|...':
    if sym == '|':
        t += DIT * 2
        continue
    d = DIT if sym == '.' else DIT * 3
    tone(buf, t, d, F, 1.0, BEEPY, attack=0.004, release=0.01)
    t += d + DIT
write_wav('retro_sms', buf)

# Soft triple: ascending marimba arpeggio (G5 B5 D6)
buf = new(1.4)
for i, f in enumerate([784, 988, 1175]):
    st = i * 0.14
    partial(buf, st, f, 1.0, 0.30)
    partial(buf, st, f * 3.9, 0.22, 0.10)
    partial(buf, st, f * 9.2, 0.06, 0.05)
write_wav('soft_triple', buf)

# Whistle: two-phrase human whistle with vibrato
buf = new(1.15)
tone(buf, 0.00, 0.32, 1400, 1.0, ((1, 1.0),), attack=0.03, release=0.04,
     glide_to=1900, vib_hz=5.5, vib_depth=0.012)
tone(buf, 0.46, 0.48, 1900, 1.0, ((1, 1.0),), attack=0.03, release=0.08,
     glide_to=1320, vib_hz=5.5, vib_depth=0.015)
noise_burst(buf, 0.0, 0.03, 0.4, 1.0, brightness=0.9)
write_wav('whistle', buf)

# 8-bit: chiptune arpeggio — rounded-square timbre, lowered pitch and level
buf = new(0.6)
t = 0.0
for f, d in [(784, 0.05), (988, 0.05), (1175, 0.05), (1568, 0.22)]:
    tone(buf, t, d, f, 0.9, ROUNDED_SQUARE, attack=0.003, release=0.012,
         vib_hz=(6.0 if d > 0.1 else 0), vib_depth=0.01)
    t += d
write_wav('eight_bit', buf, peak_dbfs=-5.0)

# ============ PRO SOUNDS ============
# Appended after the free sounds: the RNG runs in sequence, so adding sounds
# here leaves the files above byte-for-byte unchanged.

# Church bell: two slow strikes of a large tuned bell (hum, prime, tierce,
# quint, nominal)
DUR = 3.8
buf = new(DUR)
for st in (0.0, 1.5):
    bell_strike(buf, st, 330, 0.9, [0.5, 1.0, 1.19, 1.5, 2.0, 2.5, 3.0],
                [1.6, 1.1, 0.9, 0.7, 0.6, 0.4, 0.3], max_dur=DUR - st)
write_wav('church_bell', buf, fade_out=0.6)

# Hand bell: three bright, clean strikes
DUR = 2.6
buf = new(DUR)
for st in (0.0, 0.42, 0.84):
    bell_strike(buf, st, 880, 0.8, [1.0, 2.0, 3.01, 4.2, 5.4],
                [0.8, 0.5, 0.35, 0.22, 0.15], detune=0.002, max_dur=DUR - st)
write_wav('hand_bell', buf, fade_out=0.5)

# Ship's bell: two pairs of strikes
DUR = 3.0
buf = new(DUR)
for st in (0.0, 0.3, 1.1, 1.4):
    bell_strike(buf, st, 1050, 0.8, [1.0, 1.48, 2.1, 2.9, 3.8],
                [0.7, 0.5, 0.35, 0.25, 0.18], max_dur=DUR - st)
write_wav('ship_bell', buf, fade_out=0.5)

# Temple bell: one deep strike with a slow beat between close partials
DUR = 3.8
buf = new(DUR)
noise_burst(buf, 0.0, 0.25, 0.01, 0.04, brightness=0.3)
for f, a, d in [(196, 1.0, 1.6), (197.4, 0.8, 1.6), (541, 0.45, 0.9), (1058, 0.2, 0.5), (1750, 0.08, 0.3)]:
    partial(buf, 0.0, f, a, d, DUR)
write_wav('temple_bell', buf, fade_out=0.8)

# Bike bell: two quick thumb-lever rings
DUR = 1.3
buf = new(DUR)
for base in (0.0, 0.45):
    t = base
    while t < base + 0.24:
        bell_strike(buf, t, 2100, 0.6, [1.0, 1.6, 2.3, 3.1],
                    [0.09, 0.06, 0.04, 0.03], max_dur=DUR - t)
        t += 1 / 26.0
write_wav('bike_bell', buf, fade_out=0.3)

# Wind chime: loose tubes knocking on a pentatonic scale
DUR = 3.0
buf = new(DUR)
notes = [1047, 1175, 1319, 1568, 1760, 2093]
t = 0.0
while t < 1.9:
    f0 = random.choice(notes)
    noise_burst(buf, t, 0.05, 0.004, 0.01, brightness=0.5)
    for r, d, a in [(1.0, 0.9, 0.7), (2.76, 0.4, 0.2), (5.4, 0.2, 0.06)]:
        partial(buf, t, f0 * r, a * random.uniform(0.6, 1.0), d, DUR - t)
    t += random.uniform(0.12, 0.32)
write_wav('wind_chime', buf, fade_out=0.6)

# Glass chime: three clear, high tones
DUR = 2.6
buf = new(DUR)
for st, f0 in [(0.0, 1568), (0.25, 2093), (0.5, 2637)]:
    for r, d, a in [(1.0, 1.0, 1.0), (2.32, 0.45, 0.18), (4.25, 0.2, 0.06)]:
        partial(buf, st, f0 * r, a, d, DUR - st)
write_wav('glass_chime', buf, fade_out=0.5)

# Marimba: a low wooden phrase that falls and rises (C5 G4 A4 E5)
DUR = 1.8
buf = new(DUR)
for i, f in enumerate([523, 392, 440, 659]):
    st = i * 0.2
    partial(buf, st, f, 1.0, 0.35)
    partial(buf, st, f * 3.9, 0.25, 0.09)
    partial(buf, st, f * 9.2, 0.05, 0.04)
write_wav('marimba', buf, fade_out=0.4)

# Music box: plucked comb teeth, a short original figure
DUR = 2.8
buf = new(DUR)
for st, f in [(0.0, 1319), (0.22, 1568), (0.44, 1976), (0.66, 1760), (0.98, 1568), (1.2, 2349)]:
    partial(buf, st, f, 0.8, 0.6, DUR - st)
    partial(buf, st, f * 2.0, 0.15, 0.25, DUR - st)
    partial(buf, st, f * 5.1, 0.05, 0.08, DUR - st)
write_wav('music_box', buf, fade_out=0.5)

# Door chime: three descending tubular notes (E5 C5 G4)
DUR = 3.2
buf = new(DUR)
for start, f0 in [(0.0, 659.3), (0.4, 523.3), (0.8, 392.0)]:
    noise_burst(buf, start, 0.1, 0.005, 0.015, brightness=0.4)
    for r, d, a in [(1.00, 1.8, 1.00), (2.00, 1.1, 0.25), (2.99, 0.7, 0.12)]:
        partial(buf, start, f0 * r, a, d, DUR - start)
write_wav('door_chime', buf, fade_out=0.5)

# Digital alarm: fast high bip-bip pairs
buf = new(2.3)
t = 0.0
for _ in range(4):
    for _ in range(2):
        tone(buf, t, 0.05, 2400, 1.0, BEEPY, attack=0.002, release=0.008)
        t += 0.09
    t += 0.38
write_wav('digital_alarm', buf)

# Pulse alarm: a low tone pulsing on and off
buf = new(2.0)
for k in range(6):
    tone(buf, k * 0.3, 0.18, 520, 1.0, WARM, attack=0.02, release=0.04)
write_wav('pulse_alarm', buf)

# Buzzer: two harsh low buzzes
buf = new(1.4)
BUZZ = tuple((k, 1.0 / k) for k in range(1, 16, 2))
tone(buf, 0.0, 0.5, 150, 1.0, BUZZ, attack=0.004, release=0.02)
tone(buf, 0.7, 0.5, 150, 1.0, BUZZ, attack=0.004, release=0.02)
write_wav('buzzer', buf, peak_dbfs=-4.0)

# Siren sweep: two rising and falling sweeps
buf = new(3.3)
for base in (0.0, 1.6):
    tone(buf, base, 0.8, 600, 1.0, WARM, attack=0.02, release=0.005, glide_to=1400)
    tone(buf, base + 0.8, 0.8, 1400, 1.0, WARM, attack=0.005, release=0.04, glide_to=600)
write_wav('siren_sweep', buf, peak_dbfs=-3.0)

# Arcade coin: a quick three-note chip pickup (G5 D6 G6)
buf = new(0.6)
t = 0.0
for f, d in [(784, 0.05), (1175, 0.05), (1568, 0.3)]:
    tone(buf, t, d, f, 0.9, ROUNDED_SQUARE, attack=0.003, release=0.02)
    t += d
write_wav('arcade_coin', buf, peak_dbfs=-5.0)

# Laser: three fast falling zaps
buf = new(0.9)
for k in range(3):
    tone(buf, k * 0.28, 0.22, 2400, 1.0, BEEPY, attack=0.002, release=0.03, glide_to=300)
write_wav('laser', buf, peak_dbfs=-3.0)

# Slide whistle: up, then down, with a little wobble
buf = new(1.4)
tone(buf, 0.0, 0.7, 500, 1.0, ((1, 1.0),), attack=0.03, release=0.01,
     glide_to=1800, vib_hz=6.0, vib_depth=0.01)
tone(buf, 0.7, 0.55, 1800, 1.0, ((1, 1.0),), attack=0.01, release=0.08,
     glide_to=700, vib_hz=6.0, vib_depth=0.01)
noise_burst(buf, 0.0, 0.02, 0.5, 1.2, brightness=0.9)
write_wav('slide_whistle', buf)

# Boing: a springy rising wobble
buf = new(0.8)
tone(buf, 0.0, 0.75, 180, 1.0, WARM, attack=0.004, release=0.2,
     glide_to=420, vib_hz=14.0, vib_depth=0.09)
write_wav('boing', buf)
