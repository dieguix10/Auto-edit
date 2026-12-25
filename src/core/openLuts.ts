import type { Lut } from './color';
import type { OpenLutId } from './types';

/**
 * LUT libres para Apple Log hechas por otras personas. `public/log-luts.bin` las trae seguidas, en este orden;
 * lo genera `tools/bake_log_luts.py`. Las licencias obligan a enseñar de quién es cada una.
 */
export const OPEN_LUTS: Record<OpenLutId, { name: string; about: string }> = {
  aces: { name: 'ACES 2.0', about: 'El revelado estándar del cine, de la Academia de Hollywood. Sobrio y algo oscuro: sube la Exposición si hace falta.' },
  agx: { name: 'AgX', about: 'El que usa Blender, de Troy Sobotka y Eary Chow. Poco contraste y luces muy suaves.' },
  agxPunch: { name: 'AgX intenso', about: 'AgX con más contraste y color.' },
  cine250: { name: 'Cine 250D', about: 'Simula Kodak Vision3 250D, película de cine para luz de día, copiada en 2383.' },
  cine500: { name: 'Cine 500T', about: 'Simula Kodak Vision3 500T, película de cine para interiores y noche, copiada en 2383.' },
  portra: { name: 'Portra 400', about: 'Simula Kodak Portra 400. Pieles naturales y luces suaves.' },
  gold: { name: 'Gold 200', about: 'Simula Kodak Gold 200, el carrete de las vacaciones.' },
  ektar: { name: 'Ektar 100', about: 'Simula Kodak Ektar 100. Color vivo, para paisajes.' },
  pro400h: { name: 'Pro 400H', about: 'Simula Fujifilm Pro 400H. Verdes limpios y sombras frías.' },
  velvia: { name: 'Velvia 100', about: 'Simula Fujifilm Velvia 100. Muy saturada, para naturaleza.' },
  kodachrome: { name: 'Kodachrome', about: 'Simula Kodak Kodachrome 64, la diapositiva clásica.' },
  ektachrome: { name: 'Ektachrome', about: 'Simula Kodak Ektachrome 100. Diapositiva limpia y neutra.' },
};

export const OPEN_LUT_ORDER: OpenLutId[] = ['aces', 'agx', 'agxPunch', 'cine250', 'cine500', 'portra', 'gold', 'ektar', 'pro400h', 'velvia', 'kodachrome', 'ektachrome'];

export const isOpenLut = (id: string): id is OpenLutId => Object.hasOwn(OPEN_LUTS, id);

/** De dónde sale una LUT, en una frase. */
export const openCredit = (id: OpenLutId): string =>
  id === 'aces' || id === 'agx' || id === 'agxPunch' ? 'De uso libre.' : 'De spektrafilm (Andrea Volpato) y Stillwell (gwongsam), con licencia CC BY-SA 4.0 y adaptada a Apple Log para AutoCut.';

const SIZE = 33;
const POINTS = SIZE ** 3;

/** Separa el archivo en tablas, con el hueco de transparencia que pide la tarjeta gráfica. */
export function unpackOpenLuts(bytes: Uint8Array): Record<OpenLutId, Lut> {
  if (bytes.length !== OPEN_LUT_ORDER.length * POINTS * 3) throw new Error('El archivo de LUT no está completo.');
  return Object.fromEntries(
    OPEN_LUT_ORDER.map((id, n) => {
      const data = new Uint8Array(POINTS * 4).fill(255);
      for (let i = 0, from = n * POINTS * 3; i < POINTS; i++, from += 3) data.set(bytes.subarray(from, from + 3), i * 4);
      return [id, { size: SIZE, data }];
    }),
  ) as Record<OpenLutId, Lut>;
}
