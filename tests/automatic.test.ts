import { execFileSync, spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { cameraPan, FrameMeter, GRID, lookDistance, sampleTimes } from '../src/core/analysis';
import { detectBeat, MIN_CONFIDENCE } from '../src/core/beat';
import { DEFAULT_COLOR, parseCube, resolveGrade } from '../src/core/color';
import { frameRect, smartFraming } from '../src/core/framing';
import { beatTimes, chooseTrack, trackDuration, TRACKS } from '../src/core/music';
import { alternateWindow, planMontage } from '../src/core/planner';
import { NO_EFFECTS } from '../src/core/effects';
import { sceneAt, type Shot, type Stage } from '../src/core/scene';
import { duckCurve, SoundMeter, spansWithoutSilence, speechMask } from '../src/core/sound';
import { changeDuration, changeStyle, makeSettings, upgradeSettings } from '../src/core/styles';
import { TEMPLATES } from '../src/core/templates';
import * as tl from '../src/core/timeline';
import type { Clip, EditSettings, FrameSample, MediaItem, Sighting, SoundProfile } from '../src/core/types';

const video = (id: string, duration: number, extra: Partial<MediaItem> = {}): MediaItem => ({
  id, kind: 'video', ref: id, name: `${id}.mov`, width: 1920, height: 1080, duration, size: 1000,
  hasAudio: true, capturedAt: null, samples: null, ...extra,
});
const set = (over: Partial<EditSettings> = {}) => makeSettings({ style: 'social', format: '9:16', targetDuration: 15, ...over });
const flat = (duration: number, over: (t: number) => Partial<FrameSample> = () => ({})): FrameSample[] =>
  sampleTimes(duration).map((t) => ({ t, luma: 0.5, motion: 0.03, sharpness: 0.1, contrast: 0.2, color: 0.2, shake: 0, look: Array(12).fill(120), ...over(t) }));
const ends = (clips: Clip[]) => tl.clipOffsets(clips).slice(1);

describe('música y ritmo', () => {
  it('los cortes caen en el golpe', () => {
    const media = [video('a', 60), video('b', 60), video('c', 60)];
    for (const track of TRACKS) for (const beat of ['beat', 'bar'] as const) {
      const s = set({ music: chooseTrack(track.id, 30), beat, targetDuration: 30 });
      const clips = planMontage(media, s);
      const grid = beatTimes(s.music, 60, 1);
      for (const e of ends(clips)) expect(Math.min(...grid.map((g) => Math.abs(g - e)))).toBeLessThan(0.02);
      expect(Math.abs(tl.totalDuration(clips) - 30)).toBeLessThan(240 / track.bpm + 0.1);
    }
  });
  it('sin música o sin ajuste al ritmo clava la duración', () => {
    const media = [video('a', 60), video('b', 60)];
    expect(tl.totalDuration(planMontage(media, set({ music: null })))).toBeCloseTo(15, 1);
    expect(tl.totalDuration(planMontage(media, set({ beat: 'off' })))).toBeCloseTo(15, 1);
  });
  it('el arranque de la pista cae dentro del montaje', () => {
    for (const t of TRACKS) for (const target of [15, 30, 60, null]) {
      const m = chooseTrack(t.id, target);
      const drop = t.drop * (240 / t.bpm) - m.start;
      expect(m.start).toBeGreaterThanOrEqual(0);
      expect(drop).toBeGreaterThan(0);
      expect(drop).toBeLessThan((target ?? 60) * 0.6);
      expect(m.duration).toBeCloseTo(trackDuration(t));
    }
  });
  // En GitHub no se omite nunca: si allí faltara ffmpeg, tiene que saltar el error.
  const canDecode = !!process.env.CI || !spawnSync('ffmpeg', ['-version']).error;
  const decode = (id: string) => {
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', `public/music-${id}.mp3`, '-t', '45', '-ac', '1', '-ar', '11025', '-f', 'f32le', '-'], { maxBuffer: 1e8 });
    return new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
  };
  it.skipIf(!canDecode).each(TRACKS.map((t) => [t.id, t.bpm] as const))('encuentra el pulso de %s', (id, bpm) => {
    const r = detectBeat(decode(id), 11025)!;
    // La mitad o el doble también sirven para cortar a ritmo.
    const ratio = [0.5, 1, 2].find((k) => Math.abs(r.bpm - bpm * k) < 0.3);
    expect(ratio, `${r.bpm} frente a ${bpm}`).toBeDefined();
    const beat = 60 / bpm;
    const off = ((r.offset % beat) + beat) % beat;
    expect(Math.min(off, beat - off)).toBeLessThan(0.05);
    expect(r.confidence).toBeGreaterThan(MIN_CONFIDENCE);
  });
  it('no inventa un pulso donde no lo hay', () => {
    let s = 3;
    const noise = Float32Array.from({ length: 11025 * 20 }, () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 0.3);
    expect(detectBeat(noise, 11025)?.confidence ?? 0).toBeLessThan(MIN_CONFIDENCE);
    expect(detectBeat(new Float32Array(11025 * 20), 11025)).toBeNull();
  });
});

describe('lo que pide el usuario', () => {
  it('nunca usa lo descartado y siempre incluye lo imprescindible', () => {
    const media = Array.from({ length: 24 }, (_, i) => video(`v${i}`, 10, i === 7 ? { use: 'must' } : i === 3 ? { use: 'skip' } : {}));
    for (let seed = 0; seed < 8; seed++) {
      const ids = planMontage(media, set({ seed })).map((c) => c.mediaId);
      expect(ids).toContain('v7');
      expect(ids).not.toContain('v3');
    }
  });
  it('más ritmo son más cortes', () => {
    const media = [video('a', 60), video('b', 60)];
    const count = (pace: number) => planMontage(media, set({ pace, music: null, style: 'travel', targetDuration: 30 })).length;
    expect(count(2)).toBeGreaterThan(count(1));
    expect(count(0.5)).toBeLessThan(count(1));
  });
  it('otra versión cambia el montaje, pero la misma versión se repite', () => {
    const media = [video('a', 60, { samples: flat(60) }), video('b', 60, { samples: flat(60) })];
    const plan = (seed: number) => planMontage(media, set({ seed })).map((c) => `${c.mediaId}${c.start}`).join();
    expect(plan(1)).toBe(plan(1));
    expect(plan(1)).not.toBe(plan(2));
  });
  it('busca el sujeto pedido', () => {
    const car: Sighting[] = [14, 15, 16].map((t) => ({ t, kind: 'vehicle', score: 0.8, box: [0.2, 0.3, 0.5, 0.5] }));
    const media = [video('a', 30, { samples: flat(30), sightings: car })];
    const clips = planMontage(media, set({ subject: 'vehicle', music: null, targetDuration: 15, style: 'cinematic' }));
    expect(clips.some((c) => c.start < 15 && c.start + c.duration > 15)).toBe(true);
  });
  it('evita repetir composición', () => {
    const look = (t: number) => ({ look: Array(12).fill(t < 20 ? 60 : 200), sharpness: t < 20 ? 0.12 : 0.1 });
    const media = [video('a', 40, { samples: flat(40, look) })];
    const twin = [video('b', 40, { samples: flat(40, look) })];
    const at = (variety: boolean) => planMontage([...media, ...twin], set({ variety, music: null, targetDuration: 15, pace: 0.5, style: 'cinematic' }));
    const bright = (clips: Clip[]) => clips.filter((c) => c.start + c.duration / 2 >= 20).length;
    expect(bright(at(true))).toBeGreaterThanOrEqual(bright(at(false)));
    expect(bright(at(true))).toBeGreaterThan(0);
  });
  it('evita los tramos temblorosos', () => {
    const media = [video('a', 20, { samples: flat(20, (t) => ({ shake: t < 10 ? 0.9 : 0 })) })];
    const [clip] = planMontage(media, set({ steady: true, music: null, targetDuration: 5, pace: 0.5 }));
    expect(clip.start).toBeGreaterThanOrEqual(9);
  });
  it('propone otro tramo distinto del que ya se usa', () => {
    const m = video('a', 30, { samples: flat(30) });
    const clip: Clip = { id: '1', mediaId: 'a', start: 5, duration: 3 };
    const start = alternateWindow(m, clip, [clip], set())!;
    expect(start + 3 <= 5.8 || start >= 7.2).toBe(true);
    expect(alternateWindow(video('b', 3), { ...clip, mediaId: 'b', start: 0 }, [], set())).toBeNull();
  });
});

describe('sonido', () => {
  const profile = (talk: (t: number) => boolean, duration: number): SoundProfile => {
    const n = Math.round(duration / 0.1);
    const on = Array.from({ length: n }, (_, i) => talk(i * 0.1));
    return { step: 0.1, level: on.map((v) => (v ? 0.7 : 0.25)), voice: on.map((v) => (v ? 0.8 : 0.3)) };
  };
  it('quita las pausas largas y respeta las cortas', () => {
    const p = profile((t) => t < 3 || (t >= 3.4 && t < 6) || t >= 9, 12);
    const spans = spansWithoutSilence(p, 12, 0.8);
    expect(spans).toHaveLength(2);
    expect(spans[0].end).toBeCloseTo(6.14, 1);
    expect(spans[1].start).toBeCloseTo(8.86, 1);
  });
  it('si siempre suena igual, no corta nada', () => {
    expect(spansWithoutSilence(profile(() => true, 10), 10, 0.8)).toEqual([{ start: 0, end: 10 }]);
    expect(spansWithoutSilence(null, 10, 0.8)).toEqual([{ start: 0, end: 10 }]);
  });
  it('podcast recorta las pausas', () => {
    const media = [video('a', 12, { sound: profile((t) => t < 4 || t > 9, 12) })];
    const clips = planMontage(media, set({ style: 'podcast', targetDuration: null }));
    expect(clips).toHaveLength(2);
    expect(tl.totalDuration(clips)).toBeLessThan(8);
  });
  it('distingue una voz de un motor y del silencio', () => {
    const rate = 16000;
    const tone = (parts: [number, number][]) => Float32Array.from({ length: rate }, (_, i) => parts.reduce((s, [f, a]) => s + a * Math.sin((2 * Math.PI * f * i) / rate), 0));
    const meter = new SoundMeter();
    meter.push(new Float32Array(rate), rate, 0);
    meter.push(tone([[70, 0.3], [140, 0.1]]), rate, 1);
    meter.push(tone([[150, 0.05], [600, 0.15], [1200, 0.1]]), rate, 2);
    const p = meter.finish()!;
    expect(p.level).toHaveLength(30);
    expect(p.level[5]).toBe(0);
    expect(p.voice[15]).toBeLessThan(0.2);
    expect(p.voice[25]).toBeGreaterThan(0.6);
    expect(p.level[25]).toBeGreaterThan(0.6);
  });
  it('la música baja mientras se habla', () => {
    const p = profile((t) => t >= 2 && t < 5, 10);
    expect(speechMask(p)[30]).toBe(true);
    const curve = duckCurve([{ profile: p, start: 0, duration: 10, speed: 1, volume: 1 }]);
    expect(curve[10]).toBeGreaterThan(0.95);
    expect(curve[35]).toBeLessThan(0.35);
    expect(curve[90]).toBeGreaterThan(0.9);
    expect(duckCurve([{ profile: p, start: 0, duration: 10, speed: 1, volume: 0 }])[35]).toBe(1);
  });
});

describe('encuadre', () => {
  it('nunca se sale de la imagen', () => {
    for (const source of [16 / 9, 9 / 16, 4 / 3]) for (const out of [16 / 9, 9 / 16, 1, 0.8]) for (const x of [0, 0.5, 1]) for (const zoom of [1, 2.5]) {
      const r = frameRect({ x, y: 1 - x, zoom, toX: 1 - x, toZoom: 1.5 }, source, out, 0.3, 1.2);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(1.000001);
      expect(r.y + r.h).toBeLessThanOrEqual(1.000001);
      expect((r.w * source) / r.h).toBeCloseTo(out, 4);
    }
  });
  it('se queda con una sola persona aunque haya dos y cambie cuál destaca más', () => {
    const left: Sighting['box'] = [0.08, 0.29, 0.5, 0.7];
    const right: Sighting['box'] = [0.56, 0.08, 0.37, 0.91];
    const sightings: Sighting[] = [0, 1, 2, 3].flatMap((t) => [
      { t, kind: 'person' as const, score: t < 2 ? 0.6 : 0.75, box: left },
      { t, kind: 'person' as const, score: t < 2 ? 0.75 : 0.6, box: right },
    ]);
    const f = smartFraming({ width: 1920, height: 1080, kind: 'video', sightings }, 0, 3, 9 / 16, 'any')!;
    expect(f.toX).toBeUndefined();
    expect([0.33, 0.745].some((x) => Math.abs(x - f.x) < 0.02)).toBe(true);
  });

  it('sigue al protagonista y no inventa si no lo ve', () => {
    const m = video('a', 10, { sightings: [1, 2].map((t) => ({ t, kind: 'vehicle' as const, score: 0.9, box: [0.7, 0.4, 0.2, 0.3] as [number, number, number, number] })) });
    expect(smartFraming(m, 0, 3, 9 / 16, 'any')!.x).toBeCloseTo(0.8, 1);
    expect(smartFraming(m, 6, 3, 9 / 16, 'any')).toBeUndefined();
    expect(smartFraming(m, 0, 3, 16 / 9, 'any')).toBeUndefined();
  });
});

describe('escena', () => {
  const shot = (over: Partial<Shot> = {}): Shot => ({
    kind: 'video', uri: 'a', start: 2, duration: 4, speed: 1, ramp: null, volume: 1, aspect: 16 / 9, framing: null, text: null, effect: null, gain: null,
    enter: 'black', in: 0, leave: 'black', out: 0, date: null, ...over,
  });
  const stage = (kind: Shot['enter'] = 'black', over: Partial<Stage> = {}): Stage => ({
    aspect: 16 / 9, shots: [shot({ leave: kind }), shot({ start: 10, speed: 2, enter: kind, in: 0.5 })], fit: 'fill', effects: NO_EFFECTS, beat: null, title: null, captions: null, overlays: [], ...over,
  });
  const offsets = [0, 4];
  it('encuentra el fotograma que toca, también acelerado', () => {
    expect(sceneAt(stage(), offsets, 1)!.layer).toMatchObject({ index: 0, source: 3 });
    expect(sceneAt(stage(), offsets, 5)!.layer).toMatchObject({ index: 1, source: 12 });
  });
  it('el encadenado sigue con el plano anterior y termina', () => {
    const early = sceneAt(stage('dissolve'), offsets, 4.1)!;
    expect(early.under!.index).toBe(0);
    expect(early.under!.source).toBeCloseTo(6.1);
    expect(early.under!.mix).toBeGreaterThan(0.8);
    expect(sceneAt(stage('dissolve'), offsets, 4.6)!.under).toBeNull();
  });
  it('cada transición usa lo suyo', () => {
    expect(sceneAt(stage('black'), offsets, 4)!.black).toBe(1);
    expect(sceneAt(stage('flash'), offsets, 4)!).toMatchObject({ black: 0 });
    expect(sceneAt(stage('flash'), offsets, 4)!.white).toBeGreaterThan(0.8);
    expect(sceneAt(stage('zoom'), offsets, 4)!.warp.zoom).toBeGreaterThan(1.3);
    expect(sceneAt(stage('slide'), offsets, 4.1)!).toMatchObject({ slide: expect.any(Number), under: { index: 0 } });
    // En pausa se ve el fotograma limpio.
    expect(sceneAt(stage('spin'), offsets, 4, true)!.warp).toMatchObject({ turn: 0, zoom: 1, smearX: 0 });
  });
  it('sin recortar, la imagen entera va dentro y el fondo la tapa', () => {
    const { layer } = sceneAt(stage('black', { aspect: 9 / 16, fit: 'blur' }), offsets, 1)!;
    expect(layer.rect).toMatchObject({ w: 1, h: 1 });
    expect(layer.inset!.w).toBe(1);
    expect(layer.inset!.h).toBeCloseTo(9 / 16 / (16 / 9), 2);
    expect(sceneAt(stage('black', { fit: 'blur' }), offsets, 1)!.layer.inset).toBeNull();
  });
  it('las capas entran y salen cuando toca', () => {
    const item = { id: 'o', kind: 'text' as const, text: 'Hola', style: 'clean' as const, color: '#FFFFFF', x: 0.5, y: 0.5, size: 1, turn: 0, opacity: 1, start: -2, seconds: null, anim: 'fade' as const };
    const s = stage('black', { overlays: [item, { ...item, start: 1, seconds: 2 }] });
    expect(sceneAt(s, offsets, 2)!.items.map((i) => i.index)).toEqual([1]);
    expect(sceneAt(s, offsets, 7)!.items.map((i) => i.index)).toEqual([0]);
    expect(sceneAt(s, offsets, 3.5)!.items).toEqual([]);
  });
});

describe('velocidad', () => {
  const media = [video('a', 10)];
  const clips: Clip[] = [{ id: '1', mediaId: 'a', start: 2, duration: 4 }];
  it('cambia la duración y conserva el tramo', () => {
    const [c] = tl.setSpeed(clips, '1', 2);
    expect(c).toMatchObject({ duration: 2, speed: 2, start: 2 });
    expect(tl.sourceSpan(c)).toBe(4);
    expect(tl.trimClip([c], '1', media[0], 6, 9)[0].duration).toBeCloseTo(2);
    const halves = tl.splitAt([c], 1, media);
    expect(halves[1].start).toBeCloseTo(4);
    expect(tl.isContinuous(halves[0], halves[1])).toBe(true);
  });
});

describe('color', () => {
  it('natural no toca la imagen', () => {
    const g = resolveGrade(DEFAULT_COLOR);
    expect([g.exposure, g.contrast, g.saturation, g.warmth, g.fade, g.vignette, g.grain].every((v) => v === 0)).toBe(true);
  });
  it('lee una LUT y rechaza las incompletas', () => {
    const lines = ['TITLE "x"', '# nota', 'LUT_3D_SIZE 2', ...Array.from({ length: 8 }, (_, i) => `${i & 1} ${(i >> 1) & 1} ${i >> 2}`)];
    const lut = parseCube(lines.join('\r\n'));
    expect(lut.size).toBe(2);
    expect([...lut.data.slice(4, 8)]).toEqual([255, 0, 0, 255]);
    expect(() => parseCube(lines.slice(0, -1).join('\n'))).toThrow('incompleta');
    expect(() => parseCube('hola')).toThrow();
  });
});

describe('medidas nuevas', () => {
  const paint = (shift: number) => {
    const rgba = new Uint8Array(GRID.width * GRID.height * 4);
    for (let y = 0; y < GRID.height; y++) for (let x = 0; x < GRID.width; x++) {
      const v = 128 + 60 * Math.sin((x + shift) * 0.5) + 50 * Math.cos(y * 0.6 + (x + shift) * 0.13);
      rgba.set([v, v, v, 255], (y * GRID.width + x) * 4);
    }
    return rgba;
  };
  const gray = (rgba: Uint8Array) => Uint8Array.from({ length: GRID.width * GRID.height }, (_, i) => rgba[i * 4]);
  it('distingue un paneo de un temblor', () => {
    expect(cameraPan(gray(paint(3)), gray(paint(0)))).toEqual([3, 0]);
    const run = (shifts: number[]) => {
      const meter = new FrameMeter();
      return shifts.map((s, i) => meter.measure(i, paint(s)).shake!).slice(2);
    };
    expect(Math.max(...run([0, 2, 4, 6, 8]))).toBeLessThan(0.1);
    expect(Math.min(...run([0, 3, 0, 3, 0]))).toBeGreaterThan(0.5);
  });
  it('reconoce composiciones parecidas', () => {
    expect(lookDistance([1, 2, 3], [1, 2, 3])).toBe(0);
    expect(lookDistance([0, 0], [255, 255])).toBe(1);
  });
});

describe('ajustes', () => {
  it('un proyecto antiguo se ve y se oye como antes', () => {
    const s = upgradeSettings({ style: 'cinematic', format: '16:9', targetDuration: 30, transitions: 'soft' } as never);
    expect(s).toMatchObject({ music: null, sourceVolume: 1, transition: 'black', silences: false, order: 'date', arc: false, overlays: [], effects: NO_EFFECTS });
    expect(s.design).toMatchObject({ moves: false, hits: false, rise: false, ambience: null });
    expect(s.color.match).toBe(0);
    expect(upgradeSettings(s)).toEqual(s);
  });
  it('cambiar de estilo respeta lo elegido por el usuario', () => {
    const base = set();
    expect(changeStyle(base, 'travel').music?.track).toBe('costa');
    expect(changeStyle({ ...base, music: chooseTrack('asfalto', 15) }, 'travel').music?.track).toBe('asfalto');
    expect(changeStyle(base, 'podcast')).toMatchObject({ music: null, silences: true });
    const loud = { ...base, music: { ...chooseTrack('asfalto', 15), volume: 0.3 } };
    expect(changeDuration(loud, 60).music).toMatchObject({ track: 'asfalto', volume: 0.3 });
  });
  it('las plantillas son válidas', () => {
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
    for (const t of TEMPLATES) expect(planMontage([video('a', 60), video('b', 60)], t.settings).length).toBeGreaterThan(0);
  });
});

describe('encuadre por la cara', () => {
  const arm = { t: 1, kind: 'person' as const, score: 0.9, box: [0, 0.2, 0.9, 0.8] as [number, number, number, number] };
  const media = (sightings: (typeof arm & { face?: [number, number] })[]) => ({ width: 1920, height: 1080, kind: 'video' as const, sightings });
  it('manda la cara, no el centro del cuerpo', () => {
    expect(smartFraming(media([{ ...arm, face: [0.72, 0.35] }]), 0, 3, 9 / 16, 'any')).toMatchObject({ x: 0.72 });
    expect(smartFraming(media([arm]), 0, 3, 9 / 16, 'any')).toMatchObject({ x: 0.45 });
  });
});
