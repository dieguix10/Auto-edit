import type { AmbienceId, SfxId } from './types';

/**
 * Sonidos sintetizados al momento. No hay archivos ni grabaciones: cada uno es una receta de ruido
 * filtrado, tonos y envolventes, así que no pesan nada y suenan igual en la vista previa y al exportar.
 */

export type Stereo = [Float32Array, Float32Array];

export interface Sfx {
  sound: Stereo;
  /** Segundo en el que golpea: es lo que se hace coincidir con el corte. */
  hit: number;
}

/** Ruido repetible, para que el mismo efecto no cambie entre la vista previa y la exportación. */
function noise(seed: number): () => number {
  let state = (seed * 7919 + 13) >>> 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2147483648 - 1;
  };
}

/** Filtro de estado variable: deja mover la frecuencia muestra a muestra sin chasquidos. */
class Svf {
  private low = 0;
  private band = 0;
  constructor(private readonly rate: number) {}
  run(x: number, hz: number, q: number): { low: number; band: number; high: number } {
    const g = Math.tan((Math.PI * Math.min(hz, this.rate * 0.45)) / this.rate);
    const k = 1 / q;
    const high = (x - (g + k) * this.band - this.low) / (1 + g * (g + k));
    const band = g * high + this.band;
    const low = g * band + this.low;
    this.band = g * high + band;
    this.low = g * band + low;
    return { low, band, high };
  }
}

const TAU = 2 * Math.PI;
const make = (rate: number, seconds: number): Stereo => [new Float32Array(Math.ceil(rate * seconds)), new Float32Array(Math.ceil(rate * seconds))];

function fill(rate: number, seconds: number, f: (t: number, i: number) => [number, number]): Stereo {
  const out = make(rate, seconds);
  const n = out[0].length;
  for (let i = 0; i < n; i++) {
    const [l, r] = f(i / rate, i);
    // Sin un cierre suave, el final de cualquier sonido es un chasquido.
    const edge = Math.min(1, (n - i) / (rate * 0.012));
    out[0][i] = l * edge;
    out[1][i] = r * edge;
  }
  return out;
}

/** Lleva el pico a un nivel conocido: así el volumen de cada efecto depende solo de la mezcla. */
function level(sound: Stereo, peak: number): Stereo {
  let top = 1e-6;
  for (const channel of sound) for (const v of channel) top = Math.max(top, Math.abs(v));
  for (const channel of sound) for (let i = 0; i < channel.length; i++) channel[i] *= peak / top;
  return sound;
}

function sweep(rate: number, seconds: number, hit: number, from: number, top: number, to: number, q: number, seed: number): Sfx {
  const random = noise(seed);
  const [a, b] = [new Svf(rate), new Svf(rate)];
  const sound = fill(rate, seconds, (t) => {
    const up = Math.min(1, t / hit);
    const down = Math.max(0, (t - hit) / (seconds - hit));
    const hz = t < hit ? from * (top / from) ** up : top * (to / top) ** down;
    const loud = t < hit ? up ** 2.6 : (1 - down) ** 2.2;
    const pan = Math.min(1, t / seconds);
    const x = a.run(random(), hz, q).band * loud;
    const y = b.run(random(), hz * 1.08, q).band * loud;
    // Cruza de izquierda a derecha.
    return [x * (1.15 - 0.7 * pan), y * (0.45 + 0.7 * pan)];
  });
  return { sound: level(sound, 0.7), hit };
}

const RECIPES: Record<SfxId, (rate: number) => Sfx> = {
  whoosh: (rate) => sweep(rate, 0.85, 0.42, 240, 3200, 420, 1.3, 1),
  swish: (rate) => sweep(rate, 0.42, 0.2, 900, 6500, 1800, 1.1, 2),
  reverse: (rate) => {
    const random = noise(3);
    const [a, b] = [new Svf(rate), new Svf(rate)];
    const hit = 1.1;
    const sound = fill(rate, 1.16, (t) => {
      const p = Math.min(1, t / hit);
      const loud = p ** 4 * (t > hit ? Math.exp(-(t - hit) * 90) : 1);
      return [a.run(random(), 900 + 5200 * p, 0.8).band * loud, b.run(random(), 1000 + 5600 * p, 0.8).band * loud];
    });
    return { sound: level(sound, 0.6), hit };
  },
  riser: (rate) => {
    const random = noise(4);
    const [a, b] = [new Svf(rate), new Svf(rate)];
    const seconds = 2.6;
    const hit = 2.55;
    let phase = 0;
    const sound = fill(rate, seconds, (t) => {
      const p = Math.min(1, t / hit);
      const hz = 110 * 2 ** (p * p * 3);
      phase += hz / rate;
      const tone = Math.sin(TAU * phase) * 0.4 + Math.sin(TAU * phase * 1.503) * 0.25 + Math.sin(TAU * phase * 2.01) * 0.18;
      // El trémolo se acelera: es lo que da sensación de urgencia.
      const beat = 0.65 + 0.35 * Math.sin(TAU * (2.5 * t + 1.6 * t * t));
      const loud = p ** 2.4 * (t > hit ? 0.2 : 1);
      const air = 500 * 2 ** (p * 3.6);
      return [(a.run(random(), air, 1.6).band * 1.5 + tone * beat) * loud, (b.run(random(), air * 1.1, 1.6).band * 1.5 + tone * beat) * loud];
    });
    return { sound: level(sound, 0.6), hit };
  },
  impact: (rate) => {
    const random = noise(5);
    const [a, b] = [new Svf(rate), new Svf(rate)];
    let phase = 0;
    const sound = fill(rate, 1.5, (t) => {
      phase += (46 + 130 * Math.exp(-t * 26)) / rate;
      const body = Math.tanh(Math.sin(TAU * phase) * 2.2) * Math.exp(-t * 3.6);
      const crack = Math.exp(-t * 42) * 1.1 + Math.exp(-t * 5) * 0.14;
      const cut = 700 + 5200 * Math.exp(-t * 16);
      return [body + a.run(random(), cut, 0.7).low * crack, body + b.run(random(), cut, 0.7).low * crack];
    });
    return { sound: level(sound, 0.85), hit: 0.004 };
  },
  boom: (rate) => {
    const random = noise(6);
    const [a, b] = [new Svf(rate), new Svf(rate)];
    let phase = 0;
    const sound = fill(rate, 3, (t) => {
      phase += (34 + 46 * Math.exp(-t * 3.4)) / rate;
      // Un armónico saturado: sin él, el altavoz de un móvil no reproduce nada de esto.
      const body = Math.tanh(Math.sin(TAU * phase) * 3) * 0.6 + Math.sin(TAU * phase * 3) * 0.16;
      const loud = Math.min(1, t / 0.012) * Math.exp(-t * 1.35);
      const air = Math.exp(-t * 3) * 0.3;
      return [body * loud + a.run(random(), 260, 0.8).low * air * 3, body * loud + b.run(random(), 260, 0.8).low * air * 3];
    });
    return { sound: level(sound, 0.85), hit: 0.02 };
  },
  shutter: (rate) => {
    const random = noise(7);
    const [a, b] = [new Svf(rate), new Svf(rate)];
    const click = (t: number, at: number, k: number) => (t < at ? 0 : Math.exp(-(t - at) * k));
    const sound = fill(rate, 0.2, (t) => {
      const loud = click(t, 0.004, 210) + 0.75 * click(t, 0.062, 170) + 0.18 * click(t, 0.02, 40);
      return [a.run(random(), 3400, 1.4).band * loud, b.run(random(), 3000, 1.4).band * loud];
    });
    return { sound: level(sound, 0.6), hit: 0.004 };
  },
  glitch: (rate) => {
    const random = noise(8);
    let held = 0;
    let tone = 300;
    const sound = fill(rate, 0.34, (t, i) => {
      const slice = Math.floor(t / 0.034);
      if (i % Math.floor(rate * 0.034) === 0) tone = 180 * 2 ** (((slice * 7) % 11) / 2.6);
      // Repetir muestras imita una señal digital que pierde datos.
      if (i % (6 + ((slice * 5) % 13)) === 0) held = Math.sign(Math.sin(TAU * tone * t)) * 0.6 + random() * 0.5;
      const on = (slice * 3) % 4 === 0 ? 0 : 1;
      const x = held * on * (1 - t / 0.36);
      return slice % 2 ? [x, x * 0.35] : [x * 0.35, x];
    });
    return { sound: level(sound, 0.42), hit: 0.01 };
  },
  pop: (rate) => {
    let phase = 0;
    const sound = fill(rate, 0.14, (t) => {
      phase += (320 + 780 * Math.min(1, t / 0.05)) / rate;
      const x = Math.sin(TAU * phase) * Math.min(1, t / 0.003) * Math.exp(-t * 38);
      return [x, x];
    });
    return { sound: level(sound, 0.6), hit: 0.01 };
  },
  sparkle: (rate) => {
    const notes = [1568, 2093, 2637, 3136, 4186];
    const sound = fill(rate, 1.3, (t) => {
      let l = 0;
      let r = 0;
      notes.forEach((hz, k) => {
        const s = t - k * 0.055;
        if (s < 0) return;
        const x = Math.sin(TAU * hz * s) * Math.exp(-s * 5.5) * Math.min(1, s / 0.002);
        l += x * (k % 2 ? 0.4 : 1);
        r += x * (k % 2 ? 1 : 0.4);
      });
      return [l, r];
    });
    return { sound: level(sound, 0.4), hit: 0.02 };
  },
};

const LOOP = 8;
const SEAM = 0.8;

/** Une el final con el principio para que el bucle no se note. */
function loop(rate: number, f: (t: number, i: number) => [number, number], rms: number): Stereo {
  const raw = make(rate, LOOP + SEAM);
  for (let i = 0; i < raw[0].length; i++) [raw[0][i], raw[1][i]] = f(i / rate, i);
  const out = make(rate, LOOP);
  const n = out[0].length;
  const seam = Math.floor(rate * SEAM);
  raw.forEach((channel, c) => {
    for (let i = 0; i < n; i++) {
      const p = i / seam;
      out[c][i] = i < seam ? channel[i] * Math.sqrt(p) + (channel[n + i] ?? 0) * Math.sqrt(1 - p) : channel[i];
    }
  });
  let sum = 0;
  for (const v of out[0]) sum += v * v;
  const gain = rms / (Math.sqrt(sum / n) + 1e-9);
  for (const channel of out) for (let i = 0; i < n; i++) channel[i] = Math.tanh(channel[i] * gain);
  return out;
}

const AMBIENT: Record<AmbienceId, (rate: number) => Stereo> = {
  rain: (rate) => {
    const random = noise(21);
    const [a, b, c] = [new Svf(rate), new Svf(rate), new Svf(rate)];
    let drop = 0;
    return loop(rate, () => {
      drop = random() > 0.9994 ? 1 : drop * 0.985;
      const splash = c.run(random() * drop, 2600, 2).band * 5;
      return [a.run(random(), 5200, 0.6).band + splash, b.run(random(), 5600, 0.6).band + splash * 0.6];
    }, 0.09);
  },
  sea: (rate) => {
    const random = noise(22);
    const [a, b] = [new Svf(rate), new Svf(rate)];
    return loop(rate, (t) => {
      // Dos olas por bucle: rompen rápido y se retiran despacio.
      const wave = (p: number) => (p < 0.28 ? (p / 0.28) ** 2 : ((1 - p) / 0.72) ** 1.6);
      const l = 0.16 + wave((t / 4) % 1);
      const r = 0.16 + wave((t / 4 + 0.94) % 1);
      return [a.run(random(), 420 + 1500 * l, 0.6).low * l, b.run(random(), 420 + 1500 * r, 0.6).low * r];
    }, 0.1);
  },
  wind: (rate) => {
    const random = noise(23);
    const [a, b] = [new Svf(rate), new Svf(rate)];
    return loop(rate, (t) => {
      const gust = 0.5 + 0.3 * Math.sin((TAU * t) / 8) + 0.2 * Math.sin((TAU * t) / 2.67 + 1);
      return [a.run(random(), 230 + 420 * gust, 2.6).band * (0.3 + gust), b.run(random(), 260 + 440 * gust, 2.6).band * (0.3 + gust)];
    }, 0.1);
  },
  fire: (rate) => {
    const random = noise(24);
    const [a, b, c] = [new Svf(rate), new Svf(rate), new Svf(rate)];
    let pop = 0;
    let side = 0;
    return loop(rate, () => {
      if (random() > 0.99985) {
        pop = 0.5 + 0.5 * Math.abs(random());
        side = random();
      }
      pop *= 0.9962;
      const snap = c.run(random() * pop, 1900, 1.4).band * 9;
      return [a.run(random(), 190, 0.7).low * 2 + snap * (0.6 - 0.4 * side), b.run(random(), 210, 0.7).low * 2 + snap * (0.6 + 0.4 * side)];
    }, 0.07);
  },
  night: (rate) => {
    const random = noise(25);
    const [a, b] = [new Svf(rate), new Svf(rate)];
    const chirp = (t: number, hz: number, every: number, shift: number) => {
      const p = ((t + shift) % every) / every;
      return p < 0.42 ? Math.sin(TAU * hz * t) * Math.max(0, Math.sin(TAU * 27 * t)) * Math.sin((Math.PI * p) / 0.42) : 0;
    };
    return loop(rate, (t) => {
      const near = chirp(t, 4300, 1.6, 0) * 0.5;
      const far = chirp(t, 4750, 2, 0.9) * 0.3;
      return [a.run(random(), 700, 0.6).low * 0.16 + near + far * 0.3, b.run(random(), 760, 0.6).low * 0.16 + near * 0.3 + far];
    }, 0.05);
  },
  vinyl: (rate) => {
    const random = noise(26);
    const [a, b] = [new Svf(rate), new Svf(rate)];
    let tick = 0;
    return loop(rate, () => {
      if (random() > 0.9997) tick = random();
      tick *= 0.93;
      return [a.run(random(), 3200, 0.5).band * 0.18 + tick, b.run(random(), 3400, 0.5).band * 0.18 + tick * 0.8];
    }, 0.03);
  },
};

const made = new Map<string, Sfx | Stereo>();

/** Cada sonido se calcula una vez por sesión: tarda unas centésimas y ocupa poco. */
export function sfx(id: SfxId, rate: number): Sfx {
  const key = `${id}@${rate}`;
  if (!made.has(key)) made.set(key, RECIPES[id](rate));
  return made.get(key) as Sfx;
}

/** Ambiente en bucle de ocho segundos. */
export function ambience(id: AmbienceId, rate: number): Stereo {
  const key = `~${id}@${rate}`;
  if (!made.has(key)) made.set(key, AMBIENT[id](rate));
  return made.get(key) as Stereo;
}
