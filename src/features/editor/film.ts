import { speedOf } from '@/core/timeline';
import type { Clip } from '@/core/types';

/** Las miniaturas se guardan cada medio segundo: la película usa esos mismos instantes. */
const GRID = 0.5;
const NARROWEST = 44;

export interface Tile {
  key: number;
  /** Segundo del original. */
  time: number;
  /** Desde el principio del original, no del clip. */
  left: number;
  width: number;
}

/**
 * Fotogramas de un clip entre dos puntos de su tira, en píxeles. Van anclados al original, así que
 * al recortar se tapan o se descubren, pero no se mueven ni se estiran. `origin` es lo que hay que
 * correrlos para que el primero visible quede donde empieza el clip.
 */
export function filmTiles(clip: Clip, photo: boolean, scale: number, from: number, to: number): { origin: number; tiles: Tile[] } {
  const perSecond = scale / (photo ? 1 : speedOf(clip));
  let step = GRID;
  while (step * perSecond < NARROWEST) step *= 2;
  const width = step * perSecond;
  const origin = (photo ? 0 : clip.start) * perSecond;
  const end = origin + Math.min(to, clip.duration * scale);
  const tiles: Tile[] = [];
  for (let key = Math.floor((origin + Math.max(0, from)) / width + 1e-6); ; key++) {
    const left = key * width;
    if (left >= end - 0.01) return { origin, tiles };
    tiles.push({ key, time: photo ? 0 : key * step, left, width });
  }
}

/** Cada cuántos segundos se pone una cifra en la regla para que no se amontonen. */
export function rulerStep(scale: number): number {
  return [1, 2, 5, 10, 15, 30, 60, 120].find((s) => s * scale >= 72) ?? 300;
}
