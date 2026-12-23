import type { LookId, MediaItem } from '@/core/types';

/** El color todavía no existe en el motor del iPhone. */
export function useLookSamples(_media: MediaItem | undefined, _time: number): Record<LookId, string> | null {
  return null;
}
