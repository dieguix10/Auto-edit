import { createId } from '@/core/id';
import { logName, logRef } from '@/core/log';
import { outputSize, videoBitrate } from '@/core/output';
import type { ExportRecord, FrameRate, Project, Quality, Resolution } from '@/core/types';
import { EngineError, type TaskOptions, type VideoEngine } from '@/engine/types';

import { composeMontage, type Sources } from './compose';

interface Store extends Sources {
  importFile: (source: { uri: string; name: string }) => Promise<{ ref: string; size: number }>;
  discardTemporary: (uri: string) => void;
}

/** Genera el archivo final a partir del proyecto y lo guarda en el almacén de la app. */
export async function exportMontage(
  project: Project,
  options: { resolution: Resolution; fps: FrameRate; quality: Quality },
  engine: Pick<VideoEngine, 'render'>,
  store: Store,
  task: TaskOptions,
): Promise<{ record: ExportRecord; warnings: string[] }> {
  const timeline = project.timeline ?? [];
  if (timeline.length === 0) throw new EngineError('failed', 'El montaje no tiene ningún clip.');

  const { width, height } = outputSize(project.settings.format, options.resolution);
  const montage = await composeMontage(timeline, project.media, project.settings, store);
  const missing = montage.shots.findIndex((s) => !s.uri);
  if (missing >= 0) {
    throw new EngineError('unreadable', `Falta el archivo original del clip ${missing + 1}. Elimínalo del montaje para poder exportar.`);
  }
  // La vista previa se apaña con «Natural», pero un vídeo terminado no puede salir con otro color sin decirlo.
  const { log } = project.settings.color;
  const lut = montage.log ? logRef(log) : null;
  if (log && lut && !(await store.loadLut(lut).catch(() => null))) {
    const fix = log.id === 'own' ? 'Impórtala otra vez o elige otra.' : 'Comprueba la conexión o elige otra.';
    throw new EngineError('failed', `No se ha podido abrir la LUT «${logName(log)}». ${fix}`);
  }
  const { fps, quality } = options;
  const output = await engine.render({ width, height, fps, bitrate: videoBitrate(width, height, fps, quality), montage }, task);
  const { ref, size } = await store.importFile({ uri: output.uri, name: 'montaje.mp4' });
  store.discardTemporary(output.uri);
  return {
    record: {
      id: createId('x'),
      ref,
      size,
      width,
      height,
      createdAt: Date.now(),
      duration: output.duration,
      mimeType: output.mimeType,
    },
    warnings: output.warnings,
  };
}
