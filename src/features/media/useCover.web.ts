import { useEffect, useState } from 'react';
import type { ImageSource } from 'expo-image';

import { art } from '@/data/art';
import { paintSamples } from '@/engine/web/samples';

import type { Coverable } from './useCover';

export type { Coverable } from './useCover';

const covers = new Map<string, Promise<string | null>>();

/** Pinta la ilustración con el color, el marco, los efectos y la letra de la plantilla, tal y como saldrán. */
function paintCover({ id, name, settings, art: picture }: Coverable): Promise<string | null> {
  const known = covers.get(id);
  if (known) return known;
  const { color, effects, title } = settings;
  const source = (art(picture ?? settings.style) as { uri: string }).uri;
  const text = title && { ...title, text: name, place: title.place === 'bottom' ? ('bottom' as const) : ('center' as const) };
  const cover = paintSamples(source, { width: 320, height: 400 }, [['cover', { color: { ...color, lut: null }, effects, title: text }]]).then(
    (s) => s?.cover ?? null,
    () => null,
  );
  covers.set(id, cover);
  return cover;
}

export function useCover(template: Coverable): ImageSource | number {
  const [painted, setPainted] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void paintCover(template).then((uri) => alive && setPainted(uri));
    return () => {
      alive = false;
    };
  }, [template]);
  return painted ? { uri: painted } : art(template.art ?? template.settings.style);
}
