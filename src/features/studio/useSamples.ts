import type { ColorSettings, EffectSettings, MediaItem } from '@/core/types';

export type Variants = [string, { color?: Partial<ColorSettings>; effects?: Partial<EffectSettings> }][];

/** El color y los efectos todavía no existen en el motor del iPhone. */
export function useSamples(_media: MediaItem | undefined, _time: number, _variants: Variants): Record<string, string> | null {
  return null;
}
