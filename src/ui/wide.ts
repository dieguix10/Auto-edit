import { Platform, useWindowDimensions } from 'react-native';

import { MAX_WIDTH, space } from './theme';

/** Barra lateral de la versión de ordenador. */
export const SIDEBAR = 224;
/** Margen de las páginas que llevan barra lateral. */
export const EDGE = 40;
/** Lo que ocupan las barras de desplazamiento de Windows, que quitan sitio al contenido. */
const SCROLLBAR = 12;

/** La ventana da para la versión de ordenador. Un móvil tumbado es igual de ancho, pero no tiene altura. */
export const isWide = (width: number, height: number, web = Platform.OS === 'web') => web && width >= 900 && height >= 500;

export function useWide(): boolean {
  const { width, height } = useWindowDimensions();
  return isWide(width, height);
}

/** Sitio para el contenido, ya sin márgenes. `most`: hasta dónde crece en un ordenador. `sidebar`: si la página lleva la barra lateral. */
export function useRoom(most: number, sidebar = false): number {
  const { width } = useWindowDimensions();
  const wide = useWide();
  if (!wide) return Math.min(width, MAX_WIDTH) - space.gutter * 2;
  return Math.min(width - (sidebar ? SIDEBAR : 0) - SCROLLBAR, most) - (sidebar ? EDGE : space.gutter) * 2;
}

/** Cuántas columnas de al menos `least` caben, y lo que mide cada una. */
export function columnsIn(room: number, least: number, gap: number): { count: number; cell: number } {
  const count = Math.max(1, Math.floor((room + gap) / (least + gap)));
  return { count, cell: Math.floor((room - gap * (count - 1)) / count) };
}
