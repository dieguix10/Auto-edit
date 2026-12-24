/** Lo que se puede saber de una foto o un vídeo leyendo sus primeros bytes, sin fiarse del nombre ni del tipo. */

export type FileKind = 'jpeg' | 'png' | 'webp' | 'gif' | 'heic' | 'avif' | 'video';

const HEIC = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1'];

export function sniff(bytes: Uint8Array): FileKind | null {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpeg';
  if (text(1, 4) === 'PNG') return 'png';
  if (text(0, 4) === 'GIF8') return 'gif';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'webp';
  if (text(4, 8) === 'ftyp') {
    // La marca principal puede ser genérica: entonces deciden las compatibles.
    const size = Math.min(bytes.length, (bytes[2] << 8) | bytes[3], 64);
    const brands = [text(8, 12)];
    for (let i = 16; i + 4 <= size; i += 4) brands.push(text(i, i + 4));
    if (brands.includes('avif') || brands.includes('avis')) return 'avif';
    return HEIC.includes(brands[0]) ? 'heic' : 'video';
  }
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'video';
  return null;
}

export interface Exif {
  /** 1 es sin girar. */
  orientation: number;
  takenAt: number | null;
}

/** Lee giro y fecha. Busca el bloque EXIF por su marca, así sirve igual para JPEG y HEIC. */
export function readExif(bytes: Uint8Array): Exif {
  const none: Exif = { orientation: 1, takenAt: null };
  const at = findExif(bytes);
  if (at < 0) return none;
  const view = new DataView(bytes.buffer, bytes.byteOffset + at, bytes.byteLength - at);
  try {
    const little = view.getUint16(0) === 0x4949;
    const u16 = (o: number) => view.getUint16(o, little);
    const u32 = (o: number) => view.getUint32(o, little);
    const text = (entry: number) => {
      const from = u32(entry + 8);
      return String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + from, 19));
    };
    const read = (start: number) => {
      const tags = new Map<number, number>();
      for (let i = 0, n = u16(start); i < n; i++) tags.set(u16(start + 2 + i * 12), start + 2 + i * 12);
      return tags;
    };
    const main = read(u32(4));
    const turn = main.get(0x0112);
    const more = main.get(0x8769);
    const taken = more != null ? read(u32(more + 8)).get(0x9003) : undefined;
    const date = taken ?? main.get(0x0132);
    return { orientation: turn != null ? u16(turn + 8) : 1, takenAt: date != null ? exifDate(text(date)) : null };
  } catch {
    // Un bloque a medias no impide usar la foto.
    return none;
  }
}

function findExif(b: Uint8Array): number {
  // «Exif\0\0» y después la cabecera TIFF: «II*» o «MM».
  for (let i = 0; i + 14 < b.length; i++) {
    if (b[i] !== 0x45 || b[i + 1] !== 0x78 || b[i + 2] !== 0x69 || b[i + 3] !== 0x66 || b[i + 4] !== 0 || b[i + 5] !== 0) continue;
    if ((b[i + 6] === 0x49 && b[i + 7] === 0x49) || (b[i + 6] === 0x4d && b[i + 7] === 0x4d)) return i + 6;
  }
  return -1;
}

/** EXIF usa «2026:12:23 17:05:00», sin zona horaria. */
export function exifDate(raw: unknown): number | null {
  const m = typeof raw === 'string' ? /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(raw) : null;
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number);
  return y > 1990 ? new Date(y, mo - 1, d, h, mi, s).getTime() : null;
}
