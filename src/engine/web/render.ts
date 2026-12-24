import {
  AudioBufferSource,
  BufferTarget,
  canEncodeAudio,
  CanvasSink,
  CanvasSource,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
  type Input,
} from 'mediabunny';
import { registerAacEncoder } from '@mediabunny/aac-encoder';

import { hasEffects } from '@/core/effects';
import { sceneAt, type Shot } from '@/core/scene';
import { clipOffsets } from '@/core/timeline';
import { registerBlob } from '@/data/blobRegistry';

import { EngineError, throwIfCancelled, type RenderJob, type RenderOutput, type TaskOptions } from '../types';
import { loadOverlayFonts, Overlay } from './overlay';
import { createPainter, type Picture } from './painter';
import { Mixer, SAMPLE_RATE } from './sound';
import { makeCanvas, open, photoBitmap, trackSize, videoTrack } from './source';

const SECTION = 4;

let aac: Promise<boolean> | null = null;
/** Usa el codificador del sistema si existe; si no, uno incluido en la app. */
function ensureAac(): Promise<boolean> {
  const format = { numberOfChannels: 2, sampleRate: SAMPLE_RATE, bitrate: 160_000 };
  aac ??= canEncodeAudio('aac', format).then(async (native) => {
    if (native) return true;
    registerAacEncoder();
    return canEncodeAudio('aac', format);
  });
  return aac;
}

/** Entrega los fotogramas de un plano en orden, decodificando cada uno una sola vez. */
class ShotReader {
  private frames: AsyncIterator<{ canvas: HTMLCanvasElement | OffscreenCanvas; timestamp: number } | null> | null = null;
  private input: Input | null = null;
  private photo: Picture | null = null;
  private last: Picture | null = null;

  constructor(
    private readonly shot: Shot,
    private readonly index: number,
    private readonly times: number[],
    private readonly longest: number,
  ) {}

  async next(): Promise<Picture | null> {
    const { shot, index } = this;
    if (shot.kind === 'photo') {
      if (!this.photo) {
        const image = await photoBitmap(shot.uri, this.longest);
        this.photo = { key: `${index}`, image, width: image.width, height: image.height };
      }
      return this.photo;
    }
    if (!this.frames) {
      this.input = open(shot.uri);
      const track = await videoTrack(this.input);
      const sink = new CanvasSink(track, { ...(await trackSize(track, this.longest)), fit: 'fill', poolSize: 2 });
      this.frames = sink.canvasesAtTimestamps(this.times)[Symbol.asyncIterator]();
    }
    const { value } = await this.frames.next();
    if (value) this.last = { key: `${index}:${value.timestamp}`, image: value.canvas, width: value.canvas.width, height: value.canvas.height };
    return this.last;
  }

  async close(): Promise<void> {
    await this.frames?.return?.();
    this.input?.dispose();
    (this.photo?.image as ImageBitmap | undefined)?.close();
  }
}

/** Si el dispositivo sabe codificar a ese tamaño. Se pregunta al codificador, no se supone. */
export async function canEncode(width: number, height: number): Promise<boolean> {
  return (await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width, height, bitrate: 25e6 }).catch(() => null)) != null;
}

/** Un fotograma del montaje, con todo lo que lleva encima. */
export async function still({ width, height, montage }: Omit<RenderJob, 'fps' | 'bitrate'>, time: number): Promise<string> {
  await loadOverlayFonts();
  const scene = sceneAt(montage, clipOffsets(montage.shots), time, true);
  if (!scene) throw new EngineError('failed', 'El montaje no tiene ningún clip.');
  const { index, source, rect } = scene.layer;
  const painter = createPainter(width, height);
  const overlay = new Overlay(width, height);
  const longest = Math.max(width, height) * Math.max(1, 1 / Math.min(rect.w, rect.h));
  const reader = new ShotReader(montage.shots[index], index, [source], Math.min(4096, longest));
  try {
    painter.setLook(montage);
    await overlay.load(montage.images).catch(() => {});
    painter.draw({ scene, main: await reader.next(), under: null, overlay: overlay.draw(scene, montage, time), time });
    // El lienzo se vacía al ceder el turno: hay que copiarlo en el mismo instante en que se dibuja.
    const { canvas, ctx } = makeCanvas(width, height);
    ctx.drawImage(painter.canvas, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.94));
    if (!blob) throw new EngineError('failed', 'No se ha podido guardar el fotograma.');
    return registerBlob(blob);
  } finally {
    await reader.close().catch(() => {});
    painter.dispose();
    overlay.dispose();
  }
}

export async function render(job: RenderJob, options: TaskOptions): Promise<RenderOutput> {
  const { width, height, fps, montage } = job;
  const { shots } = montage;
  const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width, height, bitrate: job.bitrate });
  if (!codec) throw new EngineError('no-encoder', 'Este navegador no puede codificar vídeo a esta resolución. Prueba con 720p.');
  const withSound = await ensureAac().catch(() => false);
  await loadOverlayFonts();

  const offsets = clipOffsets(shots);
  const total = offsets[offsets.length - 1] + shots[shots.length - 1].duration;
  const totalFrames = Math.max(1, Math.round(total * fps));
  const scenes = (i: number) => sceneAt(montage, offsets, (i + 0.5) / fps)!;

  // Primero se recorre el montaje sin dibujar, para saber qué fotogramas hacen falta de cada archivo.
  const times: number[][] = shots.map(() => []);
  const closest = shots.map(() => 1);
  for (let i = 0; i < totalFrames; i++) {
    const { layer, under, warp } = scenes(i);
    for (const l of under ? [layer, under] : [layer]) {
      times[l.index].push(l.source);
      closest[l.index] = Math.min(closest[l.index], Math.max(l.rect.w / (l.inset?.w ?? 1), l.rect.h / (l.inset?.h ?? 1)) / Math.min(1.3, warp.zoom));
    }
  }

  const painter = createPainter(width, height);
  painter.setLook(montage);
  const overlay = new Overlay(width, height);
  await overlay.load(montage.images).catch(() => {});
  const mixer = new Mixer(montage);
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const video = new CanvasSource(painter.canvas, { codec, bitrate: job.bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });
  const audio = withSound ? new AudioBufferSource({ codec: 'aac', bitrate: 160_000 }) : null;
  if (audio) output.addAudioTrack(audio);
  else mixer.warnings.add('Este navegador no puede codificar sonido: el vídeo se ha exportado en silencio.');

  const readers = new Map<number, ShotReader>();
  const reader = (i: number) => {
    let r = readers.get(i);
    if (!r) {
      // Con zoom se ve una parte menor de la imagen: hay que leerla más grande para que siga nítida.
      const longest = (Math.max(width, height) * Math.max(1, 1 / closest[i])) * 1.02;
      r = new ShotReader(shots[i], i, times[i], Math.min(4096, longest));
      readers.set(i, r);
    }
    return r;
  };

  try {
    await output.start();
    const seconds = totalFrames / fps;
    let mixed = 0;
    for (let i = 0; i < totalFrames; i++) {
      throwIfCancelled(options.signal);
      if (audio && i / fps >= mixed) {
        const length = Math.min(SECTION, seconds - mixed);
        await audio.add(await mixer.section(mixed, length));
        mixed += length;
      }
      const scene = scenes(i);
      const main = await reader(scene.layer.index).next();
      const under = scene.under ? await reader(scene.under.index).next() : null;
      const time = (i + 0.5) / fps;
      painter.draw({ scene, main, under, overlay: overlay.draw(scene, montage, time), time });
      if (painter.lost) throw new EngineError('failed', 'El sistema ha cortado el acceso a la tarjeta gráfica. Vuelve a intentarlo sin cambiar de app.');
      await video.add(i / fps, 1 / fps);
      for (const [index, r] of readers) {
        if (index < scene.layer.index && index !== scene.under?.index) {
          readers.delete(index);
          await r.close();
        }
      }
      options.onProgress?.((i + 1) / totalFrames);
    }
    await output.finalize();
  } catch (error) {
    if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {});
    if (error instanceof EngineError) throw error;
    throw new EngineError('failed', `La exportación se ha detenido: ${(error as Error)?.message ?? 'error desconocido'}`);
  } finally {
    mixer.dispose();
    painter.dispose();
    overlay.dispose();
    for (const r of readers.values()) await r.close().catch(() => {});
  }

  if (!target.buffer) throw new EngineError('failed', 'La exportación no ha producido ningún archivo.');
  const blob = new Blob([target.buffer], { type: 'video/mp4' });
  if (needsGraphics(job) && !painter.hasColor) mixer.warnings.add('Este navegador no da acceso a la tarjeta gráfica: el vídeo se ha exportado sin color ni efectos.');
  return { uri: registerBlob(blob), mimeType: 'video/mp4', duration: totalFrames / fps, warnings: [...mixer.warnings] };
}

function needsGraphics({ montage: { grade, lut, log, effects, shots } }: RenderJob): boolean {
  return lut != null || log != null || Object.values(grade).flat().some((v) => v != null && v !== 0) || hasEffects({ ...effects, frame: null }) || shots.some((s) => s.effect);
}
