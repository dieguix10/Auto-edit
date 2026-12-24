import type { Ramp } from './types';

/** Cuánto se aparta la velocidad de la media: con 0,7 va de 0,3× a 1,7×. */
const DEPTH = 0.7;
/** Velocidad en el punto más lento de una rampa, respecto a la media. */
export const SLOWEST = 1 - DEPTH;

/**
 * Parte del original que ya ha pasado en un punto del clip, los dos de 0 a 1. Empieza en 0 y acaba
 * en 1, así que una rampa cambia el reparto de la velocidad pero no el tramo que se usa.
 */
export function warp(ramp: Ramp | undefined | null, p: number): number {
  switch (ramp) {
    case 'hit':
      return p + (DEPTH / (2 * Math.PI)) * Math.sin(2 * Math.PI * p);
    case 'in':
      return p - (DEPTH / Math.PI) * Math.sin(Math.PI * p);
    case 'out':
      return p + (DEPTH / Math.PI) * Math.sin(Math.PI * p);
    default:
      return p;
  }
}

/** Velocidad en un punto del clip, relativa a la media. Es la derivada de `warp`. */
export function rampSpeed(ramp: Ramp | undefined | null, p: number): number {
  switch (ramp) {
    case 'hit':
      return 1 + DEPTH * Math.cos(2 * Math.PI * p);
    case 'in':
      return 1 - DEPTH * Math.cos(Math.PI * p);
    case 'out':
      return 1 + DEPTH * Math.cos(Math.PI * p);
    default:
      return 1;
  }
}
