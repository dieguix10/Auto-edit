import { describe, expect, it } from 'vitest';
import { FEATURES } from '../src/core/features';
import { matchGains } from '../src/core/match';
import { chooseTrack, dropTime, placeDrop, TRACKS } from '../src/core/music';
import { layOut, planMontage } from '../src/core/planner';
import { rampSpeed, warp } from '../src/core/ramp';
import { sourceAt } from '../src/core/scene';
import { ambience, sfx } from '../src/core/sfx';
import { AMBIENCE_ORDER, NO_DESIGN, RAMP_ORDER, SOUND_ORDER, TITLE_ORDER } from '../src/core/effects';
import { placeSounds } from '../src/core/soundscape';
import { explain, suggestStyle } from '../src/core/story';
import { makeSettings, STYLE_ORDER, STYLES, TRANSITION_ORDER } from '../src/core/styles';
import { CATEGORIES, STARTS, TEMPLATES } from '../src/core/templates';
import { habits, learn, NO_TASTE, tasteBonus, tasteLength } from '../src/core/taste';
import * as tl from '../src/core/timeline';
import { secondsOf, transitionsOf } from '../src/core/transitions';
import type { Clip, EditSettings, FrameSample, MediaItem, Sighting, SubjectKind } from '../src/core/types';

const samples = (duration: number, over: (t: number) => Partial<FrameSample> = () => ({})): FrameSample[] =>
  Array.from({ length: Math.floor(duration * 3) }, (_, i) => i / 3).map((t) => ({ t, luma: 0.5, motion: 0.03, sharpness: 0.1, contrast: 0.2, color: 0.2, shake: 0, look: Array(12).fill(120), rgb: [0.5, 0.5, 0.5] as [number, number, number], ...over(t) }));
const media = (id: string, duration: number, extra: Partial<MediaItem> = {}): MediaItem => ({
  id, kind: 'video', ref: id, name: `${id}.mov`, width: 1920, height: 1080, duration, size: 1000, hasAudio: true, capturedAt: null, samples: samples(duration), ...extra,
});
const sees = (kind: SubjectKind, many = 1): Sighting[] => [1, 2, 3].flatMap((t) => Array.from({ length: many }, () => ({ t, kind, score: 0.8, box: [0.3, 0.3, 0.2, 0.3] as [number, number, number, number] })));
const set = (over: Partial<EditSettings> = {}) => makeSettings({ style: 'cinematic', format: '16:9', targetDuration: 30, ...over });
const varied = () => ['a', 'b', 'c', 'd', 'e'].map((id, k) => media(id, 25, { samples: samples(25, (t) => ({ motion: 0.02 + 0.1 * Math.abs(Math.sin(t * 0.4 + k)), sharpness: 0.05 + 0.02 * k, look: Array.from({ length: 12 }, (_, i) => (i * 40 * (k + 1) + Math.floor(t / 3) * 60) % 255) })) }));

describe('estructura', () => {
  it('abre, crece, rompe y cierra, en ese orden', () => {
    const settings = set();
    const clips = planMontage(varied(), settings);
    const roles = clips.map((c) => c.note!.role);
    const order = ['open', 'build', 'peak', 'close'];
    expect(roles[0]).toBe('open');
    expect(roles.at(-1)).toBe('close');
    expect(roles).toContain('peak');
    expect(roles.map((r) => order.indexOf(r))).toEqual([...roles.map((r) => order.indexOf(r))].sort());
    // El momento fuerte empieza donde rompe la música.
    const at = tl.clipOffsets(clips)[roles.indexOf('peak')];
    expect(Math.abs(at - dropTime(settings.music, 30)!)).toBeLessThan(2.5);
    for (const c of clips) expect(explain(c.note!)).toMatch(/^(Apertura|Desarrollo|Momento fuerte|Cierre)/);
  });
  it('en el momento fuerte los planos son más cortos', () => {
    const clips = planMontage(varied(), set({ beat: 'beat' }));
    const mean = (role: string) => {
      const list = clips.filter((c) => c.note!.role === role);
      return list.reduce((s, c) => s + c.duration, 0) / list.length;
    };
    expect(mean('peak')).toBeLessThan(mean('open'));
  });
  it('todos los estilos y plantillas dan un montaje que cabe en su material', () => {
    const list = varied();
    for (const settings of [...STYLE_ORDER.map((style) => makeSettings({ style })), ...TEMPLATES.map((t) => t.settings)]) {
      const clips = planMontage(list, settings);
      expect(clips.length).toBeGreaterThan(0);
      for (const c of clips) {
        expect(c.start).toBeGreaterThanOrEqual(0);
        expect(c.start + tl.sourceSpan(c)).toBeLessThanOrEqual(25.01);
      }
    }
  });
  it('a mano entra todo entero menos lo descartado', () => {
    const clips = layOut([media('a', 8), media('b', 5, { use: 'skip' }), media('c', 0, { kind: 'photo' })]);
    expect(clips.map((c) => [c.mediaId, c.duration])).toEqual([['a', 8], ['c', 2.5]]);
  });
});

describe('elegir el estilo', () => {
  const pick = (list: MediaItem[]) => suggestStyle(list).style;
  it('se guía por lo que hay', () => {
    expect(pick([1, 2, 3, 4].map((i) => media(`p${i}`, 0, { kind: 'photo', samples: null })))).toBe('memories');
    expect(pick([media('a', 10, { sightings: sees('food') }), media('b', 10, { sightings: sees('food') })])).toBe('food');
    expect(pick([media('a', 10, { sightings: sees('person', 4) }), media('b', 10, { sightings: sees('person', 4) })])).toBe('event');
    expect(pick([media('a', 10, { samples: samples(10, () => ({ motion: 0.15 })) })])).toBe('sport');
    expect(pick([media('a', 10, { capturedAt: 0 }), media('b', 10, { capturedAt: 3 * 86_400_000 })])).toBe('travel');
    expect(pick([media('a', 30), media('b', 40)])).toBe('cinematic');
  });
  it('siempre da un motivo', () => expect(suggestStyle([]).reason).toBeTruthy());
});

describe('aprender', () => {
  const clip = (id: string, trait: 'motion' | 'calm', duration = 2): Clip => ({ id, mediaId: 'a', start: 0, duration, note: { role: 'build', traits: [trait] } });
  const proposal = [clip('1', 'motion'), clip('2', 'motion'), clip('3', 'calm'), clip('4', 'calm')];
  it('prefiere lo que se conserva y evita lo que se quita', () => {
    let taste = NO_TASTE;
    for (let i = 0; i < 4; i++) taste = learn(taste, proposal, proposal.slice(0, 2));
    expect(tasteBonus(taste, ['motion'])).toBeGreaterThan(0.02);
    expect(tasteBonus(taste, ['calm'])).toBeLessThan(-0.02);
    expect(habits(taste)).toEqual(expect.arrayContaining([{ trait: 'motion', likes: true }, { trait: 'calm', likes: false }]));
  });
  it('con un solo montaje no cambia nada', () => {
    const taste = learn(NO_TASTE, proposal, [clip('1', 'motion', 3)]);
    expect(tasteBonus(taste, ['motion', 'calm'])).toBe(0);
    expect(tasteLength(taste)).toBe(1);
  });
});

describe('rampas', () => {
  it('no cambian qué tramo se usa', () => {
    for (const ramp of RAMP_ORDER) {
      expect(warp(ramp, 0)).toBeCloseTo(0);
      expect(warp(ramp, 1)).toBeCloseTo(1);
      for (let p = 0.05; p < 1; p += 0.05) {
        expect((warp(ramp, p + 1e-4) - warp(ramp, p - 1e-4)) / 2e-4).toBeCloseTo(rampSpeed(ramp, p), 3);
        expect(rampSpeed(ramp, p)).toBeGreaterThan(0.2);
      }
      const shot = { start: 3, duration: 2, speed: 1.5, ramp };
      expect(sourceAt(shot, 2)).toBeCloseTo(6);
    }
  });
  it('partir un clip con rampa conserva la duración', () => {
    const list = [media('a', 20)];
    const halves = tl.splitAt([{ id: '1', mediaId: 'a', start: 2, duration: 4, speed: 1.5, ramp: 'hit' }], 2, list);
    expect(halves).toHaveLength(2);
    expect(tl.totalDuration(halves)).toBeCloseTo(4);
    expect(halves[1].start).toBeCloseTo(5, 1);
  });
});

describe('igualar tomas', () => {
  const list = [0.2, 0.5, 0.52].map((v, i) => media(`${i}`, 10, { samples: samples(10, () => ({ rgb: [v, v, v] })) }));
  const clips: Clip[] = list.map((m) => ({ id: m.id, mediaId: m.id, start: 1, duration: 3 }));
  it('acerca las que se apartan, con límite', () => {
    const [dark, mid] = matchGains(clips, list, 1);
    expect(dark![0]).toBeGreaterThan(1.1);
    expect(dark![0]).toBeLessThan(1.45);
    expect(mid![0]).toBeCloseTo(1, 1);
    expect(matchGains(clips, list, 0)).toEqual([null, null, null]);
  });
});

describe('transiciones', () => {
  const clips = planMontage(varied(), set());
  it('«Variadas» mezcla y deja cortes limpios', () => {
    const kinds = transitionsOf(clips, set({ transition: 'mixed', style: 'social' }));
    expect(new Set(kinds).size).toBeGreaterThan(2);
    expect(kinds).toContain('cut');
  });
  it('la de un clip manda sobre la del montaje', () => {
    const own = clips.map((c, i) => (i === 2 ? { ...c, transition: 'spin' as const } : c));
    expect(transitionsOf(own, set({ transition: 'dissolve' }))[2]).toBe('spin');
    expect(secondsOf('spin', 'none', true)).toBeGreaterThan(0);
    expect(secondsOf('spin', 'none', false)).toBe(0);
    for (const kind of TRANSITION_ORDER) expect(secondsOf(kind, 'strong', false)).toBeGreaterThan(secondsOf(kind, 'soft', false));
  });
});

describe('sonido', () => {
  const rate = 24000;
  it('todos los efectos suenan, sin saturar y acabando en silencio', () => {
    for (const id of SOUND_ORDER) {
      const { sound, hit } = sfx(id, rate);
      expect(hit).toBeLessThanOrEqual(sound[0].length / rate);
      for (const channel of sound) {
        const peak = channel.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
        expect(peak, id).toBeGreaterThan(0.2);
        expect(peak, id).toBeLessThanOrEqual(1);
        expect(Math.abs(channel[channel.length - 1]), id).toBeLessThan(0.02);
      }
    }
  });
  it('los ambientes se repiten sin chasquido', () => {
    for (const id of AMBIENCE_ORDER) {
      const [left] = ambience(id, rate);
      let step = 0;
      for (let i = 1; i < left.length; i++) step = Math.max(step, Math.abs(left[i] - left[i - 1]));
      expect(Math.abs(left[0] - left[left.length - 1]), id).toBeLessThanOrEqual(step + 1e-6);
      expect(left.every(Number.isFinite), id).toBe(true);
    }
  });
  it('acompaña a los cortes, y lo que decide el usuario manda', () => {
    const s = set({ transition: 'whip' });
    const clips = planMontage(varied(), s);
    const place = (list: Clip[]) => {
      const offsets = tl.clipOffsets(list);
      return { offsets, cues: placeSounds({ clips: list, offsets, edges: tl.clipEdges(list, transitionsOf(list, s), 'soft'), design: { ...NO_DESIGN, moves: true, hits: true, rise: true }, hasTitle: true }) };
    };
    const { offsets, cues } = place(clips);
    const peak = offsets[clips.findIndex((c) => c.note!.role === 'peak')];
    expect(cues.filter((c) => c.at === peak).map((c) => c.id).sort()).toEqual(['impact', 'riser']);
    expect(cues.some((c) => c.id === 'whoosh')).toBe(true);
    const quiet = place(clips.map((c) => ({ ...c, sound: 'none' as const })));
    expect(quiet.cues).toEqual([]);
  });
});

describe('canción propia', () => {
  it('coloca el momento fuerte donde toca sin salirse de la canción', () => {
    const song = { track: null, ref: 'x', name: 'x', duration: 200, bpm: 120, offset: 0.3, start: 0, volume: 1, drop: 60.3 };
    const placed = placeDrop(song, 30);
    expect(dropTime(placed, 30)! / 30).toBeCloseTo(0.42, 1);
    expect(placeDrop({ ...song, drop: 4.3 }, 60).start).toBe(0.3);
    expect(placeDrop({ ...song, drop: null }, 60).start).toBe(0);
  });
  it('las pistas incluidas rompen dentro del montaje', () => {
    for (const t of TRACKS) expect(dropTime(chooseTrack(t.id, 30), 30), t.id).not.toBeNull();
  });
});

describe('catálogo', () => {
  it('es para todo tipo de contenido', () => {
    const words = JSON.stringify([STYLES, STARTS.map((s) => [s.name, s.summary]), FEATURES]);
    expect(words).not.toMatch(/coche|automoción/i);
    expect(TEMPLATES.filter((t) => t.settings.subject === 'vehicle').length).toBeLessThanOrEqual(1);
    for (const c of CATEGORIES) expect(TEMPLATES.filter((t) => t.category === c.id).length, c.name).toBeGreaterThan(1);
  });
  it('usa toda la música y casi todas las letras', () => {
    expect(new Set(TEMPLATES.map((t) => t.settings.music?.track).filter(Boolean)).size).toBe(TRACKS.length);
    expect(new Set(TEMPLATES.map((t) => t.settings.title?.style).filter(Boolean)).size).toBeGreaterThanOrEqual(TITLE_ORDER.length - 2);
  });
  it('las formas de empezar traen ajustes completos', () => {
    for (const s of STARTS) expect(s.settings('9:16')).toMatchObject({ format: '9:16', overlays: [] });
    expect(STARTS.find((s) => s.id === 'manual')!.settings('9:16')).toMatchObject({ music: null, transitions: 'none' });
  });
});
