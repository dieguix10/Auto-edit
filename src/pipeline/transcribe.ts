import { pendingSpeech } from '@/core/captions';
import type { MediaItem, SpeechLang } from '@/core/types';
import { EngineError, throwIfCancelled, type SpeechEngine } from '@/engine/types';

interface Input {
  media: MediaItem[];
  /** Vuelve a escuchar también lo que ya se había escrito. */
  again?: boolean;
  lang?: SpeechLang;
  speech: SpeechEngine;
  resolveUri: (ref: string) => Promise<string | null>;
  signal?: AbortSignal;
  /** `download` mientras se trae el modelo; `listen` mientras escucha. */
  onProgress?: (step: 'download' | 'listen', fraction: number) => void;
  /** Con cada archivo terminado, para no perder lo hecho si después falla otro. */
  onDone: (id: string, result: Pick<MediaItem, 'speech'>) => void;
}

/** Escribe lo que se dice en cada toma. Devuelve en cuántas se ha oído hablar. */
export async function transcribeMedia({ media, again, lang, speech, resolveUri, signal, onProgress, onDone }: Input): Promise<number> {
  const todo = again ? media.filter((m) => m.kind === 'video' && m.use !== 'skip' && m.hasAudio !== false) : pendingSpeech(media);
  const seconds = todo.reduce((sum, m) => sum + m.duration, 0) || 1;
  let done = 0;
  let voices = 0;
  let failure: unknown = null;
  for (const item of todo) {
    throwIfCancelled(signal);
    const uri = await resolveUri(item.ref);
    if (uri) {
      try {
        const result = await speech.transcribe(uri, item.duration, {
          lang,
          signal,
          onDownload: (f) => onProgress?.('download', f),
          onProgress: (f) => onProgress?.('listen', (done + f * item.duration) / seconds),
        });
        if (result) voices++;
        onDone(item.id, { speech: result });
      } catch (error) {
        // Sin modelo no hay nada que hacer; un archivo suelto que falla no estropea los demás.
        if (error instanceof EngineError && (error.code === 'cancelled' || error.code === 'unavailable')) throw error;
        failure = error;
      }
    }
    done += item.duration;
    onProgress?.('listen', done / seconds);
  }
  if (voices === 0 && failure) throw failure;
  return voices;
}
