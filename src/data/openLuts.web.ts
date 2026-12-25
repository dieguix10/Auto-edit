import type { Lut } from '@/core/color';
import { unpackOpenLuts } from '@/core/openLuts';
import type { OpenLutId } from '@/core/types';
import { assetUrl } from '@/engine/web/assets';

let pack: Promise<Record<OpenLutId, Lut>> | null = null;

/** Las doce vienen en un archivo de 1,3 MB que solo se descarga cuando hacen falta. */
export async function loadOpenLut(id: OpenLutId): Promise<Lut> {
  pack ??= fetch(assetUrl('log-luts.bin')).then(async (response) => {
    if (!response.ok) throw new Error(`log-luts.bin: ${response.status}`);
    return unpackOpenLuts(new Uint8Array(await response.arrayBuffer()));
  });
  try {
    return (await pack)[id];
  } catch (error) {
    pack = null;
    throw error;
  }
}
