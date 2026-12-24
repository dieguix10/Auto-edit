import { ObjectDetector } from '@mediapipe/tasks-vision';

import type { Sighting, SubjectKind } from '@/core/types';

import { assetUrl } from './assets';

/** Lado mayor de la imagen que ve el modelo. */
export const VIEW = 320;

/** Lo que el modelo sabe nombrar y a esta app le interesa. */
const KINDS: Record<string, SubjectKind> = {
  car: 'vehicle',
  truck: 'vehicle',
  bus: 'vehicle',
  motorcycle: 'vehicle',
  bicycle: 'vehicle',
  person: 'person',
  dog: 'animal',
  cat: 'animal',
  bird: 'animal',
  horse: 'animal',
  cow: 'animal',
  sheep: 'animal',
  elephant: 'animal',
  bear: 'animal',
  zebra: 'animal',
  giraffe: 'animal',
  boat: 'vehicle',
  train: 'vehicle',
  airplane: 'vehicle',
  bowl: 'food',
  pizza: 'food',
  cake: 'food',
  sandwich: 'food',
  donut: 'food',
  'hot dog': 'food',
  banana: 'food',
  apple: 'food',
  orange: 'food',
  broccoli: 'food',
  carrot: 'food',
  'wine glass': 'food',
  cup: 'food',
  bottle: 'object',
  vase: 'object',
  clock: 'object',
  book: 'object',
  laptop: 'object',
  'cell phone': 'object',
  handbag: 'object',
  backpack: 'object',
  suitcase: 'object',
  tie: 'object',
  chair: 'object',
  couch: 'object',
  'potted plant': 'object',
  'teddy bear': 'object',
  keyboard: 'object',
  mouse: 'object',
  tv: 'object',
  surfboard: 'object',
  skateboard: 'object',
  snowboard: 'object',
  skis: 'object',
  'sports ball': 'object',
  'tennis racket': 'object',
};

let loading: Promise<ObjectDetector | null> | null = null;

/**
 * Modelo de detección de objetos (EfficientDet-Lite0). Se ejecuta en este dispositivo y se sirve
 * desde la propia web: ninguna imagen sale de aquí. null si no se ha podido cargar.
 */
export function detector(): Promise<ObjectDetector | null> {
  loading ??= ObjectDetector.createFromOptions(
    { wasmLoaderPath: assetUrl('ai-vision.js'), wasmBinaryPath: assetUrl('ai-vision.wasm') },
    {
      baseOptions: { modelAssetPath: assetUrl('ai-objects.tflite'), delegate: 'CPU' },
      runningMode: 'IMAGE',
      scoreThreshold: 0.4,
      maxResults: 8,
    },
  ).catch((error) => {
    console.warn('Reconocimiento no disponible', error);
    loading = null;
    return null;
  });
  return loading;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** null si el modelo no puede trabajar en este dispositivo, por ejemplo sin acceso a la gráfica. */
export function recognize(model: ObjectDetector, image: HTMLCanvasElement, t: number): Sighting[] | null {
  const { width, height } = image;
  try {
    return model.detect(image).detections.flatMap(({ categories, boundingBox }) => {
      const kind = KINDS[categories[0]?.categoryName ?? ''];
      if (!kind || !boundingBox) return [];
      const x = clamp(boundingBox.originX / width);
      const y = clamp(boundingBox.originY / height);
      const box: Sighting['box'] = [x, y, Math.min(1 - x, boundingBox.width / width), Math.min(1 - y, boundingBox.height / height)];
      // Lo diminuto del fondo no es de lo que trata el plano.
      if (box[2] * box[3] < 0.004) return [];
      return [{ t: round(t), kind, score: round(categories[0].score), box: box.map(round) as Sighting['box'] }];
    });
  } catch (error) {
    console.warn('Reconocimiento interrumpido', error);
    return null;
  }
}
