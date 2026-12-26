import type { Lut } from '../color';
import { look, screenToLog } from '../log';
import type { FilmId } from './types';

/** Las de cine y las de carrete. Las otras tres de la comunidad son revelados de Log y en una foto no pintan nada. */
export const FILM_ORDER: FilmId[] = ['portra', 'gold', 'pro400h', 'ektar', 'velvia', 'kodachrome', 'ektachrome', 'cine250', 'cine500'];

const SIZE = 33;
const made = new WeakMap<Lut, Lut>();

/** Adapta una película hecha para Apple Log a una foto normal: mismo carácter, sin duplicar el contraste. */
export function filmForPhotos(film: Lut): Lut {
  let table = made.get(film);
  if (!table) {
    const toLog = screenToLog();
    const data = new Uint8Array(SIZE ** 3 * 4);
    let at = 0;
    for (let b = 0; b < SIZE; b++) {
      for (let g = 0; g < SIZE; g++) {
        for (let r = 0; r < SIZE; r++) {
          for (const v of look(film, toLog([r / (SIZE - 1), g / (SIZE - 1), b / (SIZE - 1)]))) data[at++] = Math.round(v);
          data[at++] = 255;
        }
      }
    }
    table = { size: SIZE, data };
    made.set(film, table);
  }
  return table;
}
