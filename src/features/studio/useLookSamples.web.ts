import { useEffect, useState } from 'react';

import { DEFAULT_COLOR } from '@/core/color';
import type { LookId, MediaItem } from '@/core/types';
import { loadThumbnail } from '@/data/useThumbnail';
import { lookSamples } from '@/engine/web/looks';

export function useLookSamples(media: MediaItem | undefined, time: number): Record<LookId, string> | null {
  const [samples, setSamples] = useState<Record<LookId, string> | null>(null);
  const ref = media?.ref;
  const kind = media?.kind;
  useEffect(() => {
    if (!ref || !kind) return;
    let alive = true;
    void loadThumbnail({ ref, kind }, time)
      .then((source) => (typeof source === 'string' ? lookSamples(source, DEFAULT_COLOR) : null))
      .then((s) => alive && setSamples(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [ref, kind, time]);
  return samples;
}
