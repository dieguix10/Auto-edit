import { describe, expect, it } from 'vitest';
import { findCuts, measureFrame, sampleTimes } from '../src/core/analysis';
import { bytes, clock, preciseClock, shortDate } from '../src/core/format';
import { outputSize } from '../src/core/output';
import { MIN_CLIP, orderMedia, planMontage } from '../src/core/planner';
import { makeSettings } from '../src/core/styles';
import * as tl from '../src/core/timeline';
import type { Clip, EditSettings, FrameSample, MediaItem } from '../src/core/types';
import { validateCandidate } from '../src/core/validation';

const video = (id: string, duration: number, extra: Partial<MediaItem> = {}): MediaItem => ({
  id, kind: 'video', ref: id, name: `${id}.mov`, width: 1920, height: 1080, duration, size: 1000,
  hasAudio: true, capturedAt: null, samples: null, ...extra,
});
const settings = (over: Partial<EditSettings> = {}): EditSettings => ({
  ...makeSettings({ style: 'cinematic', format: '16:9', targetDuration: 15, music: null, reframe: 'center', photoMotion: false, silences: false }), ...over,
});
/** Muestras planas salvo un tramo con mucho movimiento. */
const samples = (duration: number, hot: [number, number]): FrameSample[] =>
  sampleTimes(duration).map((t) => ({
    t, luma: 0.5, sharpness: 0.1, motion: t >= hot[0] && t <= hot[1] ? 0.09 : 0.01,
  }));

function checkInvariants(clips: Clip[], media: MediaItem[]) {
  for (const c of clips) {
    const m = media.find((x) => x.id === c.mediaId)!;
    expect(c.start).toBeGreaterThanOrEqual(0);
    expect(c.duration).toBeGreaterThanOrEqual(Math.min(MIN_CLIP, m.duration || 1) - 0.002);
    if (m.kind === 'video') expect(c.start + c.duration).toBeLessThanOrEqual(m.duration + 0.002);
  }
  for (const a of clips) for (const b of clips) {
    if (a === b || a.mediaId !== b.mediaId) continue;
    const overlap = Math.min(a.start + a.duration, b.start + b.duration) - Math.max(a.start, b.start);
    expect(overlap).toBeLessThanOrEqual(0.002);
  }
}

describe('planificador', () => {
  it('clava la duración pedida cuando hay material de sobra', () => {
    const media = [video('a', 40), video('b', 25), video('c', 60)];
    for (const style of ['cinematic', 'travel', 'social'] as const) for (const target of [15, 30, 60]) {
      const clips = planMontage(media, settings({ style, targetDuration: target }));
      expect(tl.totalDuration(clips)).toBeCloseTo(target, 1);
      checkInvariants(clips, media);
    }
  });
  it('con poco material no inventa: usa lo que hay', () => {
    const media = [video('a', 3), video('b', 2)];
    const clips = planMontage(media, settings({ targetDuration: 60 }));
    checkInvariants(clips, media);
    expect(tl.totalDuration(clips)).toBeLessThanOrEqual(5.01);
    expect(new Set(clips.map((c) => c.mediaId)).size).toBe(2);
  });
  it('mantiene las invariantes con material aleatorio', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 300; n++) {
      const media = Array.from({ length: 1 + Math.floor(rnd() * 12) }, (_, i) =>
        rnd() < 0.2
          ? video(`p${i}`, 0, { kind: 'photo' })
          : video(`v${i}`, 0.2 + rnd() * 50, rnd() < 0.5 ? {} : { samples: samples(20, [3, 6]) }));
      const s = settings({
        style: (['cinematic', 'travel', 'social', 'podcast'] as const)[Math.floor(rnd() * 4)],
        targetDuration: [15, 30, 60, 90, null][Math.floor(rnd() * 5)],
      });
      const clips = planMontage(media, s);
      checkInvariants(clips, media);
      if (s.targetDuration) expect(tl.totalDuration(clips)).toBeLessThanOrEqual(s.targetDuration + 0.05);
    }
  });
  it('en redes sociales elige el tramo con más movimiento y abre con el mejor', () => {
    const media = [
      video('calm', 20, { samples: samples(20, [0, 0]) }),
      video('hot', 20, { samples: samples(20, [12, 15]) }),
    ];
    const clips = planMontage(media, settings({ style: 'social', targetDuration: 15 }));
    expect(clips.some((c) => c.mediaId === 'hot' && c.start < 15 && c.start + c.duration > 12)).toBe(true);
  });
  it('podcast conserva las tomas enteras y en orden', () => {
    const media = [video('a', 10), video('b', 8)];
    const clips = planMontage(media, settings({ style: 'podcast', targetDuration: null }));
    expect(clips.map((c) => [c.mediaId, c.start, c.duration])).toEqual([['a', 0, 10], ['b', 0, 8]]);
  });
  it('ordena por fecha solo si se conocen todas', () => {
    const late = video('late', 5, { capturedAt: 200 });
    const early = video('early', 5, { capturedAt: 100 });
    expect(orderMedia([late, early]).map((m) => m.id)).toEqual(['early', 'late']);
    expect(orderMedia([late, early, video('x', 5)]).map((m) => m.id)).toEqual(['late', 'early', 'x']);
  });
  it('reparte los planos cuando hay más archivos que huecos', () => {
    const media = Array.from({ length: 20 }, (_, i) => video(`v${i}`, 10));
    const ids = planMontage(media, settings({ targetDuration: 15, order: 'date' })).map((c) => c.mediaId);
    expect(ids[0]).toBe('v0');
    expect(ids.at(-1)).toBe('v19');
  });
});

describe('análisis', () => {
  it('detecta un cambio de plano y no el movimiento normal', () => {
    const s = samples(10, [0, 0]);
    expect(findCuts(s)).toEqual([]);
    s[12] = { ...s[12], motion: 0.4 };
    expect(findCuts(s)).toHaveLength(1);
  });
  it('mide luz, movimiento y bordes', () => {
    const flat = new Uint8Array(4 * 2).fill(128);
    const stripes = Uint8Array.from([0, 255, 0, 255, 0, 255, 0, 255]);
    expect(measureFrame(0, flat, null, 4, 2)).toMatchObject({ motion: 0, sharpness: 0 });
    const m = measureFrame(1, stripes, flat, 4, 2);
    expect(m.motion).toBeGreaterThan(0.4);
    expect(m.sharpness).toBeGreaterThan(0.3);
  });
});

describe('línea de tiempo', () => {
  const media = [video('a', 10), video('b', 6)];
  const clips: Clip[] = [
    { id: '1', mediaId: 'a', start: 1, duration: 4 },
    { id: '2', mediaId: 'b', start: 0, duration: 3 },
  ];
  it('localiza, mueve y elimina', () => {
    expect(tl.locate(clips, 5)).toEqual({ index: 1, local: 1 });
    expect(tl.locate(clips, 99)).toEqual({ index: 1, local: 3 });
    expect(tl.moveClip(clips, '2', -1).map((c) => c.id)).toEqual(['2', '1']);
    expect(tl.moveClip(clips, '2', 1)).toBe(clips);
    expect(tl.removeClip(clips, '1')).toHaveLength(1);
  });
  it('el recorte no sale del archivo', () => {
    expect(tl.trimClip(clips, '1', media[0], 8, 9)[0]).toMatchObject({ start: 8, duration: 2 });
    expect(tl.trimClip(clips, '1', media[0], -3, 0)[0]).toMatchObject({ start: 0, duration: MIN_CLIP });
  });
  it('dividir conserva la duración y no crea un fundido en medio', () => {
    const out = tl.splitAt(clips, 2, media);
    expect(out).toHaveLength(3);
    expect(tl.totalDuration(out)).toBeCloseTo(7);
    expect(out[1].start).toBe(3);
    const fades = tl.clipFades(out, 'strong');
    expect(fades[0].fadeOut).toBe(0);
    expect(fades[1].fadeIn).toBe(0);
    expect(fades[1].fadeOut).toBeGreaterThan(0);
    expect(tl.splitAt(clips, 0.1, media)).toBe(clips);
  });
  it('solo la intensidad máxima abre desde negro', () => {
    expect(tl.clipFades(clips, 'soft')[0].fadeIn).toBe(0);
    expect(tl.clipFades(clips, 'soft')[1].fadeIn).toBeGreaterThan(0);
    expect(tl.clipFades(clips, 'strong')[0].fadeIn).toBeGreaterThan(0);
  });
  it('la opacidad baja en los extremos', () => {
    const f = { fadeIn: 0.5, fadeOut: 0.5 };
    expect(tl.fadeOpacity(0, 4, f)).toBe(0);
    expect(tl.fadeOpacity(2, 4, f)).toBe(1);
    expect(tl.fadeOpacity(3.75, 4, f)).toBeCloseTo(0.5);
  });
});

describe('formato y validación', () => {
  it('tamaños y textos', () => {
    expect(outputSize('9:16', '1080p')).toEqual({ width: 1080, height: 1920 });
    expect(outputSize('16:9', '720p')).toEqual({ width: 1280, height: 720 });
    expect(clock(75)).toBe('1:15');
    expect(preciseClock(59.96)).toBe('1:00,0');
    expect(bytes(2_500_000)).toBe('2,5 MB');
    const now = new Date(2026, 11, 23, 9).getTime();
    expect(shortDate(new Date(2026, 11, 22, 23).getTime(), now)).toBe('Ayer');
  });
  it('rechaza lo que no puede usar', () => {
    const ok = { name: 'a.mov', kind: 'video' as const, size: 10, duration: 5 };
    expect(validateCandidate(ok, [])).toBeNull();
    expect(validateCandidate({ ...ok, kind: null }, [])).toBe('unsupported');
    expect(validateCandidate({ ...ok, duration: 0 }, [])).toBe('empty');
    expect(validateCandidate(ok, [{ name: 'a.mov', size: 10 }])).toBe('duplicate');
  });
});
