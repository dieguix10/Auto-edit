import { describe, expect, it } from 'vitest';

import { MIN_CLIP } from '@/core/planner';
import { MAX_PHOTO, sourceSpan, trimEdge, trimRoom } from '@/core/timeline';
import type { Clip, MediaItem } from '@/core/types';
import { filmTiles, rulerStep } from '@/features/editor/film';

const video = { id: 'v', kind: 'video', duration: 10 } as MediaItem;
const photo = { id: 'p', kind: 'photo', duration: 0 } as MediaItem;
const clip: Clip = { id: 'c', mediaId: 'v', start: 2, duration: 3 };

describe('recortar en la línea de tiempo', () => {
  it('el borde final cambia lo que dura y no dónde empieza', () => {
    expect(trimEdge(clip, video, 'end', 1.5)).toMatchObject({ start: 2, duration: 4.5 });
    expect(trimEdge(clip, video, 'end', -1)).toMatchObject({ start: 2, duration: 2 });
  });
  it('el borde inicial deja el final en el mismo fotograma', () => {
    for (const by of [-1.2, 0.7]) {
      const out = trimEdge(clip, video, 'start', by);
      expect(out.start).toBeCloseTo(2 + by);
      expect(out.start + out.duration).toBeCloseTo(5);
    }
  });
  it('no pasa del original ni del clip más corto', () => {
    expect(trimEdge(clip, video, 'end', 99)).toMatchObject({ start: 2, duration: 8 });
    expect(trimEdge(clip, video, 'start', -99)).toMatchObject({ start: 0, duration: 5 });
    expect(trimEdge(clip, video, 'end', -99).duration).toBeCloseTo(MIN_CLIP);
    expect(trimEdge(clip, video, 'start', 99).duration).toBeCloseTo(MIN_CLIP);
  });
  it('en cámara lenta y rápida cuenta segundos del montaje', () => {
    const slow = { ...clip, speed: 0.5 };
    const out = trimEdge(slow, video, 'start', -2);
    expect(out).toMatchObject({ start: 1, duration: 5 });
    expect(out.start + sourceSpan(out)).toBeCloseTo(2 + sourceSpan(slow));
    expect(trimRoom({ ...clip, speed: 2 }, video, 'end').most).toBeCloseTo(1);
    expect(trimRoom({ ...clip, speed: 2 }, video, 'start').least).toBeCloseTo(-1);
  });
  it('una foto se alarga por los dos lados hasta su máximo', () => {
    const still = { ...clip, mediaId: 'p', start: 0 };
    expect(trimEdge(still, photo, 'start', -2)).toMatchObject({ start: 0, duration: 5 });
    expect(trimEdge(still, photo, 'end', 99)).toMatchObject({ start: 0, duration: MAX_PHOTO });
  });
  it('un clip que ya era más corto que el mínimo no crece al tocarlo', () => {
    const tiny = { ...clip, duration: 0.2 };
    expect(trimRoom(tiny, video, 'end').least).toBeCloseTo(0);
    expect(trimEdge(tiny, video, 'start', 1).duration).toBeCloseTo(0.2);
  });
});

describe('fotogramas de la tira', () => {
  /** Posición de cada fotograma respecto al principio del clip. */
  const placed = ({ origin, tiles }: ReturnType<typeof filmTiles>) => tiles.map((t) => ({ ...t, left: t.left - origin }));
  const all = (c: Clip, scale: number) => placed(filmTiles(c, false, scale, -Infinity, Infinity));
  it('cubren el clip entero sin huecos', () => {
    for (const scale of [14, 56, 90, 220]) {
      const tiles = all(clip, scale);
      expect(tiles[0].left).toBeLessThanOrEqual(0);
      const last = tiles[tiles.length - 1];
      expect(last.left).toBeLessThan(clip.duration * scale);
      expect(last.left + last.width).toBeGreaterThanOrEqual(clip.duration * scale - 0.02);
      tiles.slice(1).forEach((t, i) => expect(t.left).toBeCloseTo(tiles[i].left + tiles[i].width));
      tiles.forEach((t) => expect(t.width).toBeGreaterThanOrEqual(44));
    }
  });
  it('al recortar por delante, cada fotograma sigue a la misma distancia del final', () => {
    const cut = trimEdge(clip, video, 'start', 0.8);
    const toEnd = (c: Clip) => new Map(all(c, 56).map((t) => [t.key, c.duration * 56 - t.left]));
    const before = toEnd(clip);
    for (const [key, distance] of toEnd(cut)) expect(distance).toBeCloseTo(before.get(key)!);
  });
  it('solo devuelve lo que está a la vista', () => {
    const long = { ...clip, start: 0, duration: 600 };
    const tiles = placed(filmTiles(long, false, 56, 10_000, 10_400));
    expect(tiles.length).toBeLessThan(12);
    expect(tiles[0].left).toBeLessThanOrEqual(10_000);
    expect(filmTiles(clip, false, 56, 500, 900).tiles).toEqual([]);
  });
  it('las cifras de la regla no se amontonan', () => {
    for (const scale of [14, 30, 56, 120, 220]) expect(rulerStep(scale) * scale).toBeGreaterThanOrEqual(72);
  });
});
