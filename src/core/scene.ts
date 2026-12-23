import { frameRect, type Rect } from './framing';
import type { Framing, TitleSettings, TransitionKind } from './types';

/** Un clip con todo lo necesario para dibujarlo. */
export interface Shot {
  kind: 'video' | 'photo';
  uri: string;
  /** Segundo del original. */
  start: number;
  duration: number;
  speed: number;
  volume: number;
  /** Ancho entre alto del original. */
  aspect: number;
  framing: Framing | null;
  text: string | null;
  in: number;
  out: number;
}

export interface Layer {
  index: number;
  /** Segundo del original que toca enseñar. */
  source: number;
  rect: Rect;
}

export interface Scene {
  layer: Layer;
  /** Plano anterior, mientras dura un encadenado. `mix` es cuánto se ve todavía. */
  under: (Layer & { mix: number }) | null;
  black: number;
  white: number;
  text: string | null;
  textAlpha: number;
  title: number;
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));

/**
 * Qué se ve en un instante del montaje. Es la única descripción que existe:
 * la vista previa y la exportación dibujan exactamente lo mismo porque ambas salen de aquí.
 */
export function sceneAt(
  shots: Shot[],
  offsets: number[],
  t: number,
  output: number,
  transition: TransitionKind,
  title: TitleSettings | null,
  /** En pausa interesa ver el fotograma limpio, sin fundidos a medias. */
  still = false,
): Scene | null {
  if (shots.length === 0) return null;
  let index = 0;
  while (index < shots.length - 1 && t >= offsets[index + 1] - 1e-6) index++;
  const shot = shots[index];
  const local = Math.max(0, Math.min(shot.duration, t - offsets[index]));
  const left = shot.duration - local;

  let punch = 1;
  if (transition === 'zoom' && !still) {
    if (shot.in > 0 && local < shot.in) punch = 1 + 0.4 * (1 - local / shot.in) ** 3;
    if (shot.out > 0 && left < shot.out) punch = 1 + 0.4 * (1 - left / shot.out) ** 3;
  }
  const layerOf = (i: number, at: number, zoom: number): Layer => {
    const s = shots[i];
    return {
      index: i,
      source: s.start + at * s.speed,
      rect: frameRect(s.framing, s.aspect, output, clamp(at / s.duration), zoom),
    };
  };

  const under =
    transition === 'dissolve' && !still && index > 0 && local < shot.in
      ? { ...layerOf(index - 1, shots[index - 1].duration + local, 1), mix: 1 - smooth(local / shot.in) }
      : null;

  let black = 0;
  if (transition === 'black' && !still) {
    const inn = shot.in > 0 ? local / shot.in : 1;
    const out = shot.out > 0 ? left / shot.out : 1;
    black = 1 - clamp(Math.min(inn, out));
  }
  const total = offsets[offsets.length - 1] + shots[shots.length - 1].duration;
  const titleEnd = title ? Math.min(title.seconds, total) : 0;
  return {
    layer: layerOf(index, local, punch),
    under,
    black,
    white: transition === 'flash' && !still && shot.in > 0 && local < shot.in ? 0.85 * (1 - local / shot.in) ** 2 : 0,
    text: shot.text,
    textAlpha: shot.text ? (still ? 1 : clamp(Math.min(local, left) / 0.16)) : 0,
    title: title?.text.trim() && t < titleEnd ? (still ? 1 : clamp(Math.min(t / 0.5, (titleEnd - t) / 0.5))) : 0,
  };
}

const smooth = (p: number) => p * p * (3 - 2 * p);
