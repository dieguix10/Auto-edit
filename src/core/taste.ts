import type { Clip, Trait } from './types';

/**
 * Lo que se aprende comparando lo que propuso el editor con lo que se acabó exportando.
 * Son recuentos por rasgo, sin imágenes ni nombres de archivo, y no salen del dispositivo.
 */
export interface Taste {
  /** Montajes comparados. */
  projects: number;
  kept: Partial<Record<Trait, number>>;
  removed: Partial<Record<Trait, number>>;
  /** Suma de proporciones entre la duración final y la propuesta, y cuántas se han sumado. */
  length: { sum: number; count: number };
}

export const NO_TASTE: Taste = { projects: 0, kept: {}, removed: {}, length: { sum: 0, count: 0 } };

/** Observaciones de un rasgo antes de hacerle caso: con menos, sería casualidad. */
const ENOUGH = 6;
const STRONGEST = 0.16;

export function learn(taste: Taste, proposal: Clip[], final: Clip[]): Taste {
  const next: Taste = { projects: taste.projects + 1, kept: { ...taste.kept }, removed: { ...taste.removed }, length: { ...taste.length } };
  for (const clip of proposal) {
    const now = final.find((c) => c.id === clip.id);
    const list = now ? next.kept : next.removed;
    for (const trait of clip.note?.traits ?? []) if (trait !== 'must') list[trait] = (list[trait] ?? 0) + 1;
    if (now && Math.abs(now.duration - clip.duration) > 0.05) {
      next.length.sum += now.duration / clip.duration;
      next.length.count++;
    }
  }
  return next;
}

/** Cuánto gusta un rasgo respecto a lo normal, de −1 a 1. 0 si aún no hay datos. */
function liking(taste: Taste, trait: Trait): number {
  const kept = taste.kept[trait] ?? 0;
  const removed = taste.removed[trait] ?? 0;
  if (kept + removed < ENOUGH) return 0;
  const all = (list: Taste['kept']) => Object.values(list).reduce((a, b) => a + b, 0);
  const normal = all(taste.removed) / Math.max(1, all(taste.kept) + all(taste.removed));
  const mine = removed / (kept + removed);
  return Math.max(-1, Math.min(1, (normal - mine) * 2.5));
}

export function tasteBonus(taste: Taste | null | undefined, traits: Trait[]): number {
  if (!taste) return 0;
  return Math.max(-STRONGEST, Math.min(STRONGEST, traits.reduce((sum, t) => sum + liking(taste, t) * 0.1, 0)));
}

/** Tendencia a alargar o acortar los planos: 1 = se quedan como están. */
export function tasteLength(taste: Taste | null | undefined): number {
  if (!taste || taste.length.count < ENOUGH) return 1;
  return Math.max(0.7, Math.min(1.4, taste.length.sum / taste.length.count));
}

export interface Habit {
  trait: Trait;
  likes: boolean;
}

/** Costumbres lo bastante claras como para enseñarlas. */
export function habits(taste: Taste): Habit[] {
  const traits = [...new Set([...Object.keys(taste.kept), ...Object.keys(taste.removed)])] as Trait[];
  return traits
    .map((trait) => ({ trait, value: liking(taste, trait) }))
    .filter((h) => Math.abs(h.value) > 0.25)
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .slice(0, 4)
    .map(({ trait, value }) => ({ trait, likes: value > 0 }));
}
