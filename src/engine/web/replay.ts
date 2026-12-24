import { BufferTarget, CanvasSource, EncodedAudioPacketSource, EncodedPacketSink, Mp4OutputFormat, Output, type Input, type InputAudioTrack } from 'mediabunny';

import { lostFrames } from '@/core/cadence';
import { note, noteError } from '@/core/diary';
import { registerBlob } from '@/data/blobRegistry';

import { EngineError, throwIfCancelled, type TaskOptions } from '../types';
import { encodingFor } from './encoding';
import { makeCanvas, open } from './source';

/** Fotogramas a la espera de codificarse antes de detener la reproducción para no perder ninguno. */
const QUEUE = 6;
const PATIENCE = 12_000;
const STEP = 1 / 30;

/** Lo más despacio que se reproduce. Por debajo, algunos navegadores se paran. */
const SLOWEST = 0.25;

interface Tally {
  frames: number;
  /** Veces que hubo que volver atrás porque el reproductor se saltó imágenes. */
  stumbles: number;
  rate: number;
}

type OnFrame = (time: number) => Promise<void>;

/**
 * Convierte un vídeo reproduciéndolo, sin sonido, y guardando lo que se ve.
 * Un móvil siempre reproduce lo que él mismo graba, aunque el navegador no deje leerlo de otra forma.
 * Reproducir salta imágenes en cuanto el móvil va justo, así que se comprueba una a una con el índice del
 * archivo y se repite lo que falte: tarda lo que dura el vídeo o algo más, pero no queda a tirones. El sonido se copia del original sin tocarlo.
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

    const times = await frameTimes(input);
    let started = false;
    const onFrame: OnFrame = (time) => {
      started = true;
      ctx.drawImage(video, 0, 0, width, height);
      options.onProgress?.(Math.min(1, time / duration));
      return picture.add(time, STEP);
    };
    const copy = track && sound ? copySound(track, sound, duration) : null;
    copy?.catch(() => {});
    const { frames, stumbles, rate } = await play(video, times, onFrame, options).catch((error) => {
      // En modo de bajo consumo el iPhone no deja reproducir sin un toque, pero sí saltar por el vídeo.
      if (!(error instanceof DOMException && error.name === 'NotAllowedError') || started) throw error;
      note('Reproducción no permitida: se recorre a saltos');
      return walk(video, times, onFrame, options, { frames: 0, stumbles: 0, rate: 0 });
    });
    if (frames === 0) throw new Error('la reproducción no ha dado ninguna imagen');
    picture.close();
    await copy;
    sound?.close();
    await output.finalize();
    if (!target.buffer) throw new Error('la conversión no ha producido ningún archivo');
    note(`Convertido reproduciendo: ${frames} de ${times?.length ?? '?'} fotogramas, ${stumbles} tropiezos, a ${rate.toFixed(2)}×, ${duration.toFixed(1)} s a ${width}×${height} ${codec}`);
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

function play(video: HTMLVideoElement, times: number[] | null, onFrame: OnFrame, options: TaskOptions): Promise<Tally> {
  const tally: Tally = { frames: 0, stumbles: 0, rate: 1 };
  if (!('requestVideoFrameCallback' in video)) return walk(video, times, onFrame, options, tally);
  return new Promise((resolve, reject) => {
    const pending = new Set<Promise<void>>();
    let over = false;
    let last: number | null = null;
    let alive = performance.now();
    /** Mientras se vuelve atrás o se busca un fotograma suelto, los que lleguen no cuentan. */
    let busy = false;
    const finish = (error?: unknown) => {
      if (over) return;
      over = true;
      clearInterval(watch);
      document.removeEventListener('visibilitychange', go);
      video.pause();
      if (error) reject(error);
      else Promise.all(pending).then(() => resolve(tally), reject);
    };
    const go = () => {
      if (over || busy || document.hidden || video.ended || pending.size >= QUEUE) return;
      // Detenerla justo después de pedirla no es un fallo: la pausa la pide la cola.
      video.play().catch((error: DOMException) => error.name !== 'AbortError' && finish(error));
    };
    const slower = (by: number) => {
      tally.rate = Math.max(SLOWEST, tally.rate * by);
      video.playbackRate = tally.rate;
    };
    const save = (time: number) => {
      last = time;
      tally.frames++;
      const saving = onFrame(time);
      pending.add(saving);
      saving.then(() => {
        pending.delete(saving);
        alive = performance.now();
        if (video.paused) go();
      }, finish);
      return saving;
    };
    /** El reproductor se ha saltado imágenes: se vuelve atrás y, si ya no puede ir más despacio, se buscan una a una. */
    const recover = async (lost: number[]) => {
      busy = true;
      video.pause();
      tally.stumbles++;
      if (tally.rate > SLOWEST) {
        // Un tropiezo suelto se repite igual; si son muchos, es que no da abasto.
        if (tally.stumbles % 2 === 0) slower(0.6);
        await land(video, last ?? 0);
      } else {
        for (const time of lost) {
          if (over) return;
          throwIfCancelled(options.signal);
          await land(video, time);
          await save(time);
        }
      }
      alive = performance.now();
      busy = false;
      go();
    };
    const frame = (_: number, { mediaTime }: VideoFrameCallbackMetadata) => {
      if (over) return;
      alive = performance.now();
      video.requestVideoFrameCallback(frame);
      if (busy || (last !== null && mediaTime <= last)) return;
      const lost = lostFrames(times, last, mediaTime);
      if (lost.length > 0) {
        recover(lost).catch(finish);
        return;
      }
      void save(mediaTime);
      if (pending.size >= QUEUE) {
        video.pause();
        slower(0.85);
      }
    };
    const watch = setInterval(() => {
      if (options.signal?.aborted) return finish(new EngineError('cancelled', 'Cancelado'));
      if (document.hidden) alive = performance.now();
      else if (performance.now() - alive > PATIENCE) finish(new Error(pending.size ? 'el codificador no responde' : 'la reproducción se ha parado'));
    }, 250);
    video.onended = () => {
      if (busy) return;
      const lost = times ? lostFrames(times, last, times[times.length - 1] + 0.02) : [];
      if (lost.length > 1) recover(lost).catch(finish);
      else finish();
    };
    video.onerror = () => finish(new Error(`la reproducción ha fallado (${video.error?.message ?? '?'})`));
    document.addEventListener('visibilitychange', go);
    video.requestVideoFrameCallback(frame);
    go();
  });
}

/** Coloca el vídeo en un instante y espera a que esa imagen esté lista para copiarse. */
async function land(video: HTMLVideoElement, time: number): Promise<void> {
  const drawn = 'requestVideoFrameCallback' in video ? new Promise<void>((resolve) => video.requestVideoFrameCallback(() => resolve())) : null;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('el vídeo no avanza')), PATIENCE);
    video.addEventListener(
      'seeked',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
    // El margen evita caer justo en la frontera y repetir el fotograma anterior.
    video.currentTime = Math.min(time + 0.001, video.duration);
  });
  // Safari avisa de que ha llegado un poco antes de tener la imagen. Si es la misma que ya había, no avisa.
  if (drawn) await Promise.race([drawn, new Promise((resolve) => setTimeout(resolve, 120))]);
}

/** Sin reproducir: salta de un fotograma al siguiente. Más lento, pero funciona siempre que el vídeo se abra. */
async function walk(video: HTMLVideoElement, times: number[] | null, onFrame: OnFrame, options: TaskOptions, tally: Tally): Promise<Tally> {
  for (const time of lostFrames(times, null, video.duration)) {
    throwIfCancelled(options.signal);
    await land(video, time);
    await onFrame(time);
    tally.frames++;
  }
  return tally;
}

/** Instantes de todos los fotogramas, según el índice del archivo: se puede leer aunque no se sepan decodificar. */
async function frameTimes(input: Input): Promise<number[] | null> {
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return null;
    const times: number[] = [];
    for await (const packet of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) {
      if (packet.timestamp >= 0) times.push(packet.timestamp);
    }
    return times.length > 1 ? times.sort((a, b) => a - b) : null;
  } catch (error) {
    noteError('Contar fotogramas', error);
    return null;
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
