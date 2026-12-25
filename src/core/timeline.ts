import { createId } from './id';
import { MIN_CLIP } from './planner';
import { warp } from './ramp';
import { FADE_SECONDS, TRANSITIONS } from './styles';
import { secondsOf } from './transitions';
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

export type Edge = 'start' | 'end';

/** Cuánto se puede mover un borde del clip, en segundos del montaje. Hacia la izquierda es negativo. */
export function trimRoom(clip: Clip, media: MediaItem, edge: Edge): { least: number; most: number } {
  const photo = media.kind === 'photo';
  const speed = photo ? 1 : speedOf(clip);
  const longest = photo ? MAX_PHOTO : media.duration / speed;
  const shortest = Math.min(MIN_CLIP, longest, clip.duration);
  const spare = Math.max(0, longest - clip.duration);
  // Una foto no tiene antes ni después: crece igual por los dos lados.
  const before = photo ? spare : Math.min(spare, clip.start / speed);
  const after = photo ? spare : spare - before;
  return edge === 'start' ? { least: -before, most: clip.duration - shortest } : { least: shortest - clip.duration, most: after };
}

/** Mueve un borde del clip. El otro no cambia de fotograma. */
export function trimEdge(clip: Clip, media: MediaItem, edge: Edge, by: number): Clip {
  const { least, most } = trimRoom(clip, media, edge);
  const d = clamp(by, least, most);
  if (edge === 'end') return { ...clip, duration: clip.duration + d };
  return { ...clip, start: media.kind === 'photo' ? 0 : Math.max(0, clip.start + d * speedOf(clip)), duration: clip.duration - d };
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
  // Una rampa partida no se puede continuar: cada mitad queda con la velocidad media que llevaba.
  const { ramp, ...plain } = clip;
  const used = sourceSpan(clip) * warp(ramp, local / clip.duration);
  const left = clip.duration - local;
  const paced = (span: number, seconds: number) => (ramp ? { speed: clamp(span / seconds, SPEEDS.min, SPEEDS.max) } : null);
  const first = { ...plain, duration: local, ...paced(used, local) };
  const second = {
    ...plain,
    id: createId('clip'),
    start: isPhoto ? 0 : clip.start + used,
    duration: left,
    // El corte lo pone quien edita: sin transición ni sonido heredados del clip original.
    transition: undefined,
    sound: undefined,
    ...paced(sourceSpan(clip) - used, left),
  };
  return [...clips.slice(0, index), first, second, ...clips.slice(index + 1)];
}

/** Dos tramos consecutivos del mismo archivo sin salto entre ellos: ahí no hay corte que fundir. */
export function isContinuous(a: Clip | undefined, b: Clip | undefined): boolean {
  return !!a && !!b && !b.transition && a.mediaId === b.mediaId && speedOf(a) === speedOf(b) && a.ramp === b.ramp && Math.abs(a.start + sourceSpan(a) - b.start) < 0.02;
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

export interface ClipEdges {
  enter: TransitionKind;
  in: number;
  leave: TransitionKind;
  out: number;
}

/** Transición a la entrada y a la salida de cada clip. Cada corte tiene una sola, la del clip que entra. */
export function clipEdges(clips: Clip[], kinds: (TransitionKind | 'cut')[], level: TransitionLevel): ClipEdges[] {
  const fades = clipFades(clips, level);
  return clips.map((c, i): ClipEdges => {
    const enter = kinds[i];
    const next = clips[i + 1];
    // Tras el último clip no hay corte, pero un montaje que funde a negro también termina en negro.
    const leave = next ? kinds[i + 1] : enter === 'black' ? 'black' : 'cut';
    const size = (kind: TransitionKind | 'cut', own: boolean) => Math.min(secondsOf(kind, level, own), c.duration * (kind === 'black' ? 1 / 3 : 0.45));
    const starts = enter !== 'cut' && (i === 0 ? enter === 'black' && !c.transition : !isContinuous(clips[i - 1], c));
    const ends = leave !== 'cut' && (next ? TRANSITIONS[leave].bothSides && !isContinuous(c, next) : true);
    return {
      enter: enter === 'cut' ? 'black' : enter,
      in: !starts ? 0 : i === 0 ? fades[0].fadeIn : size(enter, !!c.transition),
      leave: leave === 'cut' ? 'black' : leave,
      out: ends ? size(leave, !!next?.transition) : 0,
    };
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
