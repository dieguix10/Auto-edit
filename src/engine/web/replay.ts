import { BufferTarget, CanvasSource, EncodedAudioPacketSource, EncodedPacketSink, Mp4OutputFormat, Output, type InputAudioTrack } from 'mediabunny';

import { note, noteError } from '@/core/diary';
import { registerBlob } from '@/data/blobRegistry';

import { EngineError, throwIfCancelled, type TaskOptions } from '../types';
import { encodingFor } from './encoding';
import { makeCanvas, open } from './source';

/** Fotogramas a la espera de codificarse antes de detener la reproducción para no perder ninguno. */
const QUEUE = 4;
const PATIENCE = 12_000;
const STEP = 1 / 30;

type OnFrame = (time: number) => Promise<void>;

/**
 * Convierte un vídeo reproduciéndolo, sin sonido, y guardando lo que se ve.
 * Un móvil siempre reproduce lo que él mismo graba, aunque el navegador no deje leerlo de otra forma.
 * Tarda lo que dura el vídeo. El sonido se copia del original sin tocarlo.
 */
export async function replay(uri: string, options: TaskOptions): Promise<string> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  // Safari no entrega fotogramas de un vídeo que no esté en la página.
  Object.assign(video.style, { position: 'fixed', right: '0', bottom: '0', width: '2px', height: '2px', opacity: '0.01', pointerEvents: 'none' });
  document.body.appendChild(video);
  const input = open(uri);
  let output: Output | null = null;
  try {
    await prepare(video, uri);
    const { duration } = video;
    const { width, height, codec, bitrate } = await encodingFor(video.videoWidth, video.videoHeight);
    const { canvas, ctx } = makeCanvas(width, height);
    const target = new BufferTarget();
    const format = new Mp4OutputFormat({ fastStart: 'in-memory' });
    output = new Output({ format, target });
    const picture = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 1 });
    output.addVideoTrack(picture);
    const track = await input.getPrimaryAudioTrack().catch(() => null);
    const audioCodec = await track?.getCodec();
    const sound = audioCodec && format.getSupportedAudioCodecs().includes(audioCodec) ? new EncodedAudioPacketSource(audioCodec) : null;
    if (sound) output.addAudioTrack(sound);
    await output.start();

    let frames = 0;
    const onFrame: OnFrame = (time) => {
      frames++;
      ctx.drawImage(video, 0, 0, width, height);
      options.onProgress?.(Math.min(1, time / duration));
      return picture.add(time, STEP);
    };
    const copy = track && sound ? copySound(track, sound, duration) : null;
    copy?.catch(() => {});
    await play(video, onFrame, options).catch(async (error) => {
      // En modo de bajo consumo el iPhone no deja reproducir sin un toque, pero sí saltar por el vídeo.
      if (!(error instanceof DOMException && error.name === 'NotAllowedError') || frames > 0) throw error;
      note('Reproducción no permitida: se recorre a saltos');
      await walk(video, onFrame, options);
    });
    if (frames === 0) throw new Error('la reproducción no ha dado ninguna imagen');
    picture.close();
    await copy;
    sound?.close();
    await output.finalize();
    if (!target.buffer) throw new Error('la conversión no ha producido ningún archivo');
    note(`Convertido reproduciendo: ${frames} fotogramas de ${duration.toFixed(1)} s a ${width}×${height} ${codec}`);
    return registerBlob(new Blob([target.buffer], { type: 'video/mp4' }));
  } catch (error) {
    if (output && output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {});
    throw error;
  } finally {
    input.dispose();
    video.removeAttribute('src');
    video.load();
    video.remove();
  }
}

function prepare(video: HTMLVideoElement, uri: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('el vídeo no se abre')), PATIENCE);
    const settle = (error?: Error) => {
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    video.onerror = () => settle(new Error(`no se puede reproducir (${video.error?.code ?? '?'} ${video.error?.message ?? ''})`));
    video.onloadedmetadata = () => {
      const { videoWidth, duration } = video;
      settle(videoWidth > 0 && Number.isFinite(duration) && duration > 0 ? undefined : new Error('el navegador no reproduce su imagen'));
    };
    video.src = uri;
    video.load();
  });
}

function play(video: HTMLVideoElement, onFrame: OnFrame, options: TaskOptions): Promise<void> {
  if (!('requestVideoFrameCallback' in video)) return walk(video, onFrame, options);
  return new Promise((resolve, reject) => {
    const pending = new Set<Promise<void>>();
    let over = false;
    let last = -1;
    let alive = performance.now();
    const finish = (error?: unknown) => {
      if (over) return;
      over = true;
      clearInterval(watch);
      document.removeEventListener('visibilitychange', go);
      video.pause();
      if (error) reject(error);
      else Promise.all(pending).then(() => resolve(), reject);
    };
    const go = () => {
      if (over || document.hidden || video.ended || pending.size >= QUEUE) return;
      // Detenerla justo después de pedirla no es un fallo: la pausa la pide la cola.
      video.play().catch((error: DOMException) => error.name !== 'AbortError' && finish(error));
    };
    const frame = (_: number, { mediaTime }: VideoFrameCallbackMetadata) => {
      if (over) return;
      alive = performance.now();
      video.requestVideoFrameCallback(frame);
      if (mediaTime <= last) return;
      last = mediaTime;
      const saving = onFrame(mediaTime);
      pending.add(saving);
      saving.then(() => {
        pending.delete(saving);
        alive = performance.now();
        if (video.paused) go();
      }, finish);
      if (pending.size >= QUEUE) video.pause();
    };
    const watch = setInterval(() => {
      if (options.signal?.aborted) return finish(new EngineError('cancelled', 'Cancelado'));
      if (document.hidden) alive = performance.now();
      else if (performance.now() - alive > PATIENCE) finish(new Error(pending.size ? 'el codificador no responde' : 'la reproducción se ha parado'));
    }, 250);
    video.onended = () => finish();
    video.onerror = () => finish(new Error(`la reproducción ha fallado (${video.error?.message ?? '?'})`));
    document.addEventListener('visibilitychange', go);
    video.requestVideoFrameCallback(frame);
    go();
  });
}

/** Sin reproducir: salta de un fotograma al siguiente. Más lento, pero funciona siempre que el vídeo se abra. */
async function walk(video: HTMLVideoElement, onFrame: OnFrame, options: TaskOptions): Promise<void> {
  for (let time = 0; time < video.duration; time += STEP) {
    throwIfCancelled(options.signal);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('el vídeo no avanza')), PATIENCE);
      video.onseeked = () => {
        clearTimeout(timer);
        resolve();
      };
      // El margen evita caer justo en la frontera y repetir el fotograma anterior.
      video.currentTime = Math.min(time + 0.001, video.duration);
    });
    await onFrame(time);
  }
}

async function copySound(track: InputAudioTrack, sound: EncodedAudioPacketSource, duration: number): Promise<void> {
  const decoderConfig = (await track.getDecoderConfig()) ?? undefined;
  let first = true;
  try {
    for await (const packet of new EncodedPacketSink(track).packets()) {
      if (packet.timestamp < 0) continue;
      if (packet.timestamp > duration) break;
      await sound.add(packet, first ? { decoderConfig } : undefined);
      first = false;
    }
  } catch (error) {
    noteError('Copiar sonido', error);
    throw error;
  }
}
