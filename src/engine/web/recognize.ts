import { FaceDetector, ObjectDetector } from '@mediapipe/tasks-vision';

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

export interface Recognizer {
  objects: ObjectDetector;
  /** Sin él se sigue reconociendo a las personas, pero no dónde tienen la cara. */
  faces: FaceDetector | null;
}

let loading: Promise<Recognizer | null> | null = null;

/** Un lienzo de la página: el oculto que crea la librería por su cuenta no puede usar la gráfica en algunos Safari. */
export const ownCanvas = () => document.createElement('canvas');

/**
 * Modelos de objetos (EfficientDet-Lite0) y de caras (BlazeFace). Se ejecutan en este dispositivo y se
 * sirven desde la propia web: ninguna imagen sale de aquí. null si no se han podido cargar.
 */
export function detector(): Promise<Recognizer | null> {
  const files = { wasmLoaderPath: assetUrl('ai-vision.js'), wasmBinaryPath: assetUrl('ai-vision.wasm') };
  loading ??= (async () => {
    const objects = await ObjectDetector.createFromOptions(files, {
      baseOptions: { modelAssetPath: assetUrl('ai-objects.tflite'), delegate: 'CPU' },
      canvas: ownCanvas(),
      runningMode: 'IMAGE',
      scoreThreshold: 0.4,
      maxResults: 8,
    });
    const faces = await FaceDetector.createFromOptions(files, {
      baseOptions: { modelAssetPath: assetUrl('ai-faces.bin'), delegate: 'CPU' },
      canvas: ownCanvas(),
      runningMode: 'IMAGE',
      minDetectionConfidence: 0.6,
    }).catch((error) => {
      console.warn('Sin detector de caras', error);
      return null;
    });
    return { objects, faces };
  })().catch((error) => {
    console.warn('Reconocimiento no disponible', error);
    loading = null;
    return null;
  });
  return loading;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** null si el modelo no puede trabajar en este dispositivo, por ejemplo sin acceso a la gráfica. */
export function recognize({ objects, faces }: Recognizer, image: HTMLCanvasElement, t: number): Sighting[] | null {
  const { width, height } = image;
  try {
    const seen = objects.detect(image).detections.flatMap(({ categories, boundingBox }): Sighting[] => {
      const kind = KINDS[categories[0]?.categoryName ?? ''];
      if (!kind || !boundingBox) return [];
      const x = clamp(boundingBox.originX / width);
      const y = clamp(boundingBox.originY / height);
      const box: Sighting['box'] = [x, y, Math.min(1 - x, boundingBox.width / width), Math.min(1 - y, boundingBox.height / height)];
      // Lo diminuto del fondo no es de lo que trata el plano.
      if (box[2] * box[3] < 0.004) return [];
      return [{ t: round(t), kind, score: round(categories[0].score), box: box.map(round) as Sighting['box'] }];
    });
    for (const { categories, boundingBox } of faces?.detect(image).detections ?? []) {
      if (!boundingBox) continue;
      const [w, h] = [boundingBox.width / width, boundingBox.height / height];
      const face: Sighting['face'] = [round(clamp(boundingBox.originX / width + w / 2)), round(clamp(boundingBox.originY / height + h / 2))];
      const owner = seen.find(({ kind, box, face: known }) => kind === 'person' && !known && face[0] > box[0] && face[0] < box[0] + box[2] && face[1] > box[1] && face[1] < box[1] + box[3]);
      if (owner) owner.face = face;
      else if (w * h > 0.01 && !seen.some((s) => s.kind === 'person')) {
        // Un primer plano tan cerrado que el otro modelo no ve un cuerpo.
        const x = clamp(face[0] - w);
        const y = clamp(face[1] - h);
        seen.push({ t: round(t), kind: 'person', score: round(categories[0]?.score ?? 0.6), box: [x, y, Math.min(1 - x, w * 2), Math.min(1 - y, h * 2)].map(round) as Sighting['box'], face });
      }
    }
    return seen;
  } catch (error) {
    console.warn('Reconocimiento interrumpido', error);
    return null;
  }
}
