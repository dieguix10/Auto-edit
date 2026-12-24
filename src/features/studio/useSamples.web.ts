import { useEffect, useState } from 'react';

import type { MediaItem } from '@/core/types';
import { loadThumbnail } from '@/data/useThumbnail';
import { paintSamples } from '@/engine/web/samples';

import type { Variants } from './useSamples';

export type { Variants } from './useSamples';

/** Cada variante sobre un fotograma del propio proyecto. `variants` tiene que ser constante. */
export function useSamples(media: MediaItem | undefined, time: number, variants: Variants): Record<string, string> | null {
  const [samples, setSamples] = useState<Record<string, string> | null>(null);
  const ref = media?.ref;
  const kind = media?.kind;
  useEffect(() => {
    if (!ref || !kind) return;
    let alive = true;
    void loadThumbnail({ ref, kind }, time)
      .then((source) => (alive && typeof source === 'string' ? paintSamples(source, { width: 132, height: 168 }, variants) : null))
      .then((s) => alive && s && setSamples(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [ref, kind, time, variants]);
  return samples;
}
