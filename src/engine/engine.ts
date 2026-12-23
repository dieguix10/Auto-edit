import { GRID, sampleTimes } from '@/core/analysis';

import AutocutEngine from '../../modules/autocut-engine';
import { EngineError, throwIfCancelled, type TaskOptions, type VideoEngine } from './types';

/**
 * Motor de iOS. El módulo nativo solo existe en una compilación propia (EAS Build o Xcode);
 * dentro de Expo Go es null y la app lo dice en lugar de fingir que exporta.
 */
const LIMITATION =
  'Expo Go no incluye el motor de vídeo de AutoCut. Puedes montar y previsualizar; para analizar y exportar hace falta la compilación de desarrollo.';

let nextTask = 0;

async function runTask<T>(options: TaskOptions, start: (taskId: string) => Promise<T>): Promise<T> {
  if (!AutocutEngine) throw new EngineError('unavailable', LIMITATION);
  const native = AutocutEngine;
  throwIfCancelled(options.signal);
  const taskId = `task-${++nextTask}`;
  const progress = native.addListener('onProgress', (event) => {
    if (event.taskId === taskId) options.onProgress?.(event.progress);
  });
  const cancel = () => native.cancel(taskId);
  options.signal?.addEventListener('abort', cancel);
  try {
    return await start(taskId);
  } catch (error) {
    throwIfCancelled(options.signal);
    throw new EngineError('failed', (error as Error)?.message ?? 'El motor de vídeo ha fallado.');
  } finally {
    progress.remove();
    options.signal?.removeEventListener('abort', cancel);
  }
}

export const engine: VideoEngine = {
  id: AutocutEngine ? 'avfoundation' : 'unavailable',
  label: AutocutEngine ? 'AVFoundation, en este iPhone' : 'No incluido en Expo Go',
  limitation: AutocutEngine ? null : LIMITATION,
  canAnalyze: AutocutEngine != null,
  canExport: AutocutEngine != null,
  canCompose: false,
  canColor: false,

  async probe(uri) {
    if (!AutocutEngine) throw new EngineError('unavailable', LIMITATION);
    try {
      return await AutocutEngine.probe(uri);
    } catch {
      throw new EngineError('unreadable', 'No se ha podido leer el archivo. Puede estar dañado.');
    }
  },
  async analyze(uri, media, options) {
    if (media.kind === 'photo') return { samples: [], sound: null, sightings: null };
    const samples = await runTask(options, (taskId) =>
      AutocutEngine!.analyze(uri, sampleTimes(media.duration), GRID.width, GRID.height, taskId),
    );
    return { samples, sound: null, sightings: null };
  },
  async readMusic() {
    throw new EngineError('unavailable', 'El motor del iPhone todavía no mezcla música.');
  },
  render(job, options) {
    return runTask(options, async (taskId) => {
      const segments = job.montage.shots.map((s) => ({
        kind: s.kind,
        uri: s.uri,
        start: s.start,
        duration: s.duration,
        fadeIn: s.in,
        fadeOut: s.out,
      }));
      const result = await AutocutEngine!.render(
        { width: job.width, height: job.height, fps: job.fps, segments },
        taskId,
      );
      return { ...result, mimeType: 'video/mp4' };
    });
  },
};
