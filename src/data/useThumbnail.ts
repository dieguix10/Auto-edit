import { useEffect, useRef, useState } from 'react';

import type { MediaItem } from '@/core/types';

import { resolveUri } from './mediaStore';
import { extractFrame, type ThumbnailSource } from './thumbnails';

const cache = new Map<string, Promise<ThumbnailSource | null>>();
const MAX_CACHED = 120;

/** Extraer fotogramas abre un decodificador; más de dos a la vez ralentiza la reproducción. */
let running = 0;
const queue: (() => void)[] = [];
async function limited<T>(job: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((resolve) => queue.push(resolve));
  running++;
  try {
    return await job();
  } finally {
    running--;
    queue.shift()?.();
  }
}

export function loadThumbnail(media: Pick<MediaItem, 'ref' | 'kind'>, time: number): Promise<ThumbnailSource | null> {
  const at = Math.round(time * 2) / 2;
  const key = `${media.ref}@${media.kind === 'photo' ? 0 : at}`;
  const known = cache.get(key);
  if (known) return known;
  const loading = (async () => {
    const uri = await resolveUri(media.ref);
    if (!uri) return null;
    if (media.kind === 'photo') return uri;
    return limited(() => extractFrame(uri, at));
  })().catch(() => {
    cache.delete(key);
    return null;
  });
  cache.set(key, loading);
  if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value as string);
  return loading;
}

export function useThumbnail(media: Pick<MediaItem, 'ref' | 'kind'> | undefined, time: number): ThumbnailSource | null {
  const [source, setSource] = useState<ThumbnailSource | null>(null);
  const ref = media?.ref;
  const kind = media?.kind;
  const at = Math.round(time * 2) / 2;
  const shown = useRef(false);
  useEffect(() => {
    if (!ref || !kind) return;
    let alive = true;
    // Al arrastrar un recorte el instante cambia sin parar: se espera a que se asiente.
    const timer = setTimeout(
      () =>
        void loadThumbnail({ ref, kind }, at).then((s) => {
          if (alive && s) setSource(s);
        }),
      shown.current ? 120 : 0,
    );
    shown.current = true;
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [ref, kind, at]);
  return source;
}
