import { note, noteError } from '@/core/diary';

import { EngineError, throwIfCancelled, type TaskOptions } from '../types';
import { transcodeHevc } from './hevc';
import { replay } from './replay';
import { open } from './source';

/**
 * Convierte en este mismo dispositivo un vídeo que no se puede leer fotograma a fotograma.
 * Primero reproduciéndolo, que aprovecha el chip del móvil; si ni siquiera se reproduce, por programa.
 */
export async function adapt(uri: string, options: TaskOptions): Promise<string> {
  let reason: unknown;
  try {
    return await replay(uri, options);
  } catch (error) {
    throwIfCancelled(options.signal);
    noteError('Convertir reproduciendo', error);
    reason = error;
  }
  if (!(await isHevc(uri))) throw reason;
  options.onProgress?.(0);
  note('Convertir por programa');
  try {
    return await transcodeHevc(uri, options);
  } catch (error) {
    if (!(error instanceof EngineError && error.code === 'cancelled')) noteError('Convertir por programa', error);
    throw error;
  }
}

async function isHevc(uri: string): Promise<boolean> {
  const input = open(uri);
  try {
    return (await (await input.getPrimaryVideoTrack())?.getCodec()) === 'hevc';
  } catch {
    return false;
  } finally {
    input.dispose();
  }
}
