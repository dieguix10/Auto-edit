import type { ImageSource } from 'expo-image';
import { useEffect, useState } from 'react';

import { STYLE_ORDER } from '@/core/styles';
import { TEMPLATES } from '@/core/templates';
import { art } from '@/data/art';
import { assetUrl } from '@/engine/web/assets';
import { paintSamples } from '@/engine/web/samples';
import { landed } from '@/ui/nav.web';
import { splashGone } from '@/ui/splash.web';

import type { Coverable } from './useCover';

export type { Coverable } from './useCover';

/** Las de la casa vienen ya pintadas en `public/`. Solo `tools/bake_covers.mjs`, que es quien las hace, las pinta aquí. */
const BAKING = process.env.EXPO_PUBLIC_COVERS === 'paint';
const HOUSE = new Set([...TEMPLATES.map((t) => t.id), ...STYLE_ORDER.map((id) => `style-${id}`)]);
const SIZE = BAKING ? { width: 480, height: 600 } : { width: 320, height: 400 };

const covers = new Map<string, Promise<string | null>>();
/** Las que ya están pintadas: se enseñan desde el primer momento. */
const ready = new Map<string, string>();
const keyOf = (id: string, lettered: boolean) => `${id}${lettered ? '' : '-plain'}`;
/** Pintar ocupa el móvil por completo un momento: de una en una y dejando un hueco entre medias, para que lo que se mueve no dé tirones. */
let last: Promise<unknown> = splashGone;

/** Pinta la foto con el color, el marco, los efectos y, si se pide, la letra de la plantilla, tal y como saldrán. */
function paintCover({ id, name, settings, art: picture }: Coverable, lettered: boolean): Promise<string | null> {
  const key = keyOf(id, lettered);
  const known = covers.get(key);
  if (known) return known;
  const { color, effects, title } = settings;
  const source = (art(picture ?? settings.style) as { uri: string }).uri;
  const text = lettered && title ? { ...title, text: name, place: title.place === 'bottom' ? ('bottom' as const) : ('center' as const) } : null;
  const cover = last
    .then(() => new Promise((resolve) => setTimeout(resolve, 60)))
    .then(landed)
    .then(() => paintSamples(source, SIZE, [['cover', { color: { ...color, lut: null }, effects, title: text }]]))
    .then(
      (s) => s?.cover ?? null,
      () => null,
    );
  void cover.then((uri) => uri && ready.set(key, uri));
  last = cover;
  covers.set(key, cover);
  return cover;
}

/** `lettered` a false, sin la letra encima: de esas solo están hechas las de `FEATURED`. */
export function useCover(template: Coverable, lettered = true): ImageSource | number {
  const key = keyOf(template.id, lettered);
  const house = !BAKING && HOUSE.has(template.id);
  const [painted, setPainted] = useState<string | null>(() => ready.get(key) ?? null);
  useEffect(() => {
    if (house) return;
    let alive = true;
    void paintCover(template, lettered).then((uri) => alive && setPainted(uri));
    return () => {
      alive = false;
    };
  }, [template, lettered, house]);
  if (house) return { uri: assetUrl(`cover-${key}.jpg`) };
  return painted ? { uri: painted } : art(template.art ?? template.settings.style);
}
