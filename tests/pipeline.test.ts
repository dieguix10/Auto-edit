import { describe, expect, it, vi } from 'vitest';

import { sampleTimes } from '../src/core/analysis';
import { makeSettings } from '../src/core/styles';
import type { ColorSettings, MediaItem, Project } from '../src/core/types';
import { EngineError, type Analysis, type RenderJob, type VideoEngine } from '../src/engine/types';
import { runAutoEdit, type Stage } from '../src/pipeline/autoEdit';
import { exportMontage } from '../src/pipeline/exportMontage';

const video = (id: string, duration = 20): MediaItem => ({
  id, kind: 'video', ref: `ref-${id}`, name: `${id}.mov`, width: 1920, height: 1080, duration, size: 10,
  hasAudio: true, capturedAt: null, samples: null,
});
const settings = makeSettings({ style: 'cinematic', format: '9:16', targetDuration: 15, music: null });
const measure = ({ duration }: { duration: number }): Analysis => ({
  samples: sampleTimes(duration).map((t) => ({ t, luma: 0.5, motion: 0.02, sharpness: 0.1 })),
  sound: null,
  sightings: [{ t: 1, kind: 'vehicle', score: 0.9, box: [0.6, 0.3, 0.3, 0.4] }],
});
const engine = (analyze: VideoEngine['analyze'] = async (_, d) => measure(d)) => ({ analyze, canAnalyze: true });
const resolveUri = async (ref: string) => `file:///${ref}`;

describe('edición automática', () => {
  it('recorre las etapas y no vuelve a medir lo ya medido', async () => {
    const analyze = vi.fn(engine().analyze);
    let stages: Stage[] = [];
    const base = { settings, engine: engine(analyze), resolveUri, onStages: (s: Stage[]) => (stages = s) };
    const first = await runAutoEdit({ ...base, media: [video('a'), video('b')] });
    expect(stages.map((s) => s.status)).toEqual(['done', 'done', 'done', 'done']);
    expect(first.timeline.length).toBeGreaterThan(1);
    expect(analyze).toHaveBeenCalledTimes(2);
    await runAutoEdit({ ...base, media: first.media });
    expect(analyze).toHaveBeenCalledTimes(2);
  });

  it('sin motor de análisis lo dice y monta igualmente', async () => {
    let stages: Stage[] = [];
    const result = await runAutoEdit({
      media: [video('a')], settings, resolveUri, onStages: (s) => (stages = s),
      engine: { canAnalyze: false, analyze: () => Promise.reject(new Error('no debe llamarse')) },
    });
    expect(stages[1].status).toBe('skipped');
    expect(result.timeline.length).toBeGreaterThan(0);
  });

  it('un archivo que falla no detiene el resto, y queda contado', async () => {
    let stages: Stage[] = [];
    const result = await runAutoEdit({
      media: [video('bad'), video('ok')], settings, resolveUri, onStages: (s) => (stages = s),
      engine: engine(async (uri, d) => {
        if (uri.includes('bad')) throw new Error('ilegible');
        return measure(d);
      }),
    });
    expect(stages[1]).toMatchObject({ status: 'done', detail: '1 archivo medido · 1 sin medir · vehículos en 1' });
    expect(result.media.find((m) => m.id === 'bad')?.samples).toBeNull();
  });

  it('deja fuera los archivos que faltan y falla si no queda ninguno', async () => {
    const only = async (ref: string) => (ref === 'ref-b' ? 'file:///b' : null);
    const result = await runAutoEdit({ media: [video('a'), video('b')], settings, engine: engine(), resolveUri: only, onStages: () => {} });
    expect(new Set(result.timeline.map((c) => c.mediaId))).toEqual(new Set(['b']));
    await expect(
      runAutoEdit({ media: [video('a')], settings, engine: engine(), resolveUri: async () => null, onStages: () => {} }),
    ).rejects.toMatchObject({ code: 'unreadable' });
  });

  it('se puede cancelar a mitad del análisis', async () => {
    const controller = new AbortController();
    const run = runAutoEdit({
      media: [video('a'), video('b')], settings, resolveUri, onStages: () => {}, signal: controller.signal,
      engine: engine(async (_, d) => {
        controller.abort();
        return measure(d);
      }),
    });
    await expect(run).rejects.toMatchObject({ code: 'cancelled' });
  });
});

describe('exportación', () => {
  const project: Project = {
    id: 'p', name: 'P', createdAt: 0, updatedAt: 0, settings, media: [video('a'), video('b')], exports: [],
    timeline: [
      { id: '1', mediaId: 'a', start: 2, duration: 3 },
      { id: '2', mediaId: 'b', start: 0, duration: 4 },
    ],
  };
  const store = {
    resolveUri,
    trackUri: (id: string) => `/${id}.mp3`,
    loadLut: async () => null,
    importFile: vi.fn(async () => ({ ref: 'out', size: 123 })),
    discardTemporary: vi.fn(),
  };

  it('describe el trabajo en vertical, guarda el resultado y borra el temporal', async () => {
    let job: RenderJob | null = null;
    const render = async (j: RenderJob) => {
      job = j;
      return { uri: 'file:///tmp/x.mp4', mimeType: 'video/mp4', duration: 7, warnings: [] };
    };
    const { record } = await exportMontage(project, { resolution: '1080p', fps: 30, quality: 'normal' }, { render }, store, {});
    expect(job).toMatchObject({ width: 1080, height: 1920, fps: 30 });
    expect(job!.montage.shots.map((s) => [s.uri, s.start, s.duration])).toEqual([['file:///ref-a', 2, 3], ['file:///ref-b', 0, 4]]);
    expect(job!.montage.shots[1]).toMatchObject({ enter: 'dissolve' });
    expect(job!.montage.shots[1].in).toBeGreaterThan(0);
    expect(record).toMatchObject({ ref: 'out', size: 123, duration: 7 });
    expect(store.discardTemporary).toHaveBeenCalledWith('file:///tmp/x.mp4');
  });

  it('avisa de qué clip ha perdido su original', async () => {
    const render = vi.fn();
    const missing = { ...store, resolveUri: async (ref: string) => (ref === 'ref-b' ? null : 'x') };
    await expect(exportMontage(project, { resolution: '720p', fps: 24, quality: 'normal' }, { render }, missing, {})).rejects.toThrow(/clip 2/);
    expect(render).not.toHaveBeenCalled();
    expect(new EngineError('failed', 'x')).toBeInstanceOf(Error);
  });

  it('no exporta con otro color si la LUT de Log no se puede abrir', async () => {
    const render = vi.fn();
    const quality = { resolution: '720p', fps: 24, quality: 'normal' } as const;
    const withLog = (log: ColorSettings['log']): Project => ({ ...project, settings: { ...settings, color: { ...settings.color, log } } });
    await expect(exportMontage(withLog({ id: 'velvia', amount: 1 }), quality, { render }, store, {})).rejects.toThrow(/Velvia 100.*conexión/);
    await expect(exportMontage(withLog({ id: 'own', amount: 1, own: { ref: 'l', name: 'Mía' } }), quality, { render }, store, {})).rejects.toThrow(/Mía.*Impórtala/);
    expect(render).not.toHaveBeenCalled();
  });
});
