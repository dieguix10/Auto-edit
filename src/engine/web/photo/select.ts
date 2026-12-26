import { InteractiveSegmenter, type InteractiveSegmenterOptions } from '@mediapipe/tasks-vision';

import type { Point } from '@/core/photo/types';

import { assetUrl } from '../assets';
import { detector, ownCanvas, recognize, VIEW } from '../recognize';

let loading: Promise<InteractiveSegmenter> | null = null;

/** Magic Touch, de Google (6 MB): se descarga la primera vez y se ejecuta en este dispositivo. */
function segmenter(): Promise<InteractiveSegmenter> {
  loading ??= InteractiveSegmenter.createFromOptions(
    { wasmLoaderPath: assetUrl('ai-vision.js'), wasmBinaryPath: assetUrl('ai-vision.wasm') },
    // Sus tipos no declaran «canvas», pero lo admite como el resto de modelos.
    { baseOptions: { modelAssetPath: assetUrl('ai-select.tflite'), delegate: 'CPU' }, canvas: ownCanvas(), outputConfidenceMasks: true, outputCategoryMask: false } as InteractiveSegmenterOptions,
  );
  loading.catch(() => (loading = null));
  return loading;
}

export interface Selection {
  data: Float32Array;
  width: number;
  height: number;
}

/** Probabilidad, punto a punto, de pertenecer a lo que hay en `at`. */
export async function selectAt(image: HTMLCanvasElement, at: Point): Promise<Selection | null> {
  const model = await segmenter();
  const result = model.segment(image, { keypoint: { x: at[0], y: at[1] } });
  try {
    // Con un solo canal es el objeto; con dos, el primero es el fondo.
    const mask = result.confidenceMasks?.at(-1);
    return mask ? { data: Float32Array.from(mask.getAsFloat32Array()), width: mask.width, height: mask.height } : null;
  } finally {
    result.close();
  }
}

/** Puntos que hay que tocar para seleccionar al protagonista. Vacío si no reconoce nada. */
export async function findSubject(image: HTMLCanvasElement): Promise<Point[]> {
  const blocked = 'Este navegador no deja usar el reconocimiento. Selecciona con el pincel.';
  const model = await detector();
  if (!model) throw new Error(blocked);
  const scale = VIEW / Math.max(image.width, image.height);
  const small = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
  small.getContext('2d')?.drawImage(image, 0, 0, small.width, small.height);
  const seen = recognize(model, small, 0);
  if (!seen) throw new Error(blocked);
  // Lo grande y centrado pesa más; una persona, más que una cosa.
  const weight = ({ kind, score, box: [x, y, w, h] }: (typeof seen)[number]) =>
    score * Math.sqrt(w * h) * (1 - 0.6 * Math.hypot(x + w / 2 - 0.5, y + h / 2 - 0.5)) * (kind === 'person' ? 1.6 : kind === 'object' || kind === 'food' ? 0.8 : 1.2);
  const ranked = seen.map((s) => ({ ...s, weight: weight(s) })).sort((a, b) => b.weight - a.weight);
  const main = ranked[0];
  if (!main) return [];
  // Un grupo de personas es un solo protagonista.
  const group = main.kind === 'person' ? ranked.filter((s) => s.kind === 'person' && s.weight > main.weight * 0.45).slice(0, 5) : [main];
  return group.flatMap(({ box: [x, y, w, h], face }): Point[] => [[x + w / 2, y + h * (face ? 0.55 : 0.5)], ...(face ? [face as Point] : [])]);
}
