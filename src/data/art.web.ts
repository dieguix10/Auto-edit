import type { ImageSource } from 'expo-image';

import type { StyleId } from '@/core/types';
import { assetUrl } from '@/engine/web/assets';

/** Ilustraciones propias de cada tipo de vídeo, generadas por tools/render_art.py. */
export const art = (style: StyleId): ImageSource | number => ({ uri: assetUrl(`art-${style}.jpg`) });
