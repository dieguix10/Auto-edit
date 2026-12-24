import type { FrameSample, Sighting, SubjectKind } from './types';
import type { StyleProfile } from './styles';

/** Rejilla a la que se reduce cada fotograma antes de medirlo. Igual en todos los motores. */
export const GRID = { width: 48, height: 27 } as const;
export const MAX_SAMPLES = 240;
/** Sube cuando cambia lo que se mide, para volver a mirar los archivos antiguos. */
export const ANALYSIS_VERSION = 4;

/** Reparte los instantes de muestreo: tres por segundo, con un tope por archivo. */
export function sampleTimes(duration: number): number[] {
  if (!(duration > 0)) return [];
  const count = Math.max(2, Math.min(MAX_SAMPLES, Math.floor(duration * 3)));
  const step = duration / count;
  return Array.from({ length: count }, (_, i) => (i + 0.5) * step);
}

/** Mide un fotograma ya reducido a grises de 8 bits. */
export function measureFrame(
  t: number,
  gray: Uint8Array | Uint8ClampedArray,
  previous: Uint8Array | Uint8ClampedArray | null,
  width: number = GRID.width,
  height: number = GRID.height,
): FrameSample {
  let sum = 0;
  let diff = 0;
  let edges = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const v = gray[i];
      sum += v;
      if (previous) diff += Math.abs(v - previous[i]);
      if (x + 1 < width) edges += Math.abs(gray[i + 1] - v);
      if (y + 1 < height) edges += Math.abs(gray[i + width] - v);
    }
  }
  const pixels = width * height;
  return {
    t: round(t),
    luma: round(sum / pixels / 255),
    motion: round(diff / pixels / 255),
    sharpness: round(edges / (2 * pixels) / 255),
  };
}

const round = (n: number) => Math.round(n * 10000) / 10000;

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

/**
 * Segundos en los que el archivo cambia de plano de golpe.
 * Un corte destaca sobre el movimiento habitual del propio vídeo, así que el umbral es relativo.
 */
export function findCuts(samples: FrameSample[]): number[] {
  if (samples.length < 4) return [];
  const typical = percentile(samples.slice(1).map((s) => s.motion), 0.5);
  const threshold = Math.max(0.14, typical * 4);
  const cuts: number[] = [];
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].motion > threshold) cuts.push((samples[i - 1].t + samples[i].t) / 2);
  }
  return cuts;
}

/** Escala común a todo el material: sin ella, un archivo soso puntuaría igual que uno espectacular. */
export interface Scale {
  motion: number;
  sharpness: number;
}

export function commonScale(all: FrameSample[]): Scale {
  return {
    motion: percentile(all.map((s) => s.motion), 0.95) || 1,
    sharpness: percentile(all.map((s) => s.sharpness), 0.95) || 1,
  };
}

/** Puntuación de 0 a 1 por muestra según el estilo. Pesa tanto el propio archivo como el conjunto. */
export function scoreSamples(samples: FrameSample[], style: StyleProfile, scale?: Scale, steady = false): number[] {
  const own = commonScale(samples);
  const all = scale ?? own;
  const level = (value: number, k: keyof Scale) => 0.6 * Math.min(1, value / own[k]) + 0.4 * Math.min(1, value / all[k]);
  return samples.map((s) => {
    const motion = 1 - Math.abs(level(s.motion, 'motion') - style.idealMotion);
    const sharp = level(s.sharpness, 'sharpness');
    let base = style.weights.motion * motion + style.weights.sharpness * sharp;
    // Una imagen plana y gris suele ser peor plano que una con contraste y color.
    if (s.contrast != null) base = base * 0.88 + 0.12 * Math.min(1, s.contrast * 2.5 + (s.color ?? 0) * 0.8);
    if (steady && s.shake != null) base *= 1 - 0.6 * s.shake;
    return base * exposure(s.luma);
  });
}

/** Lo que interesa de cada tipo cuando no se pide nada: una silla de fondo no hace interesante un plano. */
const INTEREST: Record<SubjectKind, number> = { person: 1, animal: 1, food: 0.8, vehicle: 0.9, object: 0.25 };

/** Cuánto se ve lo que se busca en un instante, de 0 a 1. */
export function subjectPresence(sightings: Sighting[] | null | undefined, t: number, wanted: 'any' | SubjectKind): number {
  let best = 0;
  for (const s of sightings ?? []) {
    if (Math.abs(s.t - t) > 0.9 || (wanted !== 'any' && s.kind !== wanted)) continue;
    best = Math.max(best, Math.min(1, s.score * 1.2) * Math.min(1, Math.sqrt(s.box[2] * s.box[3]) * 1.7) * (wanted === 'any' ? INTEREST[s.kind] : 1));
  }
  return best;
}

/** Diferencia entre dos composiciones, de 0 (iguales) a 1. */
export function lookDistance(a: number[] | undefined, b: number[] | undefined): number {
  if (!a || !b) return 1;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length / 255;
}

/** Penaliza lo casi negro y lo quemado; el resto pasa intacto. */
function exposure(luma: number): number {
  if (luma < 0.05) return 0.25;
  if (luma < 0.1) return 0.7;
  if (luma > 0.93) return 0.4;
  return 1;
}

/** Puntuación media de una ventana. Cruzar un cambio de plano la hunde. */
export function scoreWindow(
  samples: FrameSample[],
  scores: number[],
  cuts: number[],
  start: number,
  duration: number,
): number {
  const end = start + duration;
  let total = 0;
  let count = 0;
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].t >= start && samples[i].t <= end) {
      total += scores[i];
      count++;
    }
  }
  if (count === 0) return 0;
  const crosses = cuts.some((c) => c > start + 0.1 && c < end - 0.1);
  return (total / count) * (crosses ? 0.35 : 1);
}

/**
 * Mide fotogramas consecutivos de un archivo. Guarda el anterior para saber cuánto y hacia dónde
 * se ha movido la cámara. Recibe RGBA ya reducido a la rejilla.
 */
export class FrameMeter {
  private previous: Uint8Array | null = null;
  private pan: [number, number] | null = null;

  measure(t: number, rgba: Uint8Array | Uint8ClampedArray): FrameSample {
    const { width, height } = GRID;
    const pixels = width * height;
    const gray = new Uint8Array(pixels);
    let color = 0;
    const rgb = [0, 0, 0];
    let sum = 0;
    let squares = 0;
    const cells = new Array<number>(12).fill(0);
    for (let i = 0; i < pixels; i++) {
      const r = rgba[i * 4];
      const g = rgba[i * 4 + 1];
      const b = rgba[i * 4 + 2];
      const v = (r * 54 + g * 183 + b * 19) >> 8;
      gray[i] = v;
      sum += v;
      squares += v * v;
      color += Math.max(r, g, b) - Math.min(r, g, b);
      rgb[0] += r;
      rgb[1] += g;
      rgb[2] += b;
      const x = i % width;
      const y = (i - x) / width;
      cells[Math.floor(y / 9) * 4 + Math.floor(x / 12)] += v;
    }
    const base = measureFrame(t, gray, this.previous);
    const mean = sum / pixels;
    const pan = this.previous ? cameraPan(gray, this.previous) : null;
    // Un paneo suave mantiene la dirección; un temblor la cambia a cada momento.
    const shake = pan && this.pan ? Math.min(1, Math.hypot(pan[0] - this.pan[0], pan[1] - this.pan[1]) / 6) : 0;
    this.previous = gray;
    this.pan = pan;
    return {
      ...base,
      contrast: round(Math.sqrt(Math.max(0, squares / pixels - mean * mean)) / 127),
      color: round(color / pixels / 255),
      shake: round(shake),
      look: cells.map((c) => Math.round(c / 108)),
      rgb: rgb.map((v) => round(v / pixels / 255)) as [number, number, number],
    };
  }
}

const REACH = 5;

/** Desplazamiento global entre dos fotogramas, en puntos de la rejilla. null si no hay una coincidencia clara. */
export function cameraPan(gray: Uint8Array, previous: Uint8Array): [number, number] | null {
  const { width, height } = GRID;
  let best = Infinity;
  let still = 0;
  let at: [number, number] = [0, 0];
  for (let dy = -REACH; dy <= REACH; dy++) {
    for (let dx = -REACH; dx <= REACH; dx++) {
      let sum = 0;
      for (let y = REACH; y < height - REACH; y++) {
        for (let x = REACH; x < width - REACH; x++) {
          sum += Math.abs(gray[y * width + x] - previous[(y + dy) * width + x + dx]);
        }
      }
      if (dx === 0 && dy === 0) still = sum;
      if (sum < best) {
        best = sum;
        at = [dx, dy];
      }
    }
  }
  const area = (width - 2 * REACH) * (height - 2 * REACH);
  if (still - best < area * 0.5) return [0, 0];
  return best / area < 26 ? at : null;
}
