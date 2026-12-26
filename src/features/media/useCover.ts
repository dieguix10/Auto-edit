import type { ImageSource } from 'expo-image';

import type { Template } from '@/core/templates';
import { art } from '@/data/art';

export type Coverable = Pick<Template, 'id' | 'name' | 'settings'> & { art?: Template['art'] };

/** Portada de una plantilla. En la app nativa, la foto sin tratar. */
export function useCover({ art: id, settings }: Coverable, _lettered = true): ImageSource | number {
  return art(id ?? settings.style);
}
