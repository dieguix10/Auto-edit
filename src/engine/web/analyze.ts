import { AudioBufferSink, CanvasSink } from 'mediabunny';

import { FrameMeter, GRID, sampleTimes } from '@/core/analysis';
import { SoundMeter } from '@/core/sound';
import type { FrameSample, MediaItem, Sighting, SoundProfile } from '@/core/types';

import { throwIfCancelled, type Analysis, type TaskOptions } from '../types';
import { detector, recognize, VIEW } from './recognize';
import { decodeWhole, MAX_WHOLE_FILE, toMono } from './sound';
import { blobOf, fitSize, makeCanvas, open, photoBitmap, trackSize, videoTrack } from './source';

/** Segundos entre dos miradas del modelo: más a menudo tarda mucho en un móvil y aporta poco. */
const LOOK_EVERY = 1;
const MAX_LOOKS = 60;
/** Parte del progreso que corresponde a la imagen; el resto es el sonido. */
const IMAGE_SHARE = 0.85;

export async function analyze(uri: string, media: Pick<MediaItem, 'kind' | 'duration' | 'hasAudio'>, options: TaskOptions): Promise<Analysis> {
  const model = await detector();
  throwIfCancelled(options.signal);
  if (media.kind === 'photo') {
    const bitmap = await photoBitmap(uri, VIEW);
    const { canvas, ctx } = makeCanvas(bitmap.width, bitmap.height);
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    options.onProgress?.(1);
    return { samples: [], sound: null, sightings: model && recognize(model, canvas, 0) };
  }
  const image = await watch(uri, media.duration, model, options);
  const sound = media.hasAudio === false ? null : await listen(uri, media.duration, options).catch((error) => {
    throwIfCancelled(options.signal);
    console.warn('Sonido sin medir', error);
    return null;
  });
  options.onProgress?.(1);
  return { ...image, sound };
}

async function watch(
  uri: string,
  duration: number,
  model: Awaited<ReturnType<typeof detector>>,
  options: TaskOptions,
): Promise<{ samples: FrameSample[]; sightings: Sighting[] | null }> {
  const input = open(uri);
  try {
    const track = await videoTrack(input);
    const size = await trackSize(track, VIEW);
    const sink = new CanvasSink(track, { ...size, fit: 'fill', poolSize: 2 });
    const { ctx } = makeCanvas(GRID.width, GRID.height, true);
    const view = makeCanvas(fitSize(size.width, size.height, VIEW).width, size.height);
    const times = sampleTimes(duration);
    const every = Math.max(LOOK_EVERY, duration / MAX_LOOKS);
    const meter = new FrameMeter();
    const samples: FrameSample[] = [];
    let sightings: Sighting[] | null = model ? [] : null;
    let index = 0;
    let nextLook = 0;
    for await (const frame of sink.canvasesAtTimestamps(times)) {
      throwIfCancelled(options.signal);
      const t = times[index++];
      if (!frame) continue;
      ctx.drawImage(frame.canvas, 0, 0, GRID.width, GRID.height);
      samples.push(meter.measure(t, ctx.getImageData(0, 0, GRID.width, GRID.height).data));
      if (model && sightings && t >= nextLook) {
        view.ctx.drawImage(frame.canvas, 0, 0);
        const seen = recognize(model, view.canvas, t);
        // Si el modelo falla, se pierde el reconocimiento pero no el resto de las medidas.
        sightings = seen && [...sightings, ...seen];
        nextLook = t + every - 0.05;
        // El modelo ocupa el hilo principal: se le devuelve el control para que la pantalla respire.
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      options.onProgress?.((index / times.length) * IMAGE_SHARE);
    }
    return { samples, sightings };
  } finally {
    input.dispose();
  }
}

export async function listen(uri: string, duration: number, options: TaskOptions): Promise<SoundProfile | null> {
  const input = open(uri);
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) return null;
    const meter = new SoundMeter();
    if (!(await track.canDecode())) {
      // iPhone con iOS anterior a 26: el navegador solo sabe leer el sonido del archivo entero.
      const blob = blobOf(uri);
      if (!blob || blob.size > MAX_WHOLE_FILE) return null;
      const buffer = await decodeWhole(blob);
      meter.push(toMono(buffer), buffer.sampleRate, 0);
      return meter.finish();
    }
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
      throwIfCancelled(options.signal);
      meter.push(toMono(buffer), buffer.sampleRate, timestamp);
      options.onProgress?.(IMAGE_SHARE + (1 - IMAGE_SHARE) * Math.min(1, timestamp / duration));
    }
    return meter.finish();
  } finally {
    input.dispose();
  }
}
