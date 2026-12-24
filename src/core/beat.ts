/** Encuentra el pulso de una canción a partir de su onda. Procesado de señal clásico, sin modelos. */

const FRAME = 1024;
const HOP = 256;

export interface BeatResult {
  bpm: number;
  /** Segundo del primer tiempo de compás. */
  offset: number;
  /** 0 a 1. Por debajo de 0,25 el pulso no es de fiar. */
  confidence: number;
}

export const MIN_CONFIDENCE = 0.25;

/** Transformada rápida de Fourier en el sitio; el tamaño debe ser potencia de dos. */
export function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const angle = (-2 * Math.PI) / size;
    const wr = Math.cos(angle);
    const wi = Math.sin(angle);
    for (let i = 0; i < n; i += size) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < size / 2; k++) {
        const a = i + k;
        const b = a + size / 2;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}

/** Cuánto aumenta la energía de un instante al siguiente: ahí están los golpes. */
function onsets(mono: Float32Array, rate: number): { all: Float32Array; low: Float32Array } {
  const frames = Math.max(0, Math.floor((mono.length - FRAME) / HOP));
  const all = new Float32Array(frames);
  const low = new Float32Array(frames);
  const window = Float32Array.from({ length: FRAME }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FRAME));
  const bins = FRAME / 2;
  const lowBin = Math.max(2, Math.round((160 / rate) * FRAME));
  let previous = new Float32Array(bins);
  const re = new Float32Array(FRAME);
  const im = new Float32Array(FRAME);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < FRAME; i++) {
      re[i] = mono[f * HOP + i] * window[i];
      im[i] = 0;
    }
    fft(re, im);
    const current = new Float32Array(bins);
    let sum = 0;
    let bass = 0;
    for (let k = 1; k < bins; k++) {
      current[k] = Math.log1p(20 * Math.hypot(re[k], im[k]));
      const rise = Math.max(0, current[k] - previous[k]);
      sum += rise;
      if (k <= lowBin) bass += rise;
    }
    if (f > 0) {
      all[f] = sum / bins + (bass / lowBin) * 0.6;
      low[f] = bass / lowBin;
    }
    previous = current;
  }
  // Resta la media local para que un pasaje fuerte no tape los golpes de uno suave.
  const span = Math.round((0.5 * rate) / HOP);
  const flat = new Float32Array(frames);
  let total = 0;
  for (let f = 0; f < frames; f++) {
    total += all[f] - (f >= span * 2 ? all[f - span * 2] : 0);
    const center = f - span;
    if (center >= 0) flat[center] = Math.max(0, all[center] - total / Math.min(f + 1, span * 2));
  }
  return { all: flat, low };
}

export function detectBeat(mono: Float32Array, rate: number): BeatResult | null {
  const { all, low } = onsets(mono, rate);
  const fps = rate / HOP;
  if (all.length < fps * 6) return null;
  let energy = 0;
  for (const v of all) energy += v * v;
  if (energy < 1e-6) return null;

  const correlation = (lag: number) => {
    const whole = Math.floor(lag);
    const part = lag - whole;
    let sum = 0;
    for (let i = 0; i + whole + 1 < all.length; i++) sum += all[i] * (all[i + whole] * (1 - part) + all[i + whole + 1] * part);
    return sum / energy;
  };
  // La repetición de un pulso también se nota a dos y a cuatro pulsos de distancia.
  const strength = (bpm: number) => {
    const lag = (60 / bpm) * fps;
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 118) / 0.75) ** 2);
    return ((correlation(lag) + correlation(lag * 2) + correlation(lag * 4)) / 3) * prior;
  };
  let best = 0;
  let top = -1;
  const curve: number[] = [];
  for (let bpm = 62; bpm <= 184; bpm += 0.5) {
    const s = strength(bpm);
    curve.push(s);
    if (s > top) {
      top = s;
      best = bpm;
    }
  }

  // Ajuste fino: a lo largo de toda la canción, un error de una décima ya se acumula.
  let fine = { bpm: best, phase: 0, score: -1 };
  for (let bpm = best - 0.6; bpm <= best + 0.6; bpm += 0.02) {
    const step = (60 / bpm) * fps;
    for (let p = 0; p < 24; p++) {
      const phase = (p / 24) * step;
      let sum = 0;
      let count = 0;
      for (let at = phase; at < all.length - 1; at += step) {
        const i = Math.round(at);
        sum += Math.max(all[i], all[i - 1] ?? 0, all[i + 1]);
        count++;
      }
      const score = sum / count;
      if (score > fine.score) fine = { bpm, phase, score };
    }
  }
  const nearest = Math.round(fine.bpm);
  // Casi toda la música producida usa tempos enteros.
  const bpm = Math.abs(nearest - fine.bpm) < 0.06 ? nearest : Math.round(fine.bpm * 100) / 100;
  const step = (60 / bpm) * fps;

  let downbeat = 0;
  let strongest = -1;
  for (let d = 0; d < 4; d++) {
    let sum = 0;
    for (let at = fine.phase + d * step; at < low.length - 1; at += step * 4) {
      const i = Math.round(at);
      sum += Math.max(low[i], low[i + 1], low[i - 1] ?? 0);
    }
    if (sum > strongest * 1.02) {
      strongest = sum;
      downbeat = d;
    }
  }

  curve.sort((a, b) => a - b);
  const typical = curve[Math.floor(curve.length / 2)];
  const confidence = Math.max(0, Math.min(1, (top - typical) * 2.2));
  // El marco ve el golpe cuando entra por su final, no por su centro.
  const latency = (FRAME * 0.62) / rate;
  const bar = (240 / bpm);
  const offset = (((fine.phase + downbeat * step) / fps + latency) % bar + bar) % bar;
  return { bpm, offset: Math.round(offset * 1000) / 1000, confidence: Math.round(confidence * 100) / 100 };
}

/**
 * Busca el compás en el que la canción sube de golpe y se mantiene arriba: el estribillo, el arranque.
 * Compara cuatro compases con los cuatro anteriores. null si la canción suena siempre parecida.
 */
export function findDrop(mono: Float32Array, rate: number, bpm: number, offset: number): number | null {
  const bar = 240 / bpm;
  const count = Math.floor((mono.length / rate - offset) / bar);
  if (count < 10) return null;
  const level: number[] = [];
  for (let b = 0; b < count; b++) {
    const from = Math.floor((offset + b * bar) * rate);
    const to = Math.floor((offset + (b + 1) * bar) * rate);
    let sum = 0;
    for (let i = from; i < to; i++) sum += mono[i] * mono[i];
    level.push(10 * Math.log10(sum / (to - from) + 1e-9));
  }
  const mean = (from: number) => level.slice(from, from + 4).reduce((a, b) => a + b, 0) / 4;
  const loudest = Math.max(...level);
  let best = -1;
  let top = 2.2;
  for (let b = 4; b + 4 <= count; b++) {
    const rise = mean(b) - mean(b - 4);
    // Subir desde el silencio inicial no es un estribillo si luego sigue subiendo.
    if (rise > top && mean(b) > loudest - 5) [best, top] = [b, rise];
  }
  return best < 0 ? null : Math.round((offset + best * bar) * 1000) / 1000;
}
