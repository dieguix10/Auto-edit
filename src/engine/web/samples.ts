import { DEFAULT_COLOR, resolveGrade } from '@/core/color';
import { NO_EFFECTS } from '@/core/effects';
import { logRef, logStage } from '@/core/log';
import { plainScene, type Scene } from '@/core/scene';
import type { ColorSettings, EffectSettings, TitleSettings } from '@/core/types';
import { loadLut } from '@/data/lut';

import type { Montage } from '../types';
import { loadOverlayFonts, Overlay } from './overlay';
import { createPainter, type Painter } from './painter';
import { fitSize } from './source';

/** Lo que cambia de una muestra a otra. */
export interface Variant {
  color?: Partial<ColorSettings>;
  effects?: Partial<EffectSettings>;
  title?: TitleSettings | null;
}

async function open(image: string, aspect: number) {
  const picture = new Image();
  picture.src = image;
  await picture.decode();
  const { width, height } = fitSize(picture.naturalWidth, picture.naturalHeight, 4096);
  const ratio = aspect / (width / height);
  const w = Math.min(1, ratio);
  const h = Math.min(1, 1 / ratio);
  return { main: { key: image, image: picture, width, height }, scene: plainScene({ x: (1 - w) / 2, y: (1 - h) / 2, w, h }) };
}

type Size = { width: number; height: number };

/** Imagen en Apple Log: la LUT que lleva puesta, si una variante no dice otra, y su `logMark`. */
export interface Developed {
  log?: ColorSettings['log'];
  mark?: number;
}

/** Compilar el sombreador cuesta mucho más que dibujar: se guarda el pintor mientras sigan llegando encargos. */
let ready: { key: string; painter: Painter; overlay: Overlay; idle: ReturnType<typeof setTimeout> | undefined } | null = null;

function release(): void {
  ready?.painter.dispose();
  ready?.overlay.dispose();
  ready = null;
}

function borrow({ width, height }: Size) {
  const key = `${width}x${height}`;
  if (ready) clearTimeout(ready.idle);
  if (ready?.key !== key || ready.painter.lost) {
    release();
    ready = { key, painter: createPainter(width, height), overlay: new Overlay(width, height), idle: undefined };
  }
  return ready;
}

/** Pinta variantes sobre una misma imagen con el compositor de verdad: la muestra es el resultado, no un dibujo. */
async function paint(image: string, size: Size, variants: [string, Variant][], { log: chosen = null, mark = 1 }: Developed): Promise<Record<string, string> | null> {
  const { main, scene } = await open(image, size.width / size.height);
  if (variants.some(([, v]) => v.title)) await loadOverlayFonts();
  const tools = borrow(size);
  const { painter, overlay } = tools;
  try {
    if (!painter.hasColor) return null;
    const time = 3.4;
    const out: Record<string, string> = {};
    for (const [id, { color, effects: over, title = null }] of variants) {
      const effects = { ...NO_EFFECTS, ...over };
      const montage = { title, overlays: [], effects, shots: [{ date: null }], beat: null } as unknown as Montage;
      const lut = color?.log === undefined ? chosen : color.log;
      const ref = logRef(lut);
      const file = ref ? await loadLut(ref).catch(() => null) : null;
      // Sin su archivo, la muestra enseñaría otra cosa.
      if (ref && !file) continue;
      const log = logStage({ log: lut, exposure: 0, warmth: 0 }, [mark], file);
      const now: Scene = { ...scene, layer: { ...scene.layer, log: log ? mark : 0 }, warp: { ...scene.warp, glow: effects.glow }, title: title && { age: 9, left: 9 } };
      painter.setLook({ grade: resolveGrade({ ...DEFAULT_COLOR, ...color }), lut: null, log, effects, fit: 'fill' });
      painter.draw({ scene: now, main, under: null, overlay: overlay.draw(now, montage, time), time });
      out[id] = painter.canvas.toDataURL('image/jpeg', 0.82);
      // Un respiro entre muestras para no congelar el desplazamiento.
      await new Promise((resolve) => setTimeout(resolve));
    }
    return out;
  } finally {
    tools.idle = setTimeout(() => ready === tools && release(), 1500);
  }
}

// De una en una: el móvil admite pocos contextos gráficos a la vez.
let last: Promise<unknown> = Promise.resolve();
export function paintSamples(image: string, size: Size, variants: [string, Variant][], developed: Developed = {}): Promise<Record<string, string> | null> {
  const next = last.then(() => paint(image, size, variants, developed));
  last = next.catch(() => {});
  return next;
}
