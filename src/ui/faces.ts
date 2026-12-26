import type { TitleStyle } from '@/core/types';

import { titleFont } from './theme';

/** Cómo se dibuja cada estilo de letra sobre el vídeo. */
export interface Face {
  family: string;
  size: number;
  /** Separación entre letras, en proporción al tamaño. */
  tracking: number;
  leading: number;
  /** Ancho medio de una letra, en proporción al tamaño. Solo para calcular recuadros. */
  wide: number;
  upper?: boolean;
  /** Relleno normal, solo borde, sobre una etiqueta o con halo. */
  paint?: 'fill' | 'outline' | 'box' | 'neon';
}

export const FACES: Record<TitleStyle, Face> = {
  clean: { family: titleFont.semibold, size: 0.088, wide: 0.55, tracking: -0.03, leading: 1.08 },
  cinema: { family: titleFont.regular, size: 0.056, wide: 0.92, tracking: 0.3, leading: 1.6, upper: true },
  bold: { family: titleFont.semibold, size: 0.15, wide: 0.64, tracking: -0.045, leading: 0.92, upper: true },
  serif: { family: titleFont.serif, size: 0.135, wide: 0.42, tracking: -0.015, leading: 1 },
  poster: { family: titleFont.poster, size: 0.185, wide: 0.46, tracking: 0, leading: 1.08, upper: true },
  hand: { family: titleFont.hand, size: 0.14, wide: 0.4, tracking: 0, leading: 0.95 },
  mono: { family: titleFont.mono, size: 0.05, wide: 0.6, tracking: -0.02, leading: 1.5 },
  box: { family: titleFont.semibold, size: 0.072, wide: 0.58, tracking: -0.02, leading: 1.42, paint: 'box' },
  outline: { family: titleFont.poster, size: 0.185, wide: 0.47, tracking: 0.01, leading: 1.08, upper: true, paint: 'outline' },
  neon: { family: titleFont.medium, size: 0.1, wide: 0.56, tracking: 0, leading: 1.2, paint: 'neon' },
};
export const CAPTION: Face = { family: titleFont.medium, size: 0.054, wide: 0.54, tracking: -0.01, leading: 1.25 };
/** Subtítulos de lo que se dice. */
export const SPOKEN = {
  line: { family: titleFont.semibold, size: 0.074, leading: 1.28 },
  word: { family: titleFont.semibold, size: 0.13, leading: 1.1 },
} as const;
/** Los textos de las capas van algo más pequeños que el título. */
export const LAYER_SCALE = 0.8;
