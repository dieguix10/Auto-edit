import { loadLut } from './lut';
import { resolveUri } from './mediaStore';
import { trackUri } from './tracks';

/** De dónde saca un montaje sus archivos. */
export const sources = { resolveUri, trackUri, loadLut };
