import { speedOf } from './timeline';
import type { Clip, FrameRate, MediaItem } from './types';

/** Por debajo de esto el ojo empieza a ver imágenes sueltas en vez de movimiento. */
export const SMOOTH = 24;
/** Lo habitual en un móvil; se supone cuando el archivo no lo dice. */
const USUAL = 30;

export const fpsOf = (item: Pick<MediaItem, 'fps'> | undefined): number => item?.fps ?? USUAL;

/** Separación con la que se guarda una conversión: nunca menos de 30 imágenes por segundo si el original las tiene. */
const EVERY = 1 / 30;
/** Un fotograma de 24 por segundo dura 42 ms: un hueco así no es una pérdida. */
const HOLE = 0.0425;
/** El reproductor y el archivo pueden no contar desde el mismo punto exacto. */
const SLACK = 0.008;

/**
 * Qué fotogramas se ha saltado el reproductor entre dos imágenes seguidas. `times` son los instantes reales del
 * archivo, en orden; sin ellos se cuenta como perdido todo hueco mayor de lo normal.
 */
export function lostFrames(times: number[] | null, last: number | null, now: number): number[] {
  const from = last ?? (times?.[0] ?? 0) - EVERY;
  if (now - from <= (times ? HOLE : HOLE + SLACK)) return [];
  const lost: number[] = [];
  let kept = from;
  const keep = (t: number) => {
    if (t - kept < EVERY - SLACK / 2 || t >= now - SLACK) return;
    lost.push(t);
    kept = t;
  };
  if (times) {
    for (let i = after(times, from + SLACK); i < times.length && times[i] < now; i++) keep(times[i]);
    // Vacía si el original también tiene ese hueco: entonces no se ha perdido nada.
    return lost;
  }
  for (let t = from + EVERY; t < now; t += EVERY) keep(t);
  return lost;
}

/** Primera posición de una lista ordenada con un valor mayor. */
function after(sorted: number[], value: number): number {
  let [low, high] = [0, sorted.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle] <= value) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Imágenes distintas por segundo que quedan al reproducir a esta velocidad. */
export const visibleFps = (item: Pick<MediaItem, 'fps'> | undefined, speed: number): number => fpsOf(item) * speed;

/**
 * Fluidez a la que conviene exportar. Un vídeo de 24 o 25 imágenes guardado a 30 repite una de cada cuatro o cinco
 * y se ve a tirones, así que si casi todo el montaje es así se respeta. Lo que haya elegido el usuario manda.
 */
export function suggestedFps(clips: Clip[], media: MediaItem[], preferred: FrameRate): FrameRate {
  if (preferred !== USUAL) return preferred;
  const byId = new Map(media.map((m) => [m.id, m]));
  const seconds = new Map<FrameRate, number>();
  let total = 0;
  for (const clip of clips) {
    const item = byId.get(clip.mediaId);
    if (item?.kind !== 'video') continue;
    total += clip.duration;
    const own = visibleFps(item, speedOf(clip));
    const match = Math.abs(own - 24) < 0.3 ? 24 : Math.abs(own - 25) < 0.3 ? 25 : null;
    if (match) seconds.set(match, (seconds.get(match) ?? 0) + clip.duration);
  }
  for (const [fps, time] of seconds) if (time > total * 0.6) return fps;
  return preferred;
}
