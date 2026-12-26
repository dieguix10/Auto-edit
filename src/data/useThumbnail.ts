import { useEffect, useRef, useState } from 'react';

import type { MediaItem } from '@/core/types';

import { resolveUri } from './mediaStore';
import { extractFrame, type ThumbnailSource } from './thumbnails';

const cache = new Map<string, Promise<ThumbnailSource | null>>();
/** Los que ya están: se enseñan al momento, sin pasar por el hueco vacío. */
const ready = new Map<string, ThumbnailSource>();
const MAX_CACHED = 120;

const snap = (time: number) => Math.round(time * 2) / 2;
const keyOf = ({ ref, kind }: Pick<MediaItem, 'ref' | 'kind'>, at: number) => `${ref}@${kind === 'photo' ? 0 : at}`;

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
  const at = snap(time);
  const key = keyOf(media, at);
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
  void loading.then((source) => source && cache.has(key) && ready.set(key, source));
  if (cache.size > MAX_CACHED) {
    const oldest = cache.keys().next().value as string;
    cache.delete(oldest);
    ready.delete(oldest);
  }
  return loading;
}

export function useThumbnail(media: Pick<MediaItem, 'ref' | 'kind'> | undefined, time: number): ThumbnailSource | null {
  const at = snap(time);
  const [last, setLast] = useState<{ ref: string; source: ThumbnailSource } | null>(null);
  const ref = media?.ref;
  const kind = media?.kind;
  const shown = useRef(false);
  useEffect(() => {
    if (!ref || !kind) return;
    let alive = true;
    // Al arrastrar un recorte el instante cambia sin parar: se espera a que se asiente.
    const timer = setTimeout(
      () =>
        void loadThumbnail({ ref, kind }, at).then((s) => {
          if (alive && s) setLast({ ref, source: s });
        }),
      shown.current ? 120 : 0,
    );
    shown.current = true;
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [ref, kind, at]);
  // Mientras llega el fotograma nuevo vale el anterior, pero solo si es del mismo archivo: el otro puede haberse borrado ya.
  return (media && ready.get(keyOf(media, at))) || (last?.ref === ref ? last?.source : null) || null;
}
