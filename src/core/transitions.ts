import { STYLES, TRANSITIONS } from './styles';
import type { Clip, EditSettings, Role, TransitionKind, TransitionLevel } from './types';

export type Edge = { kind: TransitionKind | 'cut'; seconds: number };

/** Qué transiciones reparte «Variadas». El corte limpio aparece a propósito: si todo destaca, nada destaca. */
const LIVELY: Record<Role, (TransitionKind | 'cut')[]> = {
  open: ['cut'],
  build: ['cut', 'slide', 'cut', 'whip', 'cut', 'blur'],
  peak: ['whip', 'zoom', 'cut', 'flash', 'spin', 'cut', 'zoom', 'glitch'],
  close: ['leak', 'cut', 'dissolve'],
};
const CALM: Record<Role, (TransitionKind | 'cut')[]> = {
  open: ['cut'],
  build: ['dissolve', 'cut', 'blur', 'dissolve', 'cut'],
  peak: ['leak', 'cut', 'zoom', 'dissolve', 'cut'],
  close: ['dissolve'],
};

/** Transición de entrada de cada clip: la suya si la tiene, y si no la del montaje. */
export function transitionsOf(clips: Clip[], settings: Pick<EditSettings, 'transition' | 'style' | 'seed'>): (TransitionKind | 'cut')[] {
  if (settings.transition !== 'mixed') return clips.map((c) => c.transition ?? (settings.transition as TransitionKind));
  const sets = STYLES[settings.style].idealMotion >= 0.5 ? LIVELY : CALM;
  const used: Partial<Record<Role, number>> = {};
  return clips.map((clip, i) => {
    const role = clip.note?.role ?? (i === clips.length - 1 ? 'close' : 'build');
    const set = sets[role];
    const n = (used[role] = (used[role] ?? settings.seed) + 1);
    return clip.transition ?? set[n % set.length];
  });
}

/** Lo que dura una transición. Si un clip pide la suya, se ve aunque el montaje vaya con cortes. */
export function secondsOf(kind: TransitionKind | 'cut', level: TransitionLevel, own: boolean): number {
  if (kind === 'cut') return 0;
  return TRANSITIONS[kind].seconds[own && level === 'none' ? 'soft' : level];
}
