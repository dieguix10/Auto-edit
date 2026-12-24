import type { ImageSource } from 'expo-image';

import type { StyleId } from '@/core/types';

const ART: Record<StyleId, number> = {
  cinematic: require('../../public/art-cinematic.jpg'),
  travel: require('../../public/art-travel.jpg'),
  vlog: require('../../public/art-vlog.jpg'),
  social: require('../../public/art-social.jpg'),
  sport: require('../../public/art-sport.jpg'),
  event: require('../../public/art-event.jpg'),
  memories: require('../../public/art-memories.jpg'),
  food: require('../../public/art-food.jpg'),
  product: require('../../public/art-product.jpg'),
  podcast: require('../../public/art-podcast.jpg'),
};

/** Ilustraciones propias de cada tipo de vídeo, generadas por tools/render_art.py. */
export const art = (style: StyleId): ImageSource | number => ART[style];
