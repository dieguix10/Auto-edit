import { createId } from './id';
import { MIN_CLIP } from './planner';
import { FADE_SECONDS, TRANSITIONS } from './styles';
import type { Clip, MediaItem, TransitionKind, TransitionLevel } from './types';

/** Operaciones puras: reciben una línea de tiempo y devuelven otra. */

export const MAX_PHOTO = 10;

export const SPEEDS = { min: 0.25, max: 4 } as const;

export const speedOf = (clip: Clip) => clip.speed ?? 1;

/** Segundos del original que usa un clip. */
export const sourceSpan = (clip: Clip) => clip.duration * speedOf(clip);

export function totalDuration(clips: Clip[]): number {
  return clips.reduce((sum, c) => sum + c.duration, 0);
}

export function clipOffsets(clips: Pick<Clip, 'duration'>[]): number[] {
  let at = 0;
  return clips.map((c) => {
    const start = at;
    at += c.duration;
    return start;
  });
}

/** Qué clip suena en el segundo `time` y en qué punto va. */
export function locate(clips: Clip[], time: number): { index: number; local: number } | null {
  if (clips.length === 0) return null;
  let at = 0;
  for (let i = 0; i < clips.length; i++) {
    if (time < at + clips[i].duration) return { index: i, local: Math.max(0, time - at) };
    at += clips[i].duration;
  }
  const last = clips.length - 1;
  return { index: last, local: clips[last].duration };
}

export function trimClip(clips: Clip[], id: string, media: MediaItem, start: number, duration: number): Clip[] {
  return clips.map((c) => {
    if (c.id !== id) return c;
    const speed = media.kind === 'photo' ? 1 : speedOf(c);
    const limit = (media.kind === 'photo' ? MAX_PHOTO : media.duration) / speed;
    const min = Math.min(MIN_CLIP, limit);
    const s = media.kind === 'photo' ? 0 : clamp(start, 0, (limit - min) * speed);
    return { ...c, start: s, duration: clamp(duration, min, limit - s / speed) };
  });
}

/** Cambia la velocidad conservando el trozo de original: a la mitad, el clip dura el doble. */
export function setSpeed(clips: Clip[], id: string, speed: number): Clip[] {
  const next = clamp(speed, SPEEDS.min, SPEEDS.max);
  return clips.map((c) => (c.id === id ? { ...c, speed: next, duration: Math.max(MIN_CLIP / 2, sourceSpan(c) / next) } : c));
}

export function patchClip(clips: Clip[], id: string, patch: Partial<Omit<Clip, 'id' | 'mediaId'>>): Clip[] {
  return clips.map((c) => (c.id === id ? { ...c, ...patch } : c));
}

export function moveClip(clips: Clip[], id: string, by: number): Clip[] {
  const from = clips.findIndex((c) => c.id === id);
  if (from < 0) return clips;
  const to = clamp(from + by, 0, clips.length - 1);
  if (to === from) return clips;
  const next = [...clips];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export function removeClip(clips: Clip[], id: string): Clip[] {
  return clips.filter((c) => c.id !== id);
}

export function canSplit(clips: Clip[], time: number): boolean {
  const at = locate(clips, time);
  if (!at) return false;
  return at.local >= MIN_CLIP && clips[at.index].duration - at.local >= MIN_CLIP;
}

export function splitAt(clips: Clip[], time: number, media: MediaItem[]): Clip[] {
  if (!canSplit(clips, time)) return clips;
  const { index, local } = locate(clips, time)!;
  const clip = clips[index];
  const isPhoto = media.find((m) => m.id === clip.mediaId)?.kind === 'photo';
  const first = { ...clip, duration: local };
  const second = {
    ...clip,
    id: createId('clip'),
    start: isPhoto ? 0 : clip.start + local * speedOf(clip),
    duration: clip.duration - local,
  };
  return [...clips.slice(0, index), first, second, ...clips.slice(index + 1)];
}

/** Dos tramos consecutivos del mismo archivo sin salto entre ellos: ahí no hay corte que fundir. */
export function isContinuous(a: Clip | undefined, b: Clip | undefined): boolean {
  return !!a && !!b && a.mediaId === b.mediaId && speedOf(a) === speedOf(b) && Math.abs(a.start + sourceSpan(a) - b.start) < 0.02;
}

/**
 * Fundidos de cada clip. Nunca ocupan más de un tercio del clip a cada lado.
 * El montaje solo abre desde negro en la intensidad máxima: el primer fotograma suele ser la portada en redes.
 */
export function clipFades(clips: Clip[], level: TransitionLevel): { fadeIn: number; fadeOut: number }[] {
  const base = FADE_SECONDS[level];
  return clips.map((c, i) => {
    const size = Math.min(base, c.duration / 3);
    return {
      fadeIn: isContinuous(clips[i - 1], c) || (i === 0 && level !== 'strong') ? 0 : size,
      fadeOut: isContinuous(c, clips[i + 1]) ? 0 : size,
    };
  });
}

/** Segundos de transición a la entrada y a la salida de cada clip, según el tipo. */
export function clipEdges(clips: Clip[], kind: TransitionKind, level: TransitionLevel): { in: number; out: number }[] {
  if (kind === 'black') return clipFades(clips, level).map((f) => ({ in: f.fadeIn, out: f.fadeOut }));
  const base = TRANSITIONS[kind].seconds[level];
  return clips.map((c, i) => {
    const size = Math.min(base, c.duration * 0.45);
    const enters = i > 0 && !isContinuous(clips[i - 1], c);
    const leaves = kind === 'zoom' && i < clips.length - 1 && !isContinuous(c, clips[i + 1]);
    return { in: enters ? size : 0, out: leaves ? size : 0 };
  });
}

/** Opacidad de la imagen (1 = plena) en un punto del clip. */
export function fadeOpacity(local: number, duration: number, fade: { fadeIn: number; fadeOut: number }): number {
  const inn = fade.fadeIn > 0 ? local / fade.fadeIn : 1;
  const out = fade.fadeOut > 0 ? (duration - local) / fade.fadeOut : 1;
  return clamp(Math.min(inn, out), 0, 1);
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}
