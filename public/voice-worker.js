// Modelo de voz en su propio hilo. Solo se carga al pedir subtítulos, y nada de lo que oye sale del dispositivo.
import * as ort from './voice-runtime.js';

const CACHE = 'autocut-voice-1';
const LANGS = 4;
const BLOCK = 256;
const BLANK = 2560;
const here = new URL('.', import.meta.url).href;
let session = null;

async function store() {
  try {
    return await caches.open(CACHE);
  } catch {
    // En una ventana privada puede no haber dónde guardar: se descarga cada vez.
    return null;
  }
}

/** Trae un archivo, de lo ya guardado o de la red, contando lo que va llegando. */
async function bring(cache, name, onBytes) {
  const url = here + name;
  const saved = await cache?.match(url);
  if (saved) {
    const data = new Uint8Array(await saved.arrayBuffer());
    onBytes(data.length);
    return data;
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const parts = [];
  let size = 0;
  for (const reader = response.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
    onBytes(value.length);
  }
  const data = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    data.set(part, at);
    at += part.length;
  }
  await cache?.put(url, new Response(data)).catch(() => {});
  return data;
}

async function load({ files, sizes }) {
  const cache = await store();
  const total = sizes.reduce((a, b) => a + b, 0);
  let got = 0;
  const count = (n) => {
    got += n;
    postMessage({ type: 'progress', value: Math.min(1, got / total) });
  };
  const data = [];
  for (const name of files) data.push(await bring(cache, name, count));
  const [vocabulary, runtime, ...pieces] = data;
  const model = new Uint8Array(pieces.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const piece of pieces) {
    model.set(piece, at);
    at += piece.length;
  }
  pieces.length = 0;
  data.length = 0;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = runtime.buffer;
  ort.env.logLevel = 'error';
  session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  postMessage({ type: 'ready', vocabulary: new TextDecoder().decode(vocabulary).split('\n') });
}

/** De las 2.561 posibilidades de cada instante solo salen de aquí la mejor de cada idioma y el silencio. */
async function run({ data, frames }) {
  const input = new ort.Tensor('float32', data, [1, 80, frames]);
  const length = new ort.Tensor('int64', BigInt64Array.of(BigInt(frames)), [1]);
  const { logprobs } = await session.run({ audio_signal: input, length });
  const [, steps, width] = logprobs.dims;
  const best = new Uint8Array(steps * LANGS);
  const score = new Float32Array(steps * LANGS);
  const blank = new Float32Array(steps);
  for (let f = 0; f < steps; f++) {
    const row = logprobs.data.subarray(f * width, (f + 1) * width);
    blank[f] = row[BLANK];
    for (let l = 0; l < LANGS; l++) {
      let top = 0;
      for (let i = 1; i < BLOCK; i++) if (row[l * BLOCK + i] > row[l * BLOCK + top]) top = i;
      best[f * LANGS + l] = top;
      score[f * LANGS + l] = row[l * BLOCK + top];
    }
  }
  logprobs.dispose();
  postMessage({ type: 'reading', frames: steps, best, score, blank }, [best.buffer, score.buffer, blank.buffer]);
}

self.onmessage = async ({ data }) => {
  try {
    await (data.type === 'load' ? load(data) : run(data));
  } catch (error) {
    postMessage({ type: 'error', message: String(error?.message ?? error) });
  }
};
