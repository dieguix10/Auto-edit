import type { ImageSource } from 'expo-image';

import type { ArtId } from '@/core/types';

const ART: Record<ArtId, number> = {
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
  pets: require('../../public/art-pets.jpg'),
  canyon: require('../../public/art-canyon.jpg'),
  lake: require('../../public/art-lake.jpg'),
  trumpet: require('../../public/art-trumpet.jpg'),
  autumn: require('../../public/art-autumn.jpg'),
  sail: require('../../public/art-sail.jpg'),
  rome: require('../../public/art-rome.jpg'),
  house: require('../../public/art-house.jpg'),
  city: require('../../public/art-city.jpg'),
  court: require('../../public/art-court.jpg'),
  car: require('../../public/art-car.jpg'),
};

/** Foto de cada tipo de vídeo. Los autores están en docs/FOTOS.md. */
export const art = (id: ArtId): ImageSource | number => ART[id];

export type LookArt = 'auto' | 'portra' | 'gold' | 'velvia' | 'ektar' | 'noir';
const LOOK_ART: Record<LookArt, [number, number]> = {
  auto: [require('../../public/look-auto-0.jpg'), require('../../public/look-auto-1.jpg')],
  portra: [require('../../public/look-portra-0.jpg'), require('../../public/look-portra-1.jpg')],
  gold: [require('../../public/look-gold-0.jpg'), require('../../public/look-gold-1.jpg')],
  velvia: [require('../../public/look-velvia-0.jpg'), require('../../public/look-velvia-1.jpg')],
  ektar: [require('../../public/look-ektar-0.jpg'), require('../../public/look-ektar-1.jpg')],
  noir: [require('../../public/look-noir-0.jpg'), require('../../public/look-noir-1.jpg')],
};

/** Antes y después de cada aspecto. El «después» está revelado con el estudio de fotos de la app, no retocado aparte. */
export const lookArt = (id: LookArt): [ImageSource | number, ImageSource | number] => LOOK_ART[id];
