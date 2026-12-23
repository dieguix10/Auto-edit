import { LOOK_ORDER, resolveGrade, type DEFAULT_COLOR } from '@/core/color';
import type { LookId } from '@/core/types';

import { createPainter } from './painter';
import { fitSize } from './source';

const SIZE = { width: 132, height: 168 };

/** Enseña cada aspecto sobre un fotograma del propio proyecto, dibujado con el mismo compositor. */
export async function lookSamples(image: string, base: typeof DEFAULT_COLOR): Promise<Record<LookId, string> | null> {
  const picture = new Image();
  picture.src = image;
  await picture.decode();
  const painter = createPainter(SIZE.width, SIZE.height);
  if (!painter.hasColor) return null;
  try {
    const { width, height } = fitSize(picture.naturalWidth, picture.naturalHeight, 4096);
    const ratio = SIZE.width / SIZE.height / (width / height);
    const w = Math.min(1, ratio);
    const h = Math.min(1, 1 / ratio);
    return Object.fromEntries(
      LOOK_ORDER.map((look) => {
        painter.setLook(resolveGrade({ ...base, look, amount: 1 }), null);
        painter.draw({ main: { key: image, image: picture, width, height }, rect: { x: (1 - w) / 2, y: (1 - h) / 2, w, h }, under: null, black: 0, white: 0, overlay: null, time: 0 });
        return [look, painter.canvas.toDataURL('image/jpeg', 0.8)];
      }),
    ) as Record<LookId, string>;
  } finally {
    painter.dispose();
  }
}
