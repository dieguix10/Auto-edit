import { describe, expect, it } from 'vitest';

import { breakLines, captionAt, captionLines, cutWords, DEFAULT_CAPTIONS, lineLetters, pendingSpeech, rewrite, toSrt } from '../src/core/captions';
import { sceneAt, type Stage } from '../src/core/scene';
import { guessLang, readWords, speechPieces, SPEECH_LANGS, SPEECH_RATE, tidy, type Reading } from '../src/core/speech';
import { makeSettings, upgradeSettings } from '../src/core/styles';
import { NO_EFFECTS } from '../src/core/effects';
import { totalDuration } from '../src/core/timeline';
import type { Clip, MediaItem, Speech, SpokenWord } from '../src/core/types';
import { EngineError } from '../src/engine/types';
import { transcribeMedia } from '../src/pipeline/transcribe';

const words: SpokenWord[] = [['Hola', 1, 1.4], ['a', 1.45, 1.5], ['todos.', 1.55, 2], ['Hoy', 3, 3.3], ['salimos', 3.35, 3.9], ['de', 3.95, 4], ['viaje', 4.05, 4.6]];
const speech: Speech = { lang: 'es', words };
const media = (over: Partial<MediaItem> = {}): MediaItem => ({ id: 'a', ref: 'a.mp4', name: 'a.mp4', kind: 'video', duration: 10, width: 1920, height: 1080, size: 1, capturedAt: null, hasAudio: true, samples: null, speech, ...over }) as MediaItem;
const clip = (over: Partial<Clip> = {}): Clip => ({ id: 'c1', mediaId: 'a', start: 0, duration: 6, ...over });
const text = (l: { words: { text: string }[] }) => l.words.map((w) => w.text).join(' ');

describe('líneas de subtítulos', () => {
  it('corta en los puntos y en las pausas', () => {
    expect(breakLines(words, 40).map(({ first, last }) => words.slice(first, last + 1).map((w) => w[0]).join(' '))).toEqual(['Hola a todos.', 'Hoy salimos de viaje']);
  });
  it('no pasa del ancho salvo que una sola palabra ya sea más larga', () => {
    const long: SpokenWord[] = 'uno dos tres cuatro cinco seis siete ocho'.split(' ').map((w, i) => [w, i * 0.3, i * 0.3 + 0.25]);
    for (const { first, last } of breakLines(long, 12)) expect(long.slice(first, last + 1).map((w) => w[0]).join(' ').length).toBeLessThanOrEqual(12);
  });
  it('sigue al recorte y a la posición del clip', () => {
    const lines = captionLines([clip({ id: 'x', mediaId: 'b', duration: 2 }), clip({ start: 2.5, duration: 3 })], [media(), media({ id: 'b', speech: null })], 40);
    expect(lines.map(text)).toEqual(['Hoy salimos de viaje']);
    expect(lines[0].from).toBeCloseTo(2.5);
  });
  it('sigue a la velocidad', () => {
    const [first] = captionLines([clip({ duration: 3, speed: 2 })], [media()], 40);
    expect(first.from).toBeCloseTo(0.5);
    expect(first.words[2].from).toBeCloseTo(0.775);
  });
  it('sigue a la cámara lenta progresiva sin salirse del clip', () => {
    const lines = captionLines([clip({ duration: 6, ramp: 'hit' })], [media()], 40);
    const at = lines.flatMap((l) => l.words.map((w) => w.from));
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(at[at.length - 1]).toBeLessThan(6);
  });
  it('no parte la frase cuando el corte no quita nada', () => {
    const lines = captionLines([clip({ duration: 3.32 }), clip({ id: 'c2', start: 3.32, duration: 3 })], [media()], 40);
    expect(lines.map(text)).toEqual(['Hola a todos.', 'Hoy salimos de viaje']);
  });
  it('calla los clips sin sonido y los archivos que no se usan', () => {
    expect(captionLines([clip({ volume: 0 })], [media()], 40)).toEqual([]);
    expect(captionLines([clip()], [media({ use: 'skip' })], 40)).toEqual([]);
  });
  it('encuentra la palabra que suena', () => {
    const lines = captionLines([clip()], [media()], 40);
    expect(captionAt(lines, 0.5)).toBeNull();
    expect(captionAt(lines, 1.6)).toEqual({ line: 0, word: 2 });
    expect(captionAt(lines, 2.8)).toBeNull();
    expect(captionAt(lines, 4.1)).toEqual({ line: 1, word: 3 });
    expect(captionAt([], 1)).toBeNull();
  });
  it('de una en una, cada línea es una palabra y no se pisan', () => {
    const lines = captionLines([clip()], [media()], lineLetters(9 / 16, 1, 'word'));
    expect(lines).toHaveLength(words.length);
    lines.slice(1).forEach((l, i) => expect(lines[i].to).toBeLessThanOrEqual(l.from + 1e-9));
  });
});

describe('corregir y cortar por el texto', () => {
  it('al corregir letras conserva los tiempos', () => {
    expect(rewrite(speech, 0, 2, 'Hola a todas.').words.slice(0, 3)).toEqual([['Hola', 1, 1.4], ['a', 1.45, 1.5], ['todas.', 1.55, 2]]);
  });
  it('al cambiar el número de palabras reparte el tiempo que había', () => {
    const next = rewrite(speech, 3, 6, 'Hoy nos vamos todos de viaje').words;
    expect(next).toHaveLength(9);
    expect(next[3][1]).toBe(3);
    expect(next[8][2]).toBeCloseTo(4.6);
  });
  it('sin texto, quita la frase de los subtítulos', () => {
    expect(rewrite(speech, 0, 2, '').words).toEqual(words.slice(3));
  });
  it('quita la frase del vídeo y deja lo de los lados', () => {
    const next = cutWords([clip()], 'a', speech, 0, 2);
    expect(next).toHaveLength(2);
    expect(totalDuration(next)).toBeCloseTo(6 - (2.12 - 0.88));
    expect(captionLines(next, [media()], 40).map(text)).toEqual(['Hoy salimos de viaje']);
    expect(new Set(next.map((c) => c.id)).size).toBe(2);
  });
  it('no toca los clips de otro archivo', () => {
    const clips = [clip({ mediaId: 'b' })];
    expect(cutWords(clips, 'a', speech, 0, 2)).toBe(clips);
  });
  it('escribe un .srt correcto', () => {
    expect(toSrt(captionLines([clip()], [media()], 40)).split('\n').slice(0, 3)).toEqual(['1', '00:00:01,000 --> 00:00:02,350', 'Hola a todos.']);
  });
});

describe('escuchar', () => {
  it('parte lo largo por las pausas y no pasa de lo que admite el modelo', () => {
    const pcm = new Float32Array(60 * SPEECH_RATE).map((_, i) => (Math.floor(i / SPEECH_RATE) % 9 === 8 ? 0 : Math.sin(i / 7) * 0.3));
    const pieces = speechPieces(pcm);
    expect(pieces.length).toBeGreaterThan(2);
    for (const p of pieces) expect(p.pcm.length / SPEECH_RATE).toBeLessThanOrEqual(23.5);
  });
  it('sin nada que decir, no escribe nada', () => {
    const blank: Reading = { frames: 10, best: new Int32Array(10).fill(2560), score: new Float32Array(10), blank: new Float32Array(10).fill(1) } as unknown as Reading;
    const lang = guessLang([blank]);
    expect(readWords(blank, 0, lang, [])).toEqual([]);
  });

  const engine = (transcribe: (uri: string) => Promise<Speech | null>) => ({ bytes: 1, ready: async () => true, forget: async () => {}, transcribe });
  const fresh = (id: string) => media({ id, ref: id, speech: undefined });
  it('solo escucha lo que falta y guarda cada resultado', async () => {
    const heard: string[] = [];
    const saved: string[] = [];
    const voices = await transcribeMedia({
      media: [fresh('a'), media({ id: 'b' }), media({ id: 'f', kind: 'photo', speech: undefined }), fresh('c')],
      speech: engine(async (uri) => (heard.push(uri), uri === 'a' ? speech : null)),
      resolveUri: async (ref) => ref,
      onDone: (id) => saved.push(id),
    });
    expect(heard).toEqual(['a', 'c']);
    expect(saved).toEqual(['a', 'c']);
    expect(voices).toBe(1);
  });
  it('un archivo que falla no tira los demás, pero si fallan todos se dice', async () => {
    const boom = async (uri: string) => {
      if (uri === 'a') throw new EngineError('failed', 'roto');
      return speech;
    };
    const run = (list: MediaItem[]) => transcribeMedia({ media: list, speech: engine(boom), resolveUri: async (r) => r, onDone: () => {} });
    await expect(run([fresh('a'), fresh('c')])).resolves.toBe(1);
    await expect(run([fresh('a')])).rejects.toThrow('roto');
  });
  it('sabe qué queda por escuchar', () => {
    expect(pendingSpeech([fresh('a'), media({ id: 'b', speech: null }), media({ id: 'c', speech: undefined, hasAudio: false })]).map((m) => m.id)).toEqual(['a']);
  });
});

describe('subtítulos y voz en los ajustes', () => {
  it('no vienen encendidos y los proyectos antiguos siguen valiendo', () => {
    const { captions, voice, ...old } = makeSettings({ style: 'vlog' });
    expect(captions).toBeNull();
    expect(voice).toEqual([]);
    expect(upgradeSettings(old as never)).toMatchObject({ captions: null, voice: [] });
  });
  it('la escena dice qué palabra resaltar', () => {
    const lines = captionLines([clip()], [media()], 40);
    const stage: Stage = {
      aspect: 9 / 16, fit: 'fill', effects: NO_EFFECTS, beat: null, title: null, overlays: [], captions: { style: DEFAULT_CAPTIONS, lines },
      shots: [{ kind: 'video', uri: 'a', start: 0, duration: 6, speed: 1, ramp: null, volume: 1, aspect: 16 / 9, framing: null, text: null, effect: null, gain: null, enter: 'black', in: 0, leave: 'black', out: 0, date: null }],
    };
    expect(sceneAt(stage, [0], 1.6)!.caption).toMatchObject({ line: 0, word: 2 });
    expect(sceneAt(stage, [0], 0.2)!.caption).toBeNull();
    expect(sceneAt({ ...stage, captions: null }, [0], 1.6)!.caption).toBeNull();
  });
});

it('los idiomas van en el orden de los bloques del modelo', () => {
  // Inglés en 0, alemán en 256, español en 512 y francés en 768: cambiarlo escribiría en otro idioma.
  expect(SPEECH_LANGS).toEqual(['en', 'de', 'es', 'fr']);
});

it('arregla las formas a medias de «vídeo» sin tocar otras palabras', () => {
  const fix = (w: string) => tidy([[w, 0, 0.3]], 'es')[0]?.[0];
  for (const bad of ['vivdeo', 'vivídeo', 'viídeo', 'vdeo', 'vido', 'viío', 'video']) expect(fix(bad)).toBe('vídeo');
  expect(fix('Vivdeos,')).toBe('Vídeos,');
  expect(fix('vivdeoos')).toBe('vídeo os');
  for (const good of ['veo', 'vio', 'vivo', 'vidrio', 'vida', 'viejo', 'vos', 'videojuego', 'vacío', 'ido', 'vivido']) expect(fix(good)).toBe(good);
  expect(tidy([['vivdeo', 0, 0.3]], 'en')[0][0]).toBe('vivdeo');
});
