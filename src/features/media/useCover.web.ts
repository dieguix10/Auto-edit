import { useEffect, useState } from 'react';
import type { ImageSource } from 'expo-image';

import { art } from '@/data/art';
import { paintSamples } from '@/engine/web/samples';
import { splashGone } from '@/ui/splash.web';

import type { Coverable } from './useCover';

export type { Coverable } from './useCover';

const covers = new Map<string, Promise<string | null>>();
/** Pintar ocupa el móvil por completo un momento: de una en una y dejando un hueco entre medias, para que lo que se mueve no dé tirones. */
let last: Promise<unknown> = splashGone;

/** Pinta la foto con el color, el marco, los efectos y, si se pide, la letra de la plantilla, tal y como saldrán. */
function paintCover({ id, name, settings, art: picture }: Coverable, lettered: boolean): Promise<string | null> {
  const key = `${id}:${lettered}`;
  const known = covers.get(key);
  if (known) return known;
  const { color, effects, title } = settings;
  const source = (art(picture ?? settings.style) as { uri: string }).uri;
  const text = lettered && title ? { ...title, text: name, place: title.place === 'bottom' ? ('bottom' as const) : ('center' as const) } : null;
  const cover = last
    .then(() => new Promise((resolve) => setTimeout(resolve, 60)))
    .then(() => paintSamples(source, { width: 320, height: 400 }, [['cover', { color: { ...color, lut: null }, effects, title: text }]]))
    .then(
      (s) => s?.cover ?? null,
      () => null,
    );
  last = cover;
  covers.set(key, cover);
  return cover;
}

export function useCover(template: Coverable, lettered = true): ImageSource | number {
  const [painted, setPainted] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void paintCover(template, lettered).then((uri) => alive && setPainted(uri));
    return () => {
      alive = false;
    };
  }, [template, lettered]);
  return painted ? { uri: painted } : art(template.art ?? template.settings.style);
}
