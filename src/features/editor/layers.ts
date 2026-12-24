import { SHAPES } from '@/core/effects';
import { createId } from '@/core/id';
import type { OverlayItem, ShapeId } from '@/core/types';
import { FACES, LAYER_SCALE } from '@/ui/faces';

/** Una capa nueva aparece donde está el cabezal y dura tres segundos. */
export function newLayer(kind: OverlayItem['kind'], at: number, total: number, over: Partial<OverlayItem>): OverlayItem {
  const start = Math.max(0, Math.min(Math.round(at * 10) / 10, total - 1));
  return {
    id: createId('o'),
    kind,
    text: '',
    style: 'clean',
    color: '#FFFFFF',
    x: 0.5,
    y: 0.4,
    size: 1,
    turn: 0,
    opacity: 1,
    start,
    seconds: Math.min(3, Math.max(0.5, total - start)),
    anim: kind === 'text' ? 'rise' : kind === 'shape' ? 'type' : 'pop',
    ...over,
  };
}

export function layerName(item: OverlayItem): string {
  if (item.kind === 'shape') return SHAPES[item.text as ShapeId] ?? 'Dibujo';
  if (item.kind === 'image') return item.text || 'Imagen';
  return item.text.trim() || 'Texto';
}

/** Tamaño aproximado en pantalla, para enseñar qué capa se está moviendo. */
export function layerBox(item: OverlayItem, width: number, height: number): { w: number; h: number } {
  const short = Math.min(width, height);
  if (item.kind === 'emoji') return { w: short * 0.24 * item.size, h: short * 0.24 * item.size };
  if (item.kind === 'shape') return { w: short * 0.42 * item.size, h: short * 0.38 * item.size };
  if (item.kind === 'image') return { w: width * 0.4 * item.size, h: width * 0.4 * item.size };
  const face = FACES[item.style];
  const letter = short * face.size * LAYER_SCALE * item.size;
  const limit = width * 0.94;
  const lengths = (item.text || ' ').split('\n').map((l) => Math.max(1, l.length) * letter * face.wide);
  const lines = lengths.reduce((sum, l) => sum + Math.ceil(l / limit), 0);
  return { w: Math.min(limit, Math.max(...lengths)) + letter * 0.6, h: lines * letter * face.leading + letter * 0.4 };
}
