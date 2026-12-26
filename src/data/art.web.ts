import type { ImageSource } from 'expo-image';

import type { StyleId } from '@/core/types';
import { assetUrl } from '@/engine/web/assets';

/** Ilustraciones propias de cada tipo de vídeo, generadas por tools/render_art.py. */
export const art = (style: StyleId): ImageSource | number => ({ uri: assetUrl(`art-${style}.jpg`) });

export type LookArt = 'auto' | 'portra' | 'gold' | 'velvia' | 'ektar' | 'noir';

/** Antes y después de cada aspecto. El «después» está revelado con el estudio de fotos de la app, no retocado aparte. */
export const lookArt = (id: LookArt): [ImageSource | number, ImageSource | number] => [{ uri: assetUrl(`look-${id}-0.jpg`) }, { uri: assetUrl(`look-${id}-1.jpg`) }];
