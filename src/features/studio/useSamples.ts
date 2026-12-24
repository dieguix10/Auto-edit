import type { ColorSettings, EffectSettings, MediaItem } from '@/core/types';

export type Variants = [string, { color?: Partial<ColorSettings>; effects?: Partial<EffectSettings> }][];

/** El color y los efectos todavía no existen en el motor del iPhone. */
export function useSamples(_media: MediaItem | undefined, _time: number, _variants: Variants, _log?: ColorSettings['log']): Record<string, string> | null {
  return null;
}

/** Fotograma con el que se pintan las muestras de un panel. */
export interface Still {
  media: MediaItem | undefined;
  time: number;
  /** LUT de Apple Log que lleva ese archivo en el montaje. */
  log?: ColorSettings['log'];
}
