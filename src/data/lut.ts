import { parseCube, type Lut } from '@/core/color';
import { openRef } from '@/core/log';

import { resolveUri } from './mediaStore';
import { loadOpenLut } from './openLuts';

const known = new Map<string, Promise<Lut | null>>();

/** Lee y conserva en memoria una LUT importada o una de la comunidad. */
export function loadLut(ref: string): Promise<Lut | null> {
  let loading = known.get(ref);
  if (!loading) {
    const open = openRef(ref);
    loading = open ? loadOpenLut(open) : resolveUri(ref).then(async (uri) => (uri ? parseCube(await (await fetch(uri)).text()) : null));
    loading.catch(() => known.delete(ref));
    known.set(ref, loading);
  }
  return loading;
}
