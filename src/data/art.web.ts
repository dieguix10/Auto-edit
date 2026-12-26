import type { ImageSource } from 'expo-image';

import type { ArtId } from '@/core/types';
import { assetUrl } from '@/engine/web/assets';

/** Foto de cada tipo de vídeo. Los autores están en docs/FOTOS.md. */
export const art = (id: ArtId): ImageSource | number => ({ uri: assetUrl(`art-${id}.jpg`) });

export type LookArt = 'auto' | 'portra' | 'gold' | 'velvia' | 'ektar' | 'noir';

/** Antes y después de cada aspecto. El «después» está revelado con el estudio de fotos de la app, no retocado aparte. */
export const lookArt = (id: LookArt): [ImageSource | number, ImageSource | number] => [{ uri: assetUrl(`look-${id}-0.jpg`) }, { uri: assetUrl(`look-${id}-1.jpg`) }];
