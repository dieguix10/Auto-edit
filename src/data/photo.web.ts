import { readExif, sniff } from '@/core/photo';
import { assetUrl, loadScript } from '@/engine/web/assets';
import { colorSpace, context } from '@/engine/web/photo/wide';

import type { Photo } from './photo';

/** Lado mayor que se guarda. Da para 1080p con zoom, y un móvil no admite lienzos mucho mayores. */
const LONGEST = 4096;
const PATIENCE = 25_000;

/** Puntos con los que trabaja el estudio de fotos: los de una foto normal de un iPhone reciente (24 megapíxeles). */
const STUDIO = 24_600_000;
/** Lo que admite el lienzo de un iPhone con un iOS antiguo. */
const OLD_LIMIT = 16_700_000;

let room: number | null = null;
/** Un lienzo demasiado grande no da error: se queda vacío. Hay que probarlo. */
function studioRoom(): number {
  if (room == null) {
    const canvas = Object.assign(document.createElement('canvas'), { width: 5728, height: 4290 });
    const ctx = canvas.getContext('2d');
    ctx?.fillRect(5700, 4280, 4, 4);
    room = ctx?.getImageData(5701, 4281, 1, 1).data[3] === 255 ? STUDIO : OLD_LIMIT;
    canvas.width = canvas.height = 0;
  }
  return room;
}

/** Para editarla: conserva el archivo original siempre que se pueda y no la reduce a 4096. */
export async function readStudioPhoto(file: Blob): Promise<Photo> {
  const head = new Uint8Array(await file.slice(0, 512 * 1024).arrayBuffer());
  const kind = sniff(head);
  const { takenAt } = readExif(head);
  const picture = (await openPicture(file)) ?? (kind === 'heic' ? await openHeic(file) : null);
  if (!picture) throw new Error(kind === 'heic' ? 'no se ha podido convertir esta foto HEIC' : 'este navegador no sabe abrir este tipo de foto');
  const { width, height, source } = picture;
  const toJpeg = async (scale: number, quality: number) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) });
    const ctx = context(canvas, await colorSpace());
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const file = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    const size = { width: canvas.width, height: canvas.height };
    // Safari no devuelve la memoria de un lienzo hasta que se vacía.
    canvas.width = canvas.height = 0;
    if (!file) throw new Error('no queda memoria para abrir la foto');
    return { file, ...size };
  };
  const { file: cover } = await toJpeg(Math.min(1, 640 / Math.max(width, height)), 0.86);
  const scale = Math.min(1, Math.sqrt(studioRoom() / (width * height)), 8192 / Math.max(width, height));
  if (scale === 1 && (kind === 'jpeg' || kind === 'png' || kind === 'webp')) {
    return { file: new Blob([await file.arrayBuffer()], { type: `image/${kind}` }), width, height, takenAt, cover };
  }
  return { ...(await toJpeg(scale, 0.96)), takenAt, cover };
}

/**
 * Deja la foto lista para usar en cualquier navegador: abre las HEIC, endereza las giradas, reduce las
 * enormes y guarda una copia propia, porque el móvil puede retirar el archivo original al rato.
 */
export async function readPhoto(file: Blob): Promise<Photo> {
  const head = new Uint8Array(await file.slice(0, 512 * 1024).arrayBuffer());
  const kind = sniff(head);
  const { orientation, takenAt } = readExif(head);
  const picture = (await openPicture(file)) ?? (kind === 'heic' ? await openHeic(file) : null);
  if (!picture) throw new Error(kind === 'heic' ? 'no se ha podido convertir esta foto HEIC' : 'este navegador no sabe abrir este tipo de foto');
  const { width, height, source } = picture;
  const ready = (kind === 'jpeg' && orientation <= 1) || kind === 'png' || kind === 'webp';
  if (ready && Math.max(width, height) <= LONGEST) {
    return { file: new Blob([await file.arrayBuffer()], { type: `image/${kind}` }), width, height, takenAt };
  }

  const scale = Math.min(1, LONGEST / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no queda memoria para abrir la foto');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const type = kind === 'png' || kind === 'webp' ? 'image/webp' : 'image/jpeg';
  const copy = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
  const size = { width: canvas.width, height: canvas.height };
  // Safari retiene la memoria del lienzo hasta que se vacía.
  canvas.width = canvas.height = 0;
  if (!copy) throw new Error('no queda memoria para abrir la foto');
  return { file: copy, ...size, takenAt };
}

interface Picture {
  source: CanvasImageSource;
  width: number;
  height: number;
}

/** Con el propio navegador. null si no conoce el formato. */
function openPicture(file: Blob): Promise<Picture | null> {
  return new Promise((resolve) => {
    const image = new Image();
    const uri = URL.createObjectURL(file);
    const finish = () => {
      clearTimeout(timer);
      resolve(image.naturalWidth > 0 ? { source: image, width: image.naturalWidth, height: image.naturalHeight } : null);
      // La imagen ya está leída, pero dibujarla puede volver a pedirla.
      setTimeout(() => URL.revokeObjectURL(uri), PATIENCE);
    };
    const timer = setTimeout(finish, PATIENCE);
    image.onload = finish;
    image.onerror = finish;
    image.src = uri;
  });
}

async function openHeic(file: Blob): Promise<Picture | null> {
  try {
    const pixels = await decodeHeic(await file.arrayBuffer());
    const canvas = document.createElement('canvas');
    canvas.width = pixels.width;
    canvas.height = pixels.height;
    canvas.getContext('2d')?.putImageData(pixels, 0, 0);
    return { source: canvas, width: pixels.width, height: pixels.height };
  } catch (error) {
    console.warn('HEIC', error);
    return null;
  }
}

declare global {
  var decodeHeic: ((buffer: ArrayBuffer) => Promise<ImageData>) | undefined;
}

let worker: Worker | null = null;
let blocked = false;
let count = 0;
const BLOCKED = new Error('Sin hilo aparte');

/** Hay páginas que no permiten hilos aparte: unas fallan al crearlo y otras al cargarlo. */
function startWorker(): Worker | null {
  if (blocked) return null;
  try {
    return (worker ??= new Worker(assetUrl('heic-worker.js')));
  } catch {
    blocked = true;
    return null;
  }
}

/** El decodificador pesa 2 MB: solo se pide con la primera foto que lo necesita. */
async function decodeHeic(buffer: ArrayBuffer): Promise<ImageData> {
  const apart = startWorker();
  if (apart) {
    try {
      return await ask(apart, buffer);
    } catch (error) {
      if (error !== BLOCKED) throw error;
      blocked = true;
    }
  }
  if (!globalThis.decodeHeic) {
    await loadScript('heic-decoder.js');
    await loadScript('heic-worker.js');
  }
  if (!globalThis.decodeHeic) throw new Error('No se ha podido cargar el decodificador');
  return globalThis.decodeHeic(buffer);
}

function ask(to: Worker, buffer: ArrayBuffer): Promise<ImageData> {
  const id = ++count;
  return new Promise((resolve, reject) => {
    const stop = () => {
      to.removeEventListener('message', answer);
      to.removeEventListener('error', fail);
    };
    const answer = ({ data }: MessageEvent<{ id: number; pixels?: ImageData; error?: string }>) => {
      if (data.id !== id) return;
      stop();
      if (data.pixels) resolve(data.pixels);
      else reject(new Error(data.error));
    };
    const fail = () => {
      stop();
      reject(BLOCKED);
    };
    to.addEventListener('message', answer);
    to.addEventListener('error', fail);
    to.postMessage({ id, buffer });
  });
}
