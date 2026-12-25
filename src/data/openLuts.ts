import type { Lut } from '@/core/color';
import type { OpenLutId } from '@/core/types';

/** El color todavía no existe en el motor del iPhone. */
export async function loadOpenLut(_id: OpenLutId): Promise<Lut> {
  throw new Error('Las LUT de la comunidad solo están en la versión web.');
}
