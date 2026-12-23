import { parseCube, type Lut } from '@/core/color';

import { resolveUri } from './mediaStore';

const known = new Map<string, Promise<Lut | null>>();

/** Lee y conserva en memoria una LUT importada. */
export function loadLut(ref: string): Promise<Lut | null> {
  let loading = known.get(ref);
  if (!loading) {
    loading = resolveUri(ref).then(async (uri) => (uri ? parseCube(await (await fetch(uri)).text()) : null));
    loading.catch(() => known.delete(ref));
    known.set(ref, loading);
  }
  return loading;
}
