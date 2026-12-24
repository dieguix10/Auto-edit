"""Compone y sintetiza la música de AutoCut. Todo sale de este archivo: no usa muestras ni obras de nadie.

    pip install numpy scipy    (y ffmpeg en el PATH)
    python tools/compose_music.py [pista ...]

Cada pista es un bucle exacto: las colas que pasan del final vuelven a entrar por el principio,
y se añade un cuarto de segundo repetido para que el salto no dependa del retardo del códec.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

SR = 44100
OUT = Path(__file__).resolve().parent.parent / "public"
NOTES = {n: i for i, n in enumerate(["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"])}


def hz(note):
    """'A3' -> 220.0"""
    name, octave = note[:-1], int(note[-1])
    return 440.0 * 2 ** ((NOTES[name] + 12 * (octave + 1) - 69) / 12)


def env(n, a, d, s, r_len):
    """Envolvente ADSR; r_len es la parte final de n."""
    e = np.full(n, float(s))
    a_n, d_n, r_n = int(a * SR), int(d * SR), int(r_len * SR)
    a_n = min(a_n, n)
    e[:a_n] = np.linspace(0, 1, a_n, endpoint=False)
    end = min(n, a_n + d_n)
    if end > a_n:
        e[a_n:end] = s + (1 - s) * np.exp(-5 * np.linspace(0, 1, end - a_n))
    r_n = min(r_n, n)
    if r_n:
        e[-r_n:] *= np.linspace(1, 0, r_n) ** 1.5
    return e


def filt(x, kind, freq, order=2):
    return sosfilt(butter(order, freq, kind, fs=SR, output="sos"), x, axis=0)


def saw(f, n, phase=0.0):
    """Diente de sierra con polyBLEP para que no chirríe en agudos."""
    dt = f / SR
    p = (phase + dt * np.arange(n)) % 1.0
    y = 2 * p - 1
    m = p < dt
    t = p[m] / dt
    y[m] -= t + t - t * t - 1
    m = p > 1 - dt
    t = (p[m] - 1) / dt
    y[m] -= t * t + t + t + 1
    return y


def sweep_filter(x, start, end, tau):
    """Filtro paso bajo cuyo corte cae con el tiempo: mezcla de varias versiones filtradas."""
    steps = np.geomspace(start, end, 5)
    versions = [filt(x, "low", min(f, 18000)) for f in steps]
    pos = 4 * (1 - np.exp(-np.arange(len(x)) / SR / tau))
    out = np.zeros_like(x)
    for i, v in enumerate(versions):
        out += v * np.clip(1 - np.abs(pos - i), 0, 1)
    return out


class Song:
    def __init__(self, name, bpm, bars, seed):
        self.name, self.bpm, self.bars = name, bpm, bars
        self.beat = 60 / bpm
        self.n = int(round(bars * 4 * self.beat * SR))
        self.buses = {}
        self.rng = np.random.default_rng(seed)
        self.kicks = []

    def add(self, bus, at_beats, sound, gain=1.0, pan=0.0):
        """Suma un sonido en el pulso indicado; lo que sobra del final vuelve al principio."""
        if bus not in self.buses:
            self.buses[bus] = np.zeros((self.n, 2))
        if sound.ndim == 1:
            angle = (pan + 1) * np.pi / 4
            sound = np.stack([sound * np.cos(angle), sound * np.sin(angle)], 1) * 1.2
        i = int(round(at_beats * self.beat * SR))
        idx = np.arange(i, i + len(sound)) % self.n
        np.add.at(self.buses[bus], idx, sound * gain)

    # --- percusión ---
    def kick(self, at, gain=1.0, deep=45, punch=150, length=0.38):
        n = int(length * SR)
        t = np.arange(n) / SR
        f = deep + (punch - deep) * np.exp(-t * 32)
        body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 8.5)
        click = filt(self.rng.normal(size=n), "high", 2500) * np.exp(-t * 320) * 0.25
        self.add("drums", at, np.tanh((body + click) * 1.5) * 0.85, gain)
        self.kicks.append(at)

    def snare(self, at, gain=1.0, tone=190, length=0.24, bright=1800):
        n = int(length * SR)
        t = np.arange(n) / SR
        noise = filt(self.rng.normal(size=n), "high", bright) * np.exp(-t * 19)
        body = np.sin(2 * np.pi * tone * t) * np.exp(-t * 30)
        self.add("snare", at, noise * 0.34 + body * 0.5, gain)

    def clap(self, at, gain=1.0):
        n = int(0.3 * SR)
        t = np.arange(n) / SR
        e = sum(np.where(t >= d, np.exp(-(t - d) * 130), 0) for d in (0, 0.011, 0.021)) + np.where(t >= 0.03, np.exp(-(t - 0.03) * 20), 0)
        noise = filt(filt(self.rng.normal(size=n), "high", 900), "low", 6500)
        self.add("snare", at, noise * e * 0.36, gain)

    def hat(self, at, gain=1.0, length=0.05, pan=0.2):
        n = int((length + 0.05) * SR)
        t = np.arange(n) / SR
        self.add("hats", at, filt(self.rng.normal(size=n), "high", 7500, 4) * np.exp(-t / length * 2.6) * 0.3, gain, pan)

    def shaker(self, at, gain=1.0, pan=-0.3):
        n = int(0.09 * SR)
        t = np.arange(n) / SR
        shape = np.minimum(t / 0.025, 1) * np.exp(-np.maximum(t - 0.025, 0) * 60)
        self.add("hats", at, filt(self.rng.normal(size=n), "high", 5200) * shape * 0.17, gain, pan)

    def tom(self, at, gain=1.0, f=70, pan=0.0):
        n = int(1.1 * SR)
        t = np.arange(n) / SR
        pitch = f * (1 + 0.6 * np.exp(-t * 22))
        body = np.sin(2 * np.pi * np.cumsum(pitch) / SR) * np.exp(-t * 4.6)
        skin = filt(self.rng.normal(size=n), "low", 900) * np.exp(-t * 26) * 0.8
        self.add("toms", at, np.tanh((body + skin) * 1.3) * 0.8, gain, pan)

    def crash(self, at, gain=1.0):
        n = int(2.4 * SR)
        t = np.arange(n) / SR
        for pan in (-0.6, 0.6):
            self.add("hats", at, filt(self.rng.normal(size=n), "high", 4200) * np.exp(-t * 1.9) * 0.13, gain, pan)

    def riser(self, at, beats, gain=1.0):
        n = int(beats * self.beat * SR)
        x = np.linspace(0, 1, n)
        noise = self.rng.normal(size=(n, 2))
        out = filt(noise, "high", 1200) * (x[:, None] ** 2.6) * 0.16
        self.add("fx", at, out, gain)

    # --- instrumentos ---
    def pad(self, at, beats, notes, gain=1.0, cutoff=1400, attack=0.6, voices=5):
        n = int((beats * self.beat + 0.5) * SR)
        out = np.zeros((n, 2))
        for note in notes:
            f = hz(note)
            for v in range(voices):
                detune = 2 ** ((v - voices // 2) * 7 / 1200)
                w = saw(f * detune, n, self.rng.random())
                pan = (v / max(1, voices - 1)) * 1.6 - 0.8
                out[:, 0] += w * (1 - pan) / 2
                out[:, 1] += w * (1 + pan) / 2
        out = filt(out / (len(notes) * voices) * 2.4, "low", cutoff)
        self.add("pad", at, out * env(n, attack, 0.4, 0.9, 0.5)[:, None], gain)

    def bass(self, at, beats, note, gain=1.0, cutoff=700, drive=1.4, sub=0.6):
        n = int((beats * self.beat + 0.03) * SR)
        f = hz(note)
        w = saw(f, n) * 0.55 + saw(f * 1.004, n, 0.3) * 0.35
        w = sweep_filter(w, cutoff * 2.6, cutoff * 0.55, 0.11)
        w += np.sin(2 * np.pi * f * np.arange(n) / SR) * sub
        self.add("bass", at, np.tanh(w * drive) * env(n, 0.004, 0.2, 0.75, 0.03) * 0.55, gain)

    def sub808(self, at, beats, note, gain=1.0, glide_to=None):
        n = int((beats * self.beat + 0.06) * SR)
        t = np.arange(n) / SR
        f = np.full(n, hz(note))
        if glide_to:
            k = int(n * 0.6)
            f[k:] = np.geomspace(hz(note), hz(glide_to), n - k)
        f = f * (1 + 1.4 * np.exp(-t * 45))
        w = np.tanh(np.sin(2 * np.pi * np.cumsum(f) / SR) * 3.2) * np.exp(-t * 1.5)
        self.add("bass", at, filt(w, "low", 2600) * env(n, 0.002, 0.1, 0.95, 0.06) * 0.6, gain)

    def pluck(self, at, note, gain=1.0, length=0.5, bright=3200, pan=0.0):
        n = int(length * SR)
        f = hz(note)
        w = saw(f, n) * 0.5 + saw(f * 1.006, n, 0.4) * 0.5
        w = sweep_filter(w, bright, 380, 0.09)
        self.add("pluck", at, w * env(n, 0.003, length * 0.7, 0.05, 0.05), gain * 0.7, pan)

    def keys(self, at, beats, note, gain=1.0, pan=0.0, ratio=1.0, depth=1.5, decay=1.7):
        """Piano eléctrico por modulación de frecuencia."""
        n = int((beats * self.beat + 0.9) * SR)
        t = np.arange(n) / SR
        f = hz(note)
        tine = np.sin(2 * np.pi * f * 14 * t) * np.exp(-t * 26) * 0.12
        m = np.sin(2 * np.pi * f * ratio * t) * depth * np.exp(-t * 3.4)
        w = (np.sin(2 * np.pi * f * t + m) + tine) * np.exp(-t * decay)
        self.add("keys", at, w * env(n, 0.003, 0.05, 1, 0.5) * 0.34, gain, pan)

    def bell(self, at, note, gain=1.0, pan=0.0, length=1.6):
        n = int(length * SR)
        t = np.arange(n) / SR
        f = hz(note)
        m = np.sin(2 * np.pi * f * 3.5 * t) * 1.8 * np.exp(-t * 5)
        self.add("keys", at, np.sin(2 * np.pi * f * t + m) * np.exp(-t * 3.2) * 0.22, gain, pan)

    def cowbell(self, at, note, gain=1.0, pan=0.0):
        n = int(0.32 * SR)
        t = np.arange(n) / SR
        f = hz(note)
        w = np.sign(np.sin(2 * np.pi * f * t)) + 0.8 * np.sign(np.sin(2 * np.pi * f * 1.504 * t))
        w = filt(filt(w, "high", 500), "low", 5200)
        self.add("lead", at, np.tanh(w * np.exp(-t * 11) * 1.6) * 0.26, gain, pan)

    def lead(self, at, beats, note, gain=1.0, pan=0.0, cutoff=2600):
        n = int((beats * self.beat + 0.12) * SR)
        t = np.arange(n) / SR
        f = hz(note) * (1 + 0.004 * np.sin(2 * np.pi * 5.2 * t) * np.minimum(t / 0.35, 1))
        p = np.cumsum(f) / SR
        w = sum((2 * ((p * d + k) % 1) - 1) for d, k in ((1, 0), (1.005, 0.3), (0.995, 0.6))) / 3
        self.add("lead", at, filt(w, "low", cutoff) * env(n, 0.02, 0.3, 0.7, 0.12) * 0.4, gain, pan)

    def strings(self, at, beats, note, gain=1.0, pan=0.0, short=True):
        n = int((beats * self.beat + (0.08 if short else 0.5)) * SR)
        f = hz(note)
        w = sum(saw(f * d, n, self.rng.random()) for d in (0.996, 1, 1.004)) / 3
        w = filt(filt(w, "low", 3400), "high", 130)
        e = env(n, 0.012, 0.14, 0.35, 0.08) if short else env(n, 0.35, 0.3, 0.9, 0.5)
        self.add("strings", at, w * e * 0.5, gain, pan)

    def guitar(self, at, note, gain=1.0, pan=0.0, length=1.4, bright=0.5):
        """Cuerda pulsada: un impulso de ruido que da vueltas y se apaga (Karplus-Strong)."""
        n = int(length * SR)
        period = SR / hz(note)
        size = int(period)
        burst = self.rng.uniform(-1, 1, size)
        burst = filt(np.tile(burst, 3), "low", 1500 + 6500 * bright)[size : 2 * size]
        burst -= burst.mean()
        out = np.empty(n + size)
        out[:size] = burst
        keep = 0.996
        for i in range(size, n + size, size):
            last = out[i - size : i]
            block = keep * 0.5 * (last + np.roll(last, 1))
            out[i : i + size] = block[: len(out[i : i + size])]
        # El periodo entero desafina un poco: se corrige cambiando la velocidad de lectura.
        w = np.interp(np.arange(n) * size / period, np.arange(len(out)), out)
        self.add("guitar", at, w * env(n, 0.001, 0.1, 1, 0.08) * 0.5, gain, pan)

    def piano(self, at, beats, note, gain=1.0, pan=0.0, soft=0.6):
        """Piano aditivo: parciales algo desafinados que se apagan antes cuanto más agudos."""
        n = int((beats * self.beat + 1.6) * SR)
        t = np.arange(n) / SR
        f = hz(note)
        out = np.zeros(n)
        for k in range(1, 13):
            fk = f * k * np.sqrt(1 + 0.0004 * k * k)
            if fk > 12000:
                break
            level = np.exp(-(k - 1) * (0.34 + 0.4 * soft)) * (1 if k != 7 else 0.3)
            fade = np.exp(-t * (0.7 + 0.32 * k) * (f / 262) ** 0.45)
            out += level * fade * (np.sin(2 * np.pi * fk * t + k) + 0.5 * np.sin(2 * np.pi * fk * 1.0009 * t))
        knock = filt(self.rng.normal(size=n), "low", 500) * np.exp(-t * 60) * 0.12
        hold = np.where(t < beats * self.beat, 1, np.exp(-(t - beats * self.beat) * 5))
        self.add("piano", at, (out * 0.3 + knock) * hold * np.minimum(t / 0.004, 1), gain, pan)

    def slap(self, at, beats, note, gain=1.0):
        """Bajo de dedo con el ataque marcado."""
        n = int((beats * self.beat + 0.05) * SR)
        t = np.arange(n) / SR
        f = hz(note)
        w = np.sin(2 * np.pi * f * t) + 0.55 * np.sin(4 * np.pi * f * t) * np.exp(-t * 6) + 0.35 * np.sin(6 * np.pi * f * t) * np.exp(-t * 11)
        w += filt(self.rng.normal(size=n), "high", 1800) * np.exp(-t * 130) * 0.3
        self.add("bass", at, np.tanh(w * 1.3) * env(n, 0.002, 0.25, 0.6, 0.04) * 0.5, gain)

    def snap(self, at, gain=1.0, pan=0.1):
        n = int(0.16 * SR)
        t = np.arange(n) / SR
        noise = filt(filt(self.rng.normal(size=n), "high", 1500), "low", 5200)
        self.add("snare", at, noise * (np.exp(-t * 60) + 0.6 * np.where(t > 0.008, np.exp(-(t - 0.008) * 38), 0)) * 0.5, gain, pan)

    # --- mezcla ---
    def reverb(self, x, seconds, bright=6000):
        n = int(seconds * SR)
        t = np.arange(n) / SR
        ir = np.random.default_rng(1).normal(size=(n, 2)) * np.exp(-t * 6.9 / seconds)[:, None]
        ir = filt(filt(ir, "low", bright), "high", 220)
        ir /= np.sqrt((ir**2).sum(0)) + 1e-9
        wet = np.stack([fftconvolve(x[:, c], ir[:, c]) for c in (0, 1)], 1)
        out = wet[: self.n].copy()
        rest = wet[self.n :]
        out[: len(rest)] += rest
        return out

    def delay(self, x, beats, feedback=0.4, taps=4):
        out = np.zeros_like(x)
        step = int(beats * self.beat * SR)
        for k in range(1, taps + 1):
            tap = np.roll(x, step * k, axis=0) * feedback**k
            out += tap[:, ::-1] if k % 2 else tap
        return out

    def pump(self, depth):
        """Deja sitio al bombo: baja el resto cuando golpea."""
        g = np.ones(self.n)
        n = int(0.3 * SR)
        dip = 1 - depth * (1 - np.linspace(0, 1, n)) ** 1.4
        for k in self.kicks:
            i = int(round(k * self.beat * SR))
            idx = np.arange(i, i + n) % self.n
            g[idx] = np.minimum(g[idx], dip)
        return g[:, None]

    def balance(self, x, strength=0.8):
        """Acerca el reparto de energía al de una mezcla comercial, para que también suene en un móvil."""
        target = [(55, -6.0), (160, -6.5), (450, -6.5), (1600, -8.5), (6000, -12.0)]
        edges = [20, 100, 250, 800, 3000, 16000]
        spectrum = np.fft.rfft(x, axis=0)
        freqs = np.fft.rfftfreq(len(x), 1 / SR)
        power = (np.abs(spectrum) ** 2).sum(1)
        level = [10 * np.log10(power[(freqs >= a) & (freqs < b)].sum() / power.sum()) for a, b in zip(edges, edges[1:])]
        gains = [np.clip((t - v) * strength, -9, 9) for (_, t), v in zip(target, level)]
        curve = np.interp(np.log(np.maximum(freqs, 1)), np.log([c for c, _ in target]), gains)
        return np.fft.irfft(spectrum * (10 ** (curve / 20))[:, None], len(x), axis=0)

    def master(self, levels, sends, space=1.8, pump=0.0, duck=("pad", "bass", "pluck", "keys", "lead", "strings"), echo=None, warmth=None):
        g = self.pump(pump) if pump else 1.0
        dry = np.zeros((self.n, 2))
        send = np.zeros((self.n, 2))
        for bus, x in self.buses.items():
            x = x * levels.get(bus, 1.0) * (g if bus in duck else 1.0)
            if echo and bus in echo:
                x = x + self.delay(x, *echo[bus])
            dry += x
            send += x * sends.get(bus, 0.0)
        mix = dry + self.reverb(send, space)
        # Los filtros arrancan en cero: se procesa el bucle dos veces y se queda la segunda.
        twice = filt(np.concatenate([mix, mix]), "high", 28)
        if warmth:
            twice = filt(twice, "low", warmth)
        mix = self.balance(twice[self.n :])
        loud = np.sqrt(np.mean(np.sort((mix**2).mean(1))[int(self.n * 0.4) :]))
        mix = np.tanh(mix / loud * 0.2) / np.tanh(1.0)
        peak = np.abs(mix).max()
        return mix * min(1.0, 0.94 / peak)

    def save(self, mix):
        tail = mix[: int(0.25 * SR)]
        data = (np.concatenate([mix, tail]) * 32767).astype("<i2").tobytes()
        OUT.mkdir(parents=True, exist_ok=True)
        path = OUT / f"music-{self.name}.mp3"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "s16le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "libmp3lame", "-b:a", "128k", "-metadata", f"title={self.name}", "-metadata", "artist=AutoCut AI", str(path)], input=data, check=True)
        rms = 20 * np.log10(np.sqrt((mix**2).mean()))
        print(f"{self.name:12} {self.bpm} ppm  {self.n / SR:6.2f} s  RMS {rms:5.1f} dB  pico {np.abs(mix).max():.2f}  {path.stat().st_size / 1e6:.2f} MB", flush=True)


def medianoche():
    """Synthwave nocturno. La menor."""
    s = Song("medianoche", 100, 32, 11)
    chords = [("A", ["A3", "C4", "E4"]), ("F", ["F3", "A3", "C4"]), ("C", ["G3", "C4", "E4"]), ("G", ["G3", "B3", "D4"])]
    arp = [0, 1, 2, 3, 2, 1, 2, 3]
    melody = [(0, 1.5, "E5"), (1.5, 0.5, "D5"), (2, 1, "C5"), (3, 1, "D5"), (4, 2.5, "C5"), (7, 1, "A4"), (8, 1.5, "G4"), (9.5, 0.5, "C5"), (10, 2, "E5"), (12, 3, "D5"), (15, 1, "B4")]
    for bar in range(32):
        root, notes = chords[(bar // 1) % 4]
        b = bar * 4
        full = 8 <= bar < 16 or bar >= 20
        s.pad(b, 4, notes, 0.8 if full else 1.0, 1500 if full else 900)
        for i in range(8):
            if bar >= 4:
                s.bass(b + i / 2, 0.42, f"{root}{2 if root in 'FG' and i % 4 != 3 else 2}" if i % 4 != 3 else f"{root}3", 0.95 if i % 2 == 0 else 0.75, 620 if full else 380)
            up = notes + [notes[0][:-1] + str(int(notes[0][-1]) + 1)]
            s.pluck(b + i / 2, up[arp[i]][:-1] + str(int(up[arp[i]][-1]) + 1), 0.55 if bar >= 2 else 0.3, 0.4, 2600 if full else 1500, 0.45 if i % 2 else -0.45)
        if full:
            for k in range(4):
                s.kick(b + k)
            s.snare(b + 1, 1.1, 180, 0.34)
            s.snare(b + 3, 1.1, 180, 0.34)
            for i in range(8):
                s.hat(b + i / 2, 0.8 if i % 2 else 0.45, 0.09 if i % 2 else 0.04)
        elif bar >= 4:
            s.kick(b)
            s.kick(b + 2)
        if bar in (7, 19):
            s.riser(b, 4)
            for i in range(8):
                s.snare(b + 2 + i / 4, 0.35 + i * 0.09, 200, 0.15)
        if bar in (8, 20):
            s.crash(b)
    for start in (8, 12, 20, 24, 28):
        for at, d, n in melody:
            s.lead(start * 4 + at, d, n, 0.7 if start < 20 else 0.85)
    s.save(s.master({"pad": 0.55, "bass": 0.95, "pluck": 0.5, "lead": 0.5, "drums": 1.0, "snare": 0.9, "hats": 0.6}, {"pad": 0.3, "pluck": 0.35, "lead": 0.4, "snare": 0.35, "fx": 0.3}, 2.2, 0.45, echo={"lead": (0.75, 0.35, 3), "pluck": (0.75, 0.3, 2)}))


def asfalto():
    """Phonk con cencerro y 808 saturado. Fa sostenido menor."""
    s = Song("asfalto", 140, 40, 23)
    riff = [(0, "F#5"), (0.75, "F#5"), (1.5, "A5"), (2, "F#5"), (2.75, "E5"), (3.5, "C#5"), (4, "F#5"), (4.75, "F#5"), (5.5, "B5"), (6, "A5"), (6.75, "F#5"), (7.5, "E5")]
    subs = [("F#1", 0, 1.4, None), ("F#1", 1.5, 0.9, None), ("F#1", 2.75, 1.1, "A1"), ("D2", 4, 1.4, None), ("D2", 5.5, 0.9, None), ("E2", 6.5, 1.4, "C#2")]
    for bar in range(40):
        b = bar * 4
        drop = 8 <= bar < 20 or bar >= 24
        if bar % 2 == 0:
            for at, n in riff:
                if bar >= 0:
                    s.cowbell(b + at, n, 1.0 if drop else 0.6, 0.15 if at % 1 else -0.15)
                    if drop and bar % 8 >= 4:
                        s.cowbell(b + at, n[:-1] + str(int(n[-1]) - 1), 0.5, -0.3)
            s.pad(b, 8, ["F#3", "A3", "C#4"], 0.7, 700, 1.0, 3)
            if drop:
                for n, at, d, g in subs:
                    s.sub808(b + at, d, n, 1.0, g)
        if drop:
            for at in (0, 0.75, 2.5) if bar % 2 == 0 else (0, 1.5, 2.75):
                s.kick(b + at, 1.0, 48, 170, 0.3)
            s.clap(b + 2, 1.2)
            s.snare(b + 2, 0.7, 210, 0.2)
            for i in range(8):
                s.hat(b + i / 2, 0.75 if i % 2 == 0 else 0.5, 0.03, 0.25)
            if bar % 4 == 3:
                for i in range(6):
                    s.hat(b + 3 + i / 6, 0.4 + i * 0.07, 0.025, -0.25)
        elif bar >= 4:
            for i in range(4):
                s.hat(b + i, 0.4, 0.03)
            if bar % 2 == 0:
                s.kick(b, 0.8)
        if bar in (7, 23):
            s.riser(b, 4, 1.3)
        if bar in (8, 24, 32):
            s.crash(b, 1.1)
    s.save(s.master({"pad": 0.5, "bass": 1.0, "lead": 0.62, "drums": 1.05, "snare": 0.95, "hats": 0.6}, {"lead": 0.22, "pad": 0.3, "snare": 0.18, "fx": 0.3}, 1.4, 0.35, echo={"lead": (0.75, 0.25, 2)}))


def horizonte():
    """Ambiental y amplio, para planos largos. Re mayor."""
    s = Song("horizonte", 80, 28, 37)
    chords = [("D", ["D3", "A3", "D4", "F#4"]), ("A", ["C#3", "A3", "C#4", "E4"]), ("B", ["B2", "F#3", "B3", "D4"]), ("G", ["G2", "D3", "G3", "B3"])]
    arps = [["D4", "A4", "F#5", "A4", "D5", "A4", "E5", "A4"], ["C#4", "A4", "E5", "A4", "C#5", "A4", "B4", "A4"], ["B3", "F#4", "D5", "F#4", "B4", "F#4", "C#5", "F#4"], ["G3", "D4", "B4", "D4", "G4", "D4", "A4", "D4"]]
    melody = [(0, 3, "F#5"), (3, 1, "E5"), (4, 4, "C#5"), (8, 2, "D5"), (10, 2, "F#5"), (12, 4, "B4")]
    for bar in range(28):
        root, notes = chords[bar % 4]
        b = bar * 4
        grow = min(1, bar / 12) if bar < 24 else 1 - (bar - 24) / 5
        s.pad(b, 4, notes, 1.0, 650 + 1500 * grow, 1.1, 5)
        s.bass(b, 3.9, f"{root}{1 if root in 'AB' else 2}" if root != "G" else "G1", 0.5 + 0.3 * grow, 200, 1.0, 1.0)
        for i, n in enumerate(arps[bar % 4]):
            s.keys(b + i / 2, 0.5, n, 0.5 + 0.25 * grow - (0.12 if i % 2 else 0), 0.35 * (-1) ** i)
        if bar >= 8 and bar < 26:
            s.strings(b, 4, notes[2], 0.4 * grow, -0.4, False)
            s.strings(b, 4, notes[3], 0.4 * grow, 0.4, False)
        if 12 <= bar < 24:
            s.kick(b, 0.75, 42, 110, 0.6)
            s.kick(b + 2.5, 0.45, 42, 110, 0.5)
            s.tom(b + 2, 0.4, 92, 0.2)
            for i in range(8):
                s.shaker(b + i / 2, 0.55 if i % 2 else 0.35)
        if bar in (11, 19):
            s.riser(b, 4, 0.7)
        if bar in (12, 20):
            s.crash(b, 0.7)
    for start in (8, 12, 16, 20):
        for at, d, n in melody:
            s.bell(start * 4 + at, n, 0.75, 0.1, 2.6)
    s.save(s.master({"pad": 0.75, "bass": 0.7, "keys": 0.8, "strings": 0.55, "drums": 0.8, "toms": 0.6, "hats": 0.5}, {"pad": 0.45, "keys": 0.55, "strings": 0.5, "toms": 0.4, "drums": 0.12, "fx": 0.4}, 3.6, 0.15, echo={"keys": (0.75, 0.35, 3)}))


def costa():
    """Tropical y luminoso. Do mayor."""
    s = Song("costa", 110, 36, 41)
    chords = [("F", ["F4", "A4", "C5", "E5"]), ("G", ["G4", "B4", "D5"]), ("A", ["A4", "C5", "E5"]), ("C", ["G4", "C5", "E5"])]
    stab = [0, 0.75, 1.5, 2.25, 3, 3.5]
    melody = [(0, "E5"), (0.5, "G5"), (1, "A5"), (1.75, "G5"), (2.5, "E5"), (3.5, "D5"), (4, "D5"), (4.5, "E5"), (5, "G5"), (6, "B4"), (7, "D5"), (8, "C5"), (8.5, "E5"), (9, "A5"), (9.75, "G5"), (10.5, "E5"), (12, "G5"), (13, "E5"), (14, "D5"), (15, "C5")]
    for bar in range(36):
        root, notes = chords[bar % 4]
        b = bar * 4
        full = 8 <= bar < 20 or bar >= 24
        for at in stab:
            for i, n in enumerate(notes):
                s.pluck(b + at, n, 0.42 if full else 0.34, 0.34, 3400 if full else 1700, (i / 3 - 0.5) * 0.9)
        if bar >= 4:
            s.bass(b, 0.9, f"{root}2", 0.9, 420, 1.2, 0.9)
            for at in (1.5, 2.5, 3.5):
                s.bass(b + at, 0.42, f"{root}2", 0.75, 420, 1.2, 0.9)
            for i in range(16):
                s.shaker(b + i / 4, 0.75 if i % 4 == 2 else 0.4)
        if full:
            for k in range(4):
                s.kick(b + k, 0.95, 48, 140, 0.32)
            s.clap(b + 1, 0.8)
            s.clap(b + 3, 0.8)
            s.pad(b, 4, notes[:3], 0.5, 2200, 0.2, 3)
        elif bar >= 4:
            s.clap(b + 1, 0.4)
            s.clap(b + 3, 0.4)
        if bar in (7, 23):
            s.riser(b, 4, 1.0)
        if bar in (8, 24):
            s.crash(b, 0.9)
    for start in (8, 12, 16, 24, 28, 32):
        for at, n in melody:
            s.bell(start * 4 + at, n, 0.8, 0.2, 0.9)
    s.save(s.master({"pluck": 0.62, "bass": 0.85, "drums": 0.95, "snare": 0.75, "hats": 0.65, "keys": 0.75, "pad": 0.4}, {"pluck": 0.3, "keys": 0.4, "snare": 0.25, "pad": 0.3, "fx": 0.3}, 1.7, 0.5, echo={"keys": (0.75, 0.3, 3)}))


def pulso():
    """House directo. Sol menor."""
    s = Song("pulso", 124, 40, 53)
    chords = [["G3", "A#3", "D4", "F4"], ["D#3", "G3", "A#3", "D4"], ["C3", "D#3", "G3", "A#3"], ["D3", "F3", "A3", "C4"]]
    roots = ["G", "D#", "C", "D"]
    line = [(0.5, 0), (1, 0), (1.75, 1), (2.5, 0), (3, 0), (3.5, 1), (3.75, 0)]
    for bar in range(40):
        b = bar * 4
        c = chords[(bar // 2) % 4]
        r = roots[(bar // 2) % 4]
        full = 8 <= bar < 20 or bar >= 24
        if bar < 20 or bar >= 22:
            for k in range(4):
                s.kick(b + k, 1.0 if full else 0.8, 47, 165, 0.34)
        for at in (0.75, 1.5, 2.75, 3.5) if bar % 2 == 0 else (0.75, 1.5, 2.25, 3.25):
            for i, n in enumerate(c):
                s.pluck(b + at, n[:-1] + str(int(n[-1]) + 1), 0.4, 0.26, 3000 if full else 1200, (i / 3 - 0.5))
        if bar >= 4:
            for at, up in line:
                s.bass(b + at, 0.23, f"{r}{3 if up else 2}" if r != "G" else f"G{2 if up else 1}", 0.9, 640 if full else 360, 1.6, 0.8)
            for k in range(4):
                s.hat(b + k + 0.5, 0.95, 0.12, 0.1)
        if full:
            s.clap(b + 1)
            s.clap(b + 3)
            for i in range(16):
                s.hat(b + i / 4, 0.3 if i % 2 else 0.18, 0.025, -0.3)
            s.pad(b, 4, c, 0.5, 1800, 0.3, 3)
            if bar % 4 == 3:
                s.lead(b + 2, 0.5, "D5", 0.5)
                s.lead(b + 2.75, 0.5, "F5", 0.5)
                s.lead(b + 3.5, 0.5, "G5", 0.55)
        if bar in (6, 22):
            s.riser(b, 8, 1.1)
            for i in range(16):
                s.snare(b + 4 + i / 4, 0.2 + i * 0.05, 210, 0.12)
        if bar in (8, 24, 32):
            s.crash(b)
    s.save(s.master({"pluck": 0.6, "bass": 0.95, "drums": 1.05, "snare": 0.75, "hats": 0.6, "pad": 0.4, "lead": 0.45}, {"pluck": 0.28, "snare": 0.22, "pad": 0.3, "lead": 0.4, "fx": 0.3}, 1.5, 0.55, echo={"pluck": (0.75, 0.28, 3), "lead": (0.75, 0.4, 3)}))


def domingo():
    """Lo-fi con piano eléctrico, para voz y planos tranquilos. Do mayor con novenas."""
    s = Song("domingo", 82, 28, 67)
    chords = [("D2", ["F3", "A3", "C4", "E4"]), ("G2", ["F3", "B3", "E4", "A4"]), ("C2", ["E3", "G3", "B3", "D4"]), ("A2", ["G3", "C4", "E4", "B4"])]
    melody = [(0.5, "A4"), (1, "C5"), (2.5, "E5"), (4.5, "D5"), (5.5, "B4"), (8.5, "G4"), (9, "B4"), (10, "D5"), (12.5, "C5"), (13.5, "A4"), (14.5, "E4")]
    swing = 0.09
    for bar in range(28):
        root, notes = chords[bar % 4]
        b = bar * 4
        for i, n in enumerate(notes):
            late = i * 0.018
            s.keys(b + late, 2.2, n, 0.75, (i / 3 - 0.5) * 0.6, 1.0, 1.2, 1.4)
            s.keys(b + 2.5 + swing + late, 1.2, n, 0.5, (i / 3 - 0.5) * 0.6, 1.0, 0.9, 1.9)
        if bar >= 2:
            s.bass(b, 1.4, root, 0.75, 240, 1.0, 1.1)
            s.bass(b + 2.5 + swing, 1.2, root, 0.65, 240, 1.0, 1.1)
        if bar >= 4 and bar not in (15, 27):
            s.kick(b, 0.85, 50, 120, 0.28)
            s.kick(b + 2.5 + swing, 0.7, 50, 120, 0.28)
            s.snare(b + 1, 0.75, 170, 0.2, 1100)
            s.snare(b + 3, 0.8, 170, 0.2, 1100)
            for i in range(8):
                s.hat(b + i / 2 + (swing if i % 2 else 0), 0.5 if i % 2 == 0 else 0.33, 0.035, 0.2)
    for start in (8, 12, 20):
        for at, n in melody:
            s.bell(start * 4 + at, n, 0.6, -0.15, 1.3)
    crackle = s.rng.normal(size=(s.n, 2)) * 0.004
    pops = s.rng.random((s.n, 2)) > 0.99996
    s.buses["fx"] = filt(crackle + pops * 0.25, "high", 700)
    s.save(s.master({"keys": 1.0, "bass": 0.75, "drums": 0.75, "snare": 0.6, "hats": 0.42, "fx": 0.6}, {"keys": 0.25, "snare": 0.2}, 1.3, 0.2, warmth=7200))


def cumbre():
    """Épico: cuerdas insistentes y tambores graves. Re menor."""
    s = Song("cumbre", 90, 28, 71)
    chords = [("D", ["D3", "A3", "D4", "F4"]), ("A#", ["A#2", "F3", "D4", "F4"]), ("F", ["C3", "F3", "C4", "A4"]), ("C", ["C3", "G3", "C4", "E4"])]
    ost = [0, 2, 1, 2, 0, 2, 1, 2]
    theme = [(0, 3, "A4"), (3, 1, "F4"), (4, 3, "D5"), (7, 1, "C5"), (8, 4, "C5"), (12, 2, "G4"), (14, 2, "E5")]
    for bar in range(28):
        root, notes = chords[bar % 4]
        b = bar * 4
        level = min(1, 0.35 + bar / 16) if bar < 20 else 1.0
        if bar >= 26:
            level = 0.5
        for i in range(8):
            n = notes[1:][ost[i]]
            s.strings(b + i / 2, 0.36, n, level * (1 if i % 4 == 0 else 0.72), -0.35)
            if bar >= 8:
                s.strings(b + i / 2 + 0.25, 0.2, n, level * 0.45, 0.35)
        low = {"D": "D2", "A#": "A#1", "F": "F1", "C": "C2"}[root]
        s.strings(b, 4, low[:-1] + str(int(low[-1]) + 1), 0.7 * level, 0, False)
        s.bass(b, 3.8, low, 0.5 * level + 0.15, 220, 1.1, 0.8)
        if bar >= 4:
            s.pad(b, 4, notes, 0.7 * level, 700 + 1300 * level, 0.5, 5)
        hits = [(0, 1.0, 58), (1.5, 0.5, 80), (2, 0.7, 66)] if bar < 16 else [(0, 1.1, 55), (0.75, 0.5, 82), (1.5, 0.75, 70), (2, 0.95, 58), (2.75, 0.5, 82), (3, 0.7, 72), (3.5, 0.75, 66)]
        if 4 <= bar < 27:
            for at, g, f in hits:
                s.tom(b + at, g * level, f, (f - 66) / 40)
        if 16 <= bar < 26:
            s.kick(b, 0.8, 38, 100, 0.6)
            s.snare(b + 1, 0.4, 160, 0.4)
            s.snare(b + 3, 0.45, 160, 0.4)
        if bar in (7, 15):
            s.riser(b, 4, 1.2)
        if bar in (8, 16, 20, 24):
            s.crash(b, 1.2)
    for start in (8, 12, 16, 20):
        for at, d, n in theme:
            g = 0.7 if start < 16 else 1.0
            s.lead(start * 4 + at, d, n, g, 0.1, 1500)
            s.strings(start * 4 + at, d, n, g * 0.8, -0.1, False)
    s.save(s.master({"strings": 0.85, "pad": 0.55, "bass": 0.7, "toms": 1.05, "drums": 0.8, "snare": 0.5, "lead": 0.42, "hats": 0.8}, {"strings": 0.4, "toms": 0.35, "lead": 0.5, "pad": 0.3, "snare": 0.5, "fx": 0.4}, 2.8, 0.1))


def deriva():
    """Drum and bass atmosférico. Mi menor."""
    s = Song("deriva", 172, 48, 83)
    chords = [("E", ["E3", "B3", "D4", "G4"]), ("C", ["E3", "G3", "B3", "D4"]), ("G", ["D3", "G3", "B3", "F#4"]), ("D", ["D3", "A3", "D4", "F#4"])]
    lows = {"E": "E1", "C": "C2", "G": "G1", "D": "D2"}
    notes_m = [(0, 3, "B4"), (3, 1, "D5"), (4, 2, "E5"), (6, 2, "D5"), (8, 4, "B4"), (12, 2, "A4"), (14, 2, "G4"), (16, 3, "B4"), (19, 1, "D5"), (20, 4, "F#5"), (24, 4, "E5"), (28, 4, "D5")]
    for bar in range(48):
        root, notes = chords[(bar // 2) % 4]
        b = bar * 4
        full = 8 <= bar < 24 or bar >= 32
        if bar % 2 == 0:
            s.pad(b, 8, notes, 0.95, 1700 if full else 950, 0.9, 5)
        if full:
            s.kick(b, 1.0, 50, 180, 0.24)
            s.kick(b + 2.5, 0.95, 50, 180, 0.24)
            s.snare(b + 1, 1.0, 205, 0.2)
            s.snare(b + 3, 1.0, 205, 0.2)
            for at, g in ((1.75, 0.22), (2.25, 0.26), (3.75, 0.2)):
                s.snare(b + at, g, 215, 0.09)
            for i in range(8):
                s.hat(b + i / 2, 0.6 if i % 2 == 0 else 0.42, 0.035, 0.25)
            for at, d in ((0, 1.4), (1.5, 0.9), (2.5, 1.4)) if bar % 2 == 0 else ((0, 0.9), (1, 0.9), (2.5, 0.7), (3.25, 0.7)):
                s.bass(b + at, d, lows[root], 0.95, 330, 1.9, 1.0)
        else:
            for i in range(8):
                s.shaker(b + i / 2, 0.5 if i % 2 else 0.3)
        for i in range(8):
            n = (notes + notes)[(i * 3) % 4]
            s.keys(b + i / 2, 0.4, n[:-1] + str(int(n[-1]) + 1), 0.36, 0.5 * (-1) ** i, 2.0, 1.0, 3.5)
        if bar in (7, 31):
            s.riser(b, 4, 1.3)
        if bar in (8, 16, 32, 40):
            s.crash(b, 0.9)
    for start in (8, 16, 32, 40):
        for at, d, n in notes_m:
            s.bell(start * 4 + at, n, 0.85, 0, 2.2)
    s.save(s.master({"pad": 0.62, "bass": 0.9, "drums": 0.95, "snare": 0.8, "hats": 0.5, "keys": 0.6}, {"pad": 0.35, "keys": 0.5, "snare": 0.15, "fx": 0.3}, 2.4, 0.3, echo={"keys": (0.75, 0.35, 3)}))


def up(note, octaves=1):
    return note[:-1] + str(int(note[-1]) + octaves)


def verbena():
    """Disco y funk para fiestas. La menor, cuatro acordes que no paran."""
    s = Song("verbena", 118, 40, 97)
    chords = [("D", ["F4", "A4", "C5", "E5"]), ("G", ["F4", "A4", "B4", "D5"]), ("C", ["E4", "G4", "B4", "D5"]), ("A", ["E4", "G4", "C5", "E5"])]
    roots = {"D": "D2", "G": "G1", "C": "C2", "A": "A1"}
    chops = [0.5, 1.25, 1.5, 2.5, 3.0, 3.25, 3.75]
    brass = [(0, 0.4, "A5"), (0.75, 0.4, "A5"), (1.5, 0.8, "C6"), (2.5, 0.4, "B5"), (3, 0.9, "G5"), (4, 0.4, "E5"), (4.75, 0.4, "G5"), (5.5, 1.6, "A5")]
    for bar in range(40):
        root, notes = chords[bar % 4]
        b = bar * 4
        full = 8 <= bar < 20 or bar >= 24
        for at in chops:
            for i, n in enumerate(notes):
                s.guitar(b + at + i * 0.012, n, 0.55 if full else 0.42, -0.5 + i * 0.12, 0.16, 0.8)
        if bar >= 2:
            for k in range(4):
                s.kick(b + k, 1.0 if full else 0.75, 50, 150, 0.3)
        if bar >= 4:
            r = roots[root]
            for k in range(4):
                s.slap(b + k, 0.42, r, 0.95)
                s.slap(b + k + 0.5, 0.36, up(r), 0.8)
            s.slap(b + 3.75, 0.2, up(r), 0.6)
            for k in range(4):
                s.hat(b + k + 0.5, 0.9, 0.11, 0.15)
        for i in range(16):
            s.shaker(b + i / 4, 0.55 if i % 4 == 2 else 0.3)
        if full:
            s.clap(b + 1, 1.0)
            s.clap(b + 3, 1.0)
            s.pad(b, 4, notes, 0.6, 2600, 0.15, 4)
        if bar in (6, 22):
            s.riser(b, 8, 0.9)
        if bar in (7, 23):
            for i in range(8):
                s.snare(b + 2 + i / 4, 0.35 + i * 0.08, 200, 0.12)
        if bar in (8, 24, 32):
            s.crash(b)
    for start in range(8, 40, 2):
        if 20 <= start < 24 or start % 8 >= 6:
            continue
        for at, d, n in brass:
            for det, pan in ((0, -0.2), (-1, 0.25)):
                s.lead(start * 4 + at, d, up(n, det), 0.5, pan, 3600)
    s.save(s.master({"guitar": 0.75, "bass": 0.95, "drums": 1.0, "snare": 0.75, "hats": 0.6, "pad": 0.42, "lead": 0.42}, {"guitar": 0.15, "snare": 0.22, "pad": 0.3, "lead": 0.32, "fx": 0.3}, 1.4, 0.35, echo={"lead": (0.75, 0.22, 2)}))


def carta():
    """Piano íntimo con cuerdas al fondo. Sol mayor, sin batería."""
    s = Song("carta", 72, 26, 101)
    chords = [("G", ["G3", "B3", "D4"], "G2"), ("D", ["F#3", "A3", "D4"], "F#2"), ("E", ["E3", "G3", "B3"], "E2"), ("C", ["E3", "G3", "C4"], "C2")]
    melody = [(0, 2, "B4"), (2, 1, "D5"), (3, 1, "G5"), (4, 3, "F#5"), (7, 1, "D5"), (8, 2, "E5"), (10, 1, "D5"), (11, 1, "B4"), (12, 4, "G4")]
    answer = [(0, 2, "D5"), (2, 1, "G5"), (3, 1, "A5"), (4, 3, "A5"), (7, 1, "F#5"), (8, 2, "G5"), (10, 1, "F#5"), (11, 1, "E5"), (12, 3, "E5"), (15, 1, "D5")]
    for bar in range(26):
        _, notes, low = chords[bar % 4]
        b = bar * 4
        grow = min(1, 0.45 + bar / 18) if bar < 22 else 0.55
        pattern = [notes[0], notes[1], notes[2], notes[1], up(notes[0]), notes[2], notes[1], notes[2]]
        s.piano(b, 3.8, low, 0.75 * grow, -0.25)
        for i, n in enumerate(pattern):
            s.piano(b + i / 2 + s.rng.uniform(0, 0.02), 0.9, n, (0.5 if i % 4 == 0 else 0.36) * (0.7 + 0.3 * grow), -0.15 + 0.05 * i)
        if bar >= 8:
            for n, pan in zip(notes, (-0.5, 0, 0.5)):
                s.strings(b, 4, n, 0.34 * grow, pan, False)
        if 12 <= bar < 24:
            s.strings(b, 4, up(notes[2]), 0.3 * grow, 0.3, False)
            s.bass(b, 3.9, low, 0.3, 160, 1.0, 1.0)
    for start, tune in ((4, melody), (8, answer), (12, melody), (16, answer), (20, melody)):
        for at, d, n in tune:
            s.piano(start * 4 + at + s.rng.uniform(0, 0.03), d, n, 0.95, 0.15, 0.45)
            if start in (12, 16):
                s.piano(start * 4 + at + 0.02, d, up(n, -1), 0.4, 0.05)
    s.save(s.master({"piano": 1.0, "strings": 0.5, "bass": 0.5}, {"piano": 0.4, "strings": 0.55}, 3.0))


def mercado():
    """Guitarras y palmas, alegre y de andar por casa. Re mayor."""
    s = Song("mercado", 104, 36, 113)
    chords = [("D2", ["D4", "F#4", "A4", "D5"]), ("B1", ["D4", "F#4", "B4", "D5"]), ("G1", ["D4", "G4", "B4", "D5"]), ("A1", ["C#4", "E4", "A4", "E5"])]
    pick = [0, 2, 1, 3, 2, 1, 3, 2]
    tune = [(0, "F#5"), (0.5, "A5"), (1.5, "F#5"), (2, "E5"), (3, "D5"), (4, "D5"), (4.5, "F#5"), (5.5, "E5"), (6, "D5"), (7, "B4"), (8, "B4"), (8.5, "D5"), (9.5, "G5"), (10, "F#5"), (11, "D5"), (12, "E5"), (13, "C#5"), (14, "E5"), (15, "A5")]
    for bar in range(36):
        low, notes = chords[bar % 4]
        b = bar * 4
        full = 8 <= bar < 20 or bar >= 24
        for i in range(8):
            s.guitar(b + i / 2, notes[pick[i]], 0.75, -0.45, 1.1, 0.45)
        if bar >= 4:
            for at, g in ((0, 0.6), (1.5, 0.45), (2.5, 0.5), (3.5, 0.35)):
                for i, n in enumerate(notes):
                    s.guitar(b + at + i * 0.015, n, g, 0.45, 0.6, 0.6)
            s.slap(b, 1.2, low, 0.8)
            s.slap(b + 1.5, 0.8, low, 0.6)
            s.slap(b + 2.5, 1.2, up(low), 0.6)
            s.snap(b + 1, 0.8)
            s.snap(b + 3, 0.8)
        if full:
            s.kick(b, 0.9, 52, 130, 0.28)
            s.kick(b + 1.5, 0.5, 52, 130, 0.24)
            s.kick(b + 2, 0.8, 52, 130, 0.28)
            s.clap(b + 1, 0.7)
            s.clap(b + 3, 0.75)
            for i in range(8):
                s.shaker(b + i / 2, 0.8 if i % 2 else 0.5)
        if bar in (7, 23):
            for i in range(4):
                s.clap(b + 2 + i / 2, 0.4 + i * 0.12)
    for start in (8, 12, 16, 24, 28, 32):
        for at, n in tune:
            s.bell(start * 4 + at, n, 0.75, 0.15, 0.8)
            s.guitar(start * 4 + at, n, 0.5, 0.1, 0.7, 0.9)
    s.save(s.master({"guitar": 0.9, "bass": 0.8, "drums": 0.85, "snare": 0.8, "hats": 0.6, "keys": 0.6}, {"guitar": 0.14, "keys": 0.3, "snare": 0.22}, 1.1, 0.12))


def cristal():
    """Limpio y tecnológico, con mucho espacio. Mi bemol mayor."""
    s = Song("cristal", 112, 36, 127)
    chords = [("D#", ["D#4", "G4", "A#4", "D5"]), ("C", ["D#4", "G4", "C5", "D5"]), ("G#", ["D#4", "G#4", "C5", "G5"]), ("A#", ["D4", "F4", "A#4", "F5"])]
    lows = {"D#": "D#2", "C": "C2", "G#": "G#1", "A#": "A#1"}
    seq = [0, 2, 3, 1, 2, 0, 3, 2, 1, 3, 0, 2, 3, 1, 2, 3]
    for bar in range(36):
        root, notes = chords[(bar // 2) % 4]
        b = bar * 4
        full = 8 <= bar < 20 or bar >= 24
        for i, k in enumerate(seq):
            if (i * 7 + bar) % 5 == 0:
                continue
            s.keys(b + i / 4, 0.2, up(notes[k]), 0.5 if i % 4 == 0 else 0.34, 0.6 * np.sin(i * 1.3 + bar), 3.0, 0.8, 6.5)
        if bar % 2 == 0:
            s.pad(b, 8, notes, 0.85, 1900 if full else 1000, 0.7, 5)
        if bar >= 4:
            for at, d in ((0, 0.7), (0.75, 0.3), (1.5, 0.7), (2.5, 0.3), (3, 0.7)):
                s.bass(b + at, d, lows[root], 0.85, 420, 1.3, 1.0)
            s.snap(b + 1, 0.9, -0.1)
            s.snap(b + 3, 0.9, 0.1)
        if full:
            s.kick(b, 0.95, 48, 150, 0.3)
            s.kick(b + 1.5, 0.6, 48, 150, 0.26)
            s.kick(b + 2.5, 0.8, 48, 150, 0.3)
            for i in range(16):
                s.hat(b + i / 4, 0.42 if i % 4 == 2 else 0.2, 0.025, 0.3 * (-1) ** i)
            if bar % 2 == 1:
                s.bell(b + 2, up(notes[3]), 0.7, 0.3, 2.0)
                s.bell(b + 2.75, up(notes[2]), 0.5, -0.3, 2.0)
        if bar in (7, 23):
            s.riser(b, 4, 0.9)
        if bar in (8, 24):
            s.crash(b, 0.6)
    s.save(s.master({"keys": 0.85, "pad": 0.5, "bass": 0.85, "drums": 0.9, "snare": 0.7, "hats": 0.5}, {"keys": 0.42, "pad": 0.35, "snare": 0.2, "fx": 0.3}, 2.0, 0.35, echo={"keys": (0.75, 0.32, 3)}))


ALL = [medianoche, asfalto, horizonte, costa, pulso, domingo, cumbre, deriva, verbena, carta, mercado, cristal]

if __name__ == "__main__":
    wanted = sys.argv[1:]
    for track in ALL:
        if not wanted or track.__name__ in wanted:
            track()
