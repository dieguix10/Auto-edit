import type { SoundProfile } from './types';

/** Decisiones que se toman escuchando: dónde hay voz y dónde sobra una pausa. */

const PAD = 0.14;

export function levelFromRms(rms: number): number {
  return Math.max(0, Math.min(1, (20 * Math.log10(rms + 1e-9) + 60) / 60));
}

function quantile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
}

/** Separa sonido de fondo. null si el archivo suena siempre igual: entonces no hay pausas que buscar. */
export function speechThreshold(profile: SoundProfile): number | null {
  const floor = quantile(profile.level, 0.1);
  const loud = quantile(profile.level, 0.9);
  if (loud - floor < 0.1) return null;
  return floor + (loud - floor) * 0.35;
}

/** Tramos que se conservan al quitar las pausas de más de `gap` segundos. */
export function spansWithoutSilence(profile: SoundProfile | null | undefined, duration: number, gap: number): { start: number; end: number }[] {
  const whole = [{ start: 0, end: duration }];
  if (!profile) return whole;
  const threshold = speechThreshold(profile);
  if (threshold == null) return whole;
  const spans: { start: number; end: number }[] = [];
  profile.level.forEach((level, i) => {
    if (level < threshold) return;
    const start = i * profile.step;
    const end = start + profile.step;
    const last = spans[spans.length - 1];
    if (last && start - last.end < gap) last.end = end;
    else spans.push({ start, end });
  });
  const padded = spans
    .map((s) => ({ start: Math.max(0, s.start - PAD), end: Math.min(duration, s.end + PAD) }))
    // Un chasquido suelto no es una frase.
    .filter((s) => s.end - s.start > 0.5);
  return padded.length ? padded : whole;
}

/** true en los pasos en los que alguien habla: suena por encima del fondo y dentro de la banda de la voz. */
export function speechMask(profile: SoundProfile): boolean[] {
  const threshold = speechThreshold(profile) ?? 0.62;
  return profile.level.map((level, i) => level >= threshold && profile.voice[i] > 0.55);
}

export const DUCK_STEP = 0.1;
const DUCKED = 0.28;

export interface DuckSource {
  profile: SoundProfile | null | undefined;
  start: number;
  duration: number;
  speed: number;
  volume: number;
}

/** Volumen de la música cada décima de segundo: baja rápido al hablar y vuelve despacio. */
export function duckCurve(clips: DuckSource[]): number[] {
  const target: number[] = [];
  let at = 0;
  for (const clip of clips) {
    const mask = clip.profile && clip.volume > 0.15 ? speechMask(clip.profile) : null;
    const step = clip.profile?.step ?? 1;
    while (target.length * DUCK_STEP < at + clip.duration - 1e-6) {
      const local = target.length * DUCK_STEP - at;
      const i = Math.floor((clip.start + Math.max(0, local) * clip.speed) / step);
      target.push(mask?.[i] ? DUCKED : 1);
    }
    at += clip.duration;
  }
  let gain = target[0] ?? 1;
  return target.map((wanted, i) => {
    // Se adelanta dos décimas para que la primera sílaba no quede tapada.
    const goal = Math.min(wanted, target[i + 1] ?? 1, target[i + 2] ?? 1);
    gain += (goal - gain) * (goal < gain ? 0.6 : 0.14);
    return Math.round(gain * 1000) / 1000;
  });
}

/** Filtro de un polo: suficiente para separar la voz del ruido del motor o del viento. */
class Pole {
  private low = 0;
  constructor(private readonly k: number) {}
  static at(hz: number, rate: number) {
    return new Pole(1 - Math.exp((-2 * Math.PI * hz) / rate));
  }
  lowpass(x: number): number {
    this.low += this.k * (x - this.low);
    return this.low;
  }
  highpass(x: number): number {
    return x - this.lowpass(x);
  }
}

export const SOUND_STEP = 0.1;

/** Mide volumen y voz mientras el sonido se va decodificando, sin tenerlo entero en memoria. */
export class SoundMeter {
  private readonly total: number[] = [];
  private readonly speech: number[] = [];
  private readonly count: number[] = [];
  private filters: { rate: number; high: [Pole, Pole]; low: [Pole, Pole] } | null = null;

  /** `at` es el segundo del archivo en el que empieza el bloque. */
  push(mono: Float32Array, rate: number, at: number): void {
    if (this.filters?.rate !== rate) {
      this.filters = { rate, high: [Pole.at(300, rate), Pole.at(300, rate)], low: [Pole.at(3000, rate), Pole.at(3000, rate)] };
    }
    const { high, low } = this.filters;
    for (let i = 0; i < mono.length; i++) {
      const x = mono[i];
      const band = low[1].lowpass(low[0].lowpass(high[1].highpass(high[0].highpass(x))));
      const step = Math.floor((at + i / rate) / SOUND_STEP);
      if (step < 0) continue;
      while (this.total.length <= step) {
        this.total.push(0);
        this.speech.push(0);
        this.count.push(0);
      }
      this.total[step] += x * x;
      this.speech[step] += band * band;
      this.count[step]++;
    }
  }

  finish(): SoundProfile | null {
    if (this.total.length === 0) return null;
    return {
      step: SOUND_STEP,
      level: this.total.map((v, i) => round(this.count[i] ? levelFromRms(Math.sqrt(v / this.count[i])) : 0)),
      // Los filtros suaves se comen parte de la banda; el factor lo compensa.
      voice: this.total.map((v, i) => round(v > 1e-9 ? Math.min(1, (this.speech[i] / v) * 2) : 0)),
    };
  }
}

const round = (n: number) => Math.round(n * 1000) / 1000;
