import { captionAt, type CaptionLine } from './captions';
import { frameRect, insideShare, type Rect } from './framing';
import { rampSpeed, warp } from './ramp';
import type { CaptionSettings, ClipEffect, EditSettings, EffectSettings, OverlayItem, Ramp, TitleSettings, TransitionKind } from './types';

/** Un clip con todo lo necesario para dibujarlo. */
export interface Shot {
  kind: 'video' | 'photo';
  uri: string;
  /** Segundo del original. */
  start: number;
  duration: number;
  speed: number;
  ramp: Ramp | null;
  volume: number;
  /** Ancho entre alto del original. */
  aspect: number;
  framing: Framing;
  text: string | null;
  effect: ClipEffect | null;
  /** Corrección de color respecto al resto del montaje. */
  gain: [number, number, number] | null;
  /** Grabado en Apple Log: hay que convertirlo antes de tocar nada más. Valor de `logMark`. */
  log?: number;
  /** Transición al entrar y al salir. Sin transición, los segundos son 0. */
  enter: TransitionKind;
  in: number;
  leave: TransitionKind;
  out: number;
  /** Fecha de grabación, para el marco que la enseña. */
  date: number | null;
}

type Framing = NonNullable<Parameters<typeof frameRect>[0]> | null;

/** Lo que hace falta para saber qué se ve en cualquier instante. */
export interface Stage {
  /** Ancho entre alto de la salida. */
  aspect: number;
  shots: Shot[];
  fit: EditSettings['fit'];
  effects: EffectSettings;
  /** Pulso de la música en segundos del montaje. */
  beat: { first: number; step: number } | null;
  title: TitleSettings | null;
  captions: { style: CaptionSettings; lines: CaptionLine[] } | null;
  overlays: OverlayItem[];
}

export interface Layer {
  index: number;
  /** Segundo del original que toca enseñar. */
  source: number;
  /** Segundos desde el principio del plano; pasa de su duración mientras se funde con el siguiente. */
  local: number;
  rect: Rect;
  /** Parte del cuadro que ocupa la imagen cuando no lo llena, y el recorte que hace de fondo. */
  inset: { w: number; h: number; back: Rect } | null;
  gain: Shot['gain'];
  log?: number;
}

/** Cómo se deforma la imagen en este instante. Todo a cero es la imagen tal cual. */
export interface Warp {
  /** Desplazamiento, en partes del cuadro. Los bordes se completan en espejo. */
  x: number;
  y: number;
  /** Rastro del movimiento, en partes del cuadro. */
  smearX: number;
  smearY: number;
  /** Radianes. */
  turn: number;
  zoom: number;
  /** De 0 a 1. */
  defocus: number;
  glitch: number;
  leak: number;
  glow: number;
  mono: number;
  mirror: boolean;
}

export interface Scene {
  layer: Layer;
  /** Plano anterior, mientras se ven los dos. `mix` es cuánto queda de él. */
  under: (Layer & { mix: number }) | null;
  /** De 0 a 1 mientras el plano nuevo empuja al anterior; null si no. */
  slide: number | null;
  warp: Warp;
  black: number;
  white: number;
  text: string | null;
  textAlpha: number;
  /** Segundos desde que apareció el título y hasta que se va; null si no toca. */
  title: { age: number; left: number } | null;
  /** Línea de subtítulo que toca y palabra que suena. */
  caption: { line: number; word: number; age: number } | null;
  items: { index: number; age: number; left: number }[];
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (p: number) => p * p * (3 - 2 * p);

/** Vaivén suave y repetible: suma de ondas que no coinciden. */
const sway = (t: number, seed: number) => Math.sin(t * 1.9 + seed) * 0.5 + Math.sin(t * 3.1 + seed * 2.3) * 0.3 + Math.sin(t * 5.3 + seed * 4.1) * 0.2;

/** Vibración seca, para los golpes. */
const rattle = (t: number, seed: number) => Math.sin(t * 71 + seed) * 0.6 + Math.sin(t * 113 + seed * 3) * 0.4;

/** Segundo del original en un punto de un plano. Pasado el final sigue a la velocidad que llevaba. */
export function sourceAt(shot: Pick<Shot, 'start' | 'duration' | 'speed' | 'ramp'>, local: number): number {
  const span = shot.duration * shot.speed;
  if (local > shot.duration) return shot.start + span + (local - shot.duration) * shot.speed * rampSpeed(shot.ramp, 1);
  return shot.start + span * warp(shot.ramp, clamp(local / shot.duration));
}

export function stageLength(shots: Pick<Shot, 'duration'>[]): number {
  return shots.reduce((sum, s) => sum + s.duration, 0);
}

/** Cuándo aparece y se va una capa. Los tiempos negativos se cuentan desde el final. */
export function itemSpan(item: Pick<OverlayItem, 'start' | 'seconds'>, total: number): { from: number; to: number } {
  const from = Math.max(0, item.start < 0 ? total + item.start : item.start);
  return { from, to: item.seconds == null ? total : Math.min(total, from + item.seconds) };
}

const STILL: Warp = { x: 0, y: 0, smearX: 0, smearY: 0, turn: 0, zoom: 1, defocus: 0, glitch: 0, leak: 0, glow: 0, mono: 0, mirror: false };

/** Una imagen quieta y sin nada encima, para las muestras. */
export function plainScene(rect: Rect): Scene {
  return { layer: { index: 0, source: 0, local: 0, rect, inset: null, gain: null }, under: null, slide: null, warp: STILL, black: 0, white: 0, text: null, textAlpha: 0, title: null, caption: null, items: [] };
}

/**
 * Qué se ve en un instante del montaje. Es la única descripción que existe:
 * la vista previa y la exportación dibujan exactamente lo mismo porque ambas salen de aquí.
 */
export function sceneAt(
  stage: Stage,
  offsets: number[],
  t: number,
  /** En pausa interesa ver el fotograma limpio, sin transiciones a medias. */
  still = false,
): Scene | null {
  const { shots, aspect: output, effects } = stage;
  if (shots.length === 0) return null;
  let index = 0;
  while (index < shots.length - 1 && t >= offsets[index + 1] - 1e-6) index++;
  const shot = shots[index];
  const local = Math.max(0, Math.min(shot.duration, t - offsets[index]));
  const left = shot.duration - local;
  const total = offsets[offsets.length - 1] + shots[shots.length - 1].duration;

  const w: Warp = { ...STILL, glow: effects.glow };
  let black = 0;
  let white = 0;
  if (!still) {
    // `k` vale 1 en el corte y 0 lejos de él; `side` dice por qué lado se mira.
    const cross = (kind: TransitionKind, k: number, side: 1 | -1) => {
      const hard = k ** 3;
      switch (kind) {
        case 'black':
          black = Math.max(black, k);
          break;
        case 'zoom':
          w.zoom *= 1 + 0.4 * hard;
          w.defocus = Math.max(w.defocus, 0.25 * hard);
          break;
        case 'whip':
          w.x += side * 0.95 * hard;
          w.smearX = Math.max(w.smearX, 0.34 * k * k);
          break;
        case 'spin':
          w.turn += side * 1.25 * hard;
          w.zoom *= 1 + 0.45 * k * k;
          w.smearX = Math.max(w.smearX, 0.05 * hard);
          break;
        case 'blur':
          w.defocus = Math.max(w.defocus, smooth(k));
          break;
        case 'leak':
          w.leak = Math.max(w.leak, smooth(k));
          break;
        case 'glitch':
          w.glitch = Math.max(w.glitch, 0.35 + 0.65 * k);
          break;
        case 'flash':
          if (side === 1) white = Math.max(white, 0.85 * k * k);
          break;
      }
    };
    if (shot.in > 0 && local < shot.in) cross(shot.enter, 1 - local / shot.in, 1);
    if (shot.out > 0 && left < shot.out) cross(shot.leave, 1 - left / shot.out, -1);
  }

  // --- efectos de todo el montaje ---
  if (effects.shake > 0) {
    const k = effects.shake;
    w.x += 0.011 * k * sway(t, 1);
    w.y += 0.009 * k * sway(t * 1.13, 7);
    w.turn += 0.012 * k * sway(t * 0.9, 13);
    w.zoom *= 1 + 0.045 * k;
  }
  if (effects.film > 0) {
    w.y += 0.0022 * effects.film * Math.sin(t * 23);
    w.x += 0.0012 * effects.film * Math.sin(t * 17);
  }
  if (effects.pulse > 0 && stage.beat) {
    // A más de 150 pulsos por minuto se late la mitad de veces.
    const step = stage.beat.step < 0.4 ? stage.beat.step * 2 : stage.beat.step;
    const since = (((t - stage.beat.first) % step) + step) % step;
    w.zoom *= 1 + 0.055 * effects.pulse * Math.exp(-since * 7);
  }

  // --- efecto propio del clip ---
  switch (shot.effect) {
    case 'punch':
      w.zoom *= 1 + 0.16 * smooth(clamp(local / 0.16));
      break;
    case 'shake': {
      const k = Math.exp(-local * 3.2);
      w.x += 0.02 * k * rattle(local, 2);
      w.y += 0.024 * k * rattle(local, 9);
      w.turn += 0.02 * k * rattle(local, 5);
      w.zoom *= 1.06;
      break;
    }
    case 'glitch':
      // Una ráfaga al entrar y otra de vez en cuando.
      if (local < 0.25 || (local * 0.8) % 1 > 0.88) w.glitch = Math.max(w.glitch, 0.75);
      break;
    case 'glow':
      w.glow = Math.max(w.glow, 0.85);
      break;
    case 'dream':
      w.glow = Math.max(w.glow, 0.7);
      w.defocus = Math.max(w.defocus, 0.16);
      break;
    case 'mono':
      w.mono = 1;
      break;
    case 'mirror':
      w.mirror = true;
      break;
  }

  const layerOf = (i: number, at: number): Layer => {
    const s = shots[i];
    const share = insideShare(s.aspect, output);
    const progress = clamp(at / s.duration);
    const loose = stage.fit !== 'fill' && Math.min(share.w, share.h) < 0.97;
    return {
      index: i,
      source: sourceAt(s, at),
      local: at,
      // Entera, la imagen conserva su propia forma: el encuadre solo actúa si se amplía.
      rect: frameRect(s.framing, s.aspect, loose ? s.aspect : output, progress),
      inset: loose ? { ...share, back: frameRect(null, s.aspect, output, progress, 1.1) } : null,
      gain: s.gain,
      log: s.log,
    };
  };

  const entering = !still && index > 0 && shot.in > 0 && local < shot.in;
  const overlap = entering && (shot.enter === 'dissolve' || shot.enter === 'slide');
  const p = overlap ? local / shot.in : 1;
  const spoken = stage.captions && captionAt(stage.captions.lines, t);
  return {
    layer: layerOf(index, local),
    under: overlap ? { ...layerOf(index - 1, shots[index - 1].duration + local), mix: shot.enter === 'dissolve' ? 1 - smooth(p) : 1 } : null,
    slide: overlap && shot.enter === 'slide' ? 1 - (1 - p) ** 3 : null,
    warp: w,
    black: clamp(black),
    white,
    text: shot.text,
    textAlpha: shot.text ? (still ? 1 : clamp(Math.min(local, left) / 0.16)) : 0,
    title: stage.title?.text.trim() && t < Math.min(stage.title.seconds, total) ? { age: still ? 99 : t, left: still ? 99 : Math.min(stage.title.seconds, total) - t } : null,
    caption: spoken && { ...spoken, age: still ? 99 : t - stage.captions!.lines[spoken.line].words[spoken.word].from },
    items: stage.overlays.flatMap((item, i) => {
      const { from, to } = itemSpan(item, total);
      return t >= from - 1e-6 && t < to ? [{ index: i, age: still ? 99 : t - from, left: still ? 99 : to - t }] : [];
    }),
  };
}
