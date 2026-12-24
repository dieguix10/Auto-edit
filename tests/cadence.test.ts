import { describe, expect, it } from 'vitest';

import { lostFrames, suggestedFps } from '../src/core/cadence';
import type { Clip, MediaItem } from '../src/core/types';

const steady = (fps: number, seconds: number) => Array.from({ length: Math.round(fps * seconds) }, (_, i) => i / fps);
const video = (id: string, fps?: number): MediaItem => ({ id, kind: 'video', ref: id, name: id, width: 1920, height: 1080, duration: 20, size: 1, hasAudio: true, capturedAt: null, samples: null, ...(fps ? { fps } : null) });
const clip = (mediaId: string, duration: number, more: Partial<Clip> = {}): Clip => ({ id: mediaId + duration, mediaId, start: 0, duration, ...more }) as Clip;

describe('fotogramas perdidos al convertir', () => {
  it('no hay ninguno si llegan seguidos', () => {
    for (const fps of [24, 25, 29.97, 30, 60]) {
      const times = steady(fps, 2);
      times.forEach((t, i) => expect(lostFrames(times, i ? times[i - 1] : null, t)).toEqual([]));
    }
  });

  it('señala los que faltan, y a 60 le basta con uno de cada dos', () => {
    const thirty = steady(30, 2);
    expect(lostFrames(thirty, thirty[10], thirty[13])).toEqual([thirty[11], thirty[12]]);
    const sixty = steady(60, 2);
    expect(lostFrames(sixty, sixty[10], sixty[12])).toEqual([]);
    expect(lostFrames(sixty, sixty[10], sixty[15])).toEqual([sixty[12], sixty[14]]);
  });

  it('un hueco que ya estaba en el original no es una pérdida', () => {
    expect(lostFrames([0, 0.033, 0.2, 0.233], 0.033, 0.2)).toEqual([]);
  });

  it('si no llega el principio, también falta', () => {
    const times = steady(30, 1);
    expect(lostFrames(times, null, times[3])).toEqual(times.slice(0, 3));
  });

  it('sin índice del archivo cuenta los huecos', () => {
    expect(lostFrames(null, 1, 1.04)).toEqual([]);
    expect(lostFrames(null, 1, 1.1)).toHaveLength(2);
  });
});

describe('fluidez de la exportación', () => {
  const media = [video('cine', 23.976), video('movil', 29.97), video('pal', 25), video('antiguo')];

  it('respeta los vídeos de cine y los de 25', () => {
    expect(suggestedFps([clip('cine', 8), clip('movil', 2)], media, 30)).toBe(24);
    expect(suggestedFps([clip('pal', 8)], media, 30)).toBe(25);
  });

  it('en lo demás manda lo que haya elegido el usuario', () => {
    expect(suggestedFps([clip('movil', 8), clip('cine', 2)], media, 30)).toBe(30);
    expect(suggestedFps([clip('antiguo', 8)], media, 30)).toBe(30);
    expect(suggestedFps([clip('cine', 8)], media, 60)).toBe(60);
  });
});
