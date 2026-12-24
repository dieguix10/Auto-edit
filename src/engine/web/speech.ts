import { AudioBufferSink } from 'mediabunny';

import { guessLang, melFeatures, readWords, SPEECH_RATE, speechPieces, type Reading } from '@/core/speech';
import type { Speech, SpokenWord } from '@/core/types';

import { EngineError, throwIfCancelled, type SpeechOptions } from '../types';
import { assetUrl } from './assets';
import { decodeWhole, MAX_WHOLE_FILE, toMono } from './sound';
import { blobOf, open } from './source';

/** Lo que se descarga la primera vez. El orden es el que espera `voice-worker.js`. */
const FILES: [name: string, size: number][] = [
  ['voice-words.txt', 4_471],
  ['voice-runtime.wasm', 14_848_852],
  ['voice-model-1.bin', 22_000_000],
  ['voice-model-2.bin', 22_000_000],
  ['voice-model-3.bin', 18_883_074],
];
const CACHE = 'autocut-voice-1';
/** El modelo ocupa mucha memoria: se suelta en cuanto deja de hacer falta. */
const IDLE = 15_000;
/** Segundos de sonido que se preparan de una vez. */
const CHUNK = 20;

type Reply =
  | { type: 'progress'; value: number }
  | { type: 'ready'; vocabulary: string[] }
  | ({ type: 'reading' } & Reading)
  | { type: 'error'; message: string };

let worker: Worker | null = null;
let vocabulary: Promise<string[]> | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;

function release(): void {
  clearTimeout(idle);
  worker?.terminate();
  worker = null;
  vocabulary = null;
}

function ask<T extends Reply['type']>(message: object, wanted: T, options: { transfer?: Transferable[]; signal?: AbortSignal; onProgress?: (f: number) => void } = {}): Promise<Extract<Reply, { type: T }>> {
  const target = worker!;
  return new Promise((resolve, reject) => {
    const { signal } = options;
    const finish = (action: () => void) => {
      target.removeEventListener('message', onMessage);
      target.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
      action();
    };
    const onMessage = ({ data }: MessageEvent<Reply>) => {
      if (data.type === 'progress') options.onProgress?.(data.value);
      else if (data.type === 'error') finish(() => reject(new Error(data.message)));
      else if (data.type === wanted) finish(() => resolve(data as Extract<Reply, { type: T }>));
    };
    const onError = (event: ErrorEvent) => finish(() => reject(new Error(event.message || 'El modelo de voz no arranca')));
    const onAbort = () =>
      finish(() => {
        // Lo que esté haciendo no se puede interrumpir por las buenas.
        release();
        reject(new EngineError('cancelled', 'Cancelado'));
      });
    target.addEventListener('message', onMessage);
    target.addEventListener('error', onError);
    signal?.addEventListener('abort', onAbort);
    target.postMessage(message, options.transfer ?? []);
  });
}

async function start(options: SpeechOptions): Promise<string[]> {
  clearTimeout(idle);
  if (vocabulary && worker) return vocabulary;
  try {
    worker = new Worker(assetUrl('voice-worker.js'), { type: 'module' });
  } catch {
    throw new EngineError('unavailable', 'Este navegador no deja ejecutar el modelo de voz.');
  }
  vocabulary = ask({ type: 'load', files: FILES.map((f) => f[0]), sizes: FILES.map((f) => f[1]) }, 'ready', { signal: options.signal, onProgress: options.onDownload }).then((r) => r.vocabulary);
  try {
    return await vocabulary;
  } catch (error) {
    release();
    if (error instanceof EngineError) throw error;
    console.warn('Modelo de voz', error);
    throw new EngineError('unavailable', navigator.onLine === false ? 'Hace falta conexión la primera vez, para descargar el modelo de voz.' : 'No se ha podido preparar el modelo de voz. Vuelve a intentarlo con buena conexión y otras apps cerradas.');
  }
}

/** Baja el sonido a la frecuencia del modelo. Lo hace el navegador, que filtra bien. */
async function resample(parts: AudioBuffer[]): Promise<Float32Array> {
  const { sampleRate } = parts[0];
  const length = parts.reduce((n, p) => n + p.length, 0);
  const context = new OfflineAudioContext(1, Math.max(1, Math.round((length / sampleRate) * SPEECH_RATE)), SPEECH_RATE);
  const whole = context.createBuffer(1, length, sampleRate);
  let at = 0;
  for (const part of parts) {
    whole.getChannelData(0).set(toMono(part), at);
    at += part.length;
  }
  const node = context.createBufferSource();
  node.buffer = whole;
  node.connect(context.destination);
  node.start();
  return (await context.startRendering()).getChannelData(0);
}

async function readSound(uri: string, duration: number, options: SpeechOptions): Promise<Float32Array | null> {
  const input = open(uri);
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) return null;
    const out = new Float32Array(Math.ceil((duration + 1) * SPEECH_RATE));
    const place = async (parts: AudioBuffer[], from: number) => {
      const pcm = await resample(parts);
      const at = Math.max(0, Math.round(from * SPEECH_RATE));
      if (at < out.length) out.set(pcm.subarray(0, out.length - at), at);
    };
    if (!(await track.canDecode())) {
      const blob = blobOf(uri);
      if (blob.size > MAX_WHOLE_FILE) throw new EngineError('undecodable', 'El sonido de este vídeo es demasiado grande para este navegador.');
      await place([await decodeWhole(blob)], 0);
      return out;
    }
    let parts: AudioBuffer[] = [];
    let from = 0;
    let seconds = 0;
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
      throwIfCancelled(options.signal);
      if (parts.length === 0) from = timestamp;
      parts.push(buffer);
      seconds += buffer.duration;
      if (seconds >= CHUNK) {
        await place(parts, from);
        parts = [];
        seconds = 0;
      }
    }
    if (parts.length) await place(parts, from);
    return out;
  } finally {
    input.dispose();
  }
}

/** Escribe lo que se dice en un vídeo. null si no se oye hablar. */
export async function transcribe(uri: string, duration: number, options: SpeechOptions): Promise<Speech | null> {
  const names = await start(options);
  try {
    const pcm = await readSound(uri, duration, options);
    if (!pcm) return null;
    const pieces = speechPieces(pcm);
    const readings: Reading[] = [];
    for (const [i, piece] of pieces.entries()) {
      throwIfCancelled(options.signal);
      const { data, frames } = melFeatures(piece.pcm);
      readings.push(await ask({ type: 'run', data, frames }, 'reading', { transfer: [data.buffer], signal: options.signal }));
      options.onProgress?.((i + 1) / pieces.length);
    }
    const lang = options.lang ?? guessLang(readings);
    const words = readings.flatMap((r, i): SpokenWord[] => readWords(r, pieces[i].at, lang, names));
    return words.length > 0 ? { lang, words } : null;
  } catch (error) {
    if (error instanceof EngineError) throw error;
    release();
    console.warn('Transcribir', error);
    throw new EngineError('failed', 'El modelo de voz se ha detenido. Puede faltar memoria: cierra otras apps y vuelve a intentarlo.');
  } finally {
    clearTimeout(idle);
    idle = setTimeout(release, IDLE);
  }
}

export const VOICE_BYTES = FILES.reduce((n, f) => n + f[1], 0);

export async function voiceReady(): Promise<boolean> {
  try {
    if (!(await caches.has(CACHE))) return false;
    const cache = await caches.open(CACHE);
    return (await Promise.all(FILES.map(([name]) => cache.match(assetUrl(name))))).every(Boolean);
  } catch {
    return false;
  }
}

export async function forgetVoice(): Promise<void> {
  release();
  await caches.delete(CACHE).catch(() => false);
}
