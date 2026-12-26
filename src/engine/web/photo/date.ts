import { exifWithDate } from '@/core/photo';

/** Un lienzo no conserva nada de la foto: se le devuelve la fecha, para que la galería la ordene en su sitio. */
export async function withDate(jpeg: Blob, takenAt: number): Promise<Blob> {
  const head = new Uint8Array(await jpeg.slice(0, 2).arrayBuffer());
  if (head[0] !== 0xff || head[1] !== 0xd8) return jpeg;
  return new Blob([head, exifWithDate(takenAt), jpeg.slice(2)], { type: 'image/jpeg' });
}
