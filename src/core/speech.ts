import { fft } from './beat';
import type { SpeechLang, SpokenWord } from './types';

/** Lo que rodea al modelo de voz: preparar el sonido y convertir su respuesta en palabras con su instante. */

export const SPEECH_RATE = 16000;
/** Segundos que cubre cada respuesta del modelo. */
const STEP = 0.08;
export const MELS = 80;
const WINDOW = 400;
const HOP = 160;
const FFT = 512;
/** El modelo admite 40 s de una vez; más cortos ocupan menos memoria. */
const MAX_PIECE = 22;
const MIN_PIECE = 8;
/** Sin un poco de silencio alrededor se come la primera y la última sílaba. */
const PAD = 0.4;

/** Orden de los idiomas dentro del vocabulario del modelo. */
export const SPEECH_LANGS: SpeechLang[] = ['en', 'de', 'es', 'fr'];
export const LANG_NAMES: Record<SpeechLang, string> = { es: 'Español', en: 'Inglés', fr: 'Francés', de: 'Alemán' };
/** Piezas de vocabulario de cada idioma. */
const BLOCK = 256;

const toMel = (hz: number) => (hz < 1000 ? hz / (200 / 3) : 15 + Math.log(hz / 1000) / (Math.log(6.4) / 27));
const toHz = (mel: number) => (mel < 15 ? mel * (200 / 3) : 1000 * Math.exp((mel - 15) * (Math.log(6.4) / 27)));

interface Filter {
  first: number;
  weights: Float32Array;
}

let filters: Filter[] | null = null;

/** Bandas en escala mel, con área constante. */
function melFilters(): Filter[] {
  if (filters) return filters;
  const top = toMel(SPEECH_RATE / 2);
  const edges = Array.from({ length: MELS + 2 }, (_, i) => toHz((top * i) / (MELS + 1)));
  filters = Array.from({ length: MELS }, (_, m) => {
    const [low, mid, high] = edges.slice(m, m + 3);
    const all = Array.from({ length: FFT / 2 + 1 }, (_, k) => {
      const hz = (k * SPEECH_RATE) / FFT;
      return Math.max(0, Math.min((hz - low) / (mid - low), (high - hz) / (high - mid))) * (2 / (high - low));
    });
    const first = Math.max(0, all.findIndex((w) => w > 0));
    let last = all.length - 1;
    while (last > first && all[last] === 0) last--;
    return { first, weights: Float32Array.from(all.slice(first, last + 1)) };
  });
  return filters;
}

/** Espectro en escala mel normalizado, banda a banda: es lo que el modelo sabe leer. */
export function melFeatures(pcm: Float32Array): { data: Float32Array; frames: number } {
  const frames = Math.floor(pcm.length / HOP);
  const data = new Float32Array(MELS * frames);
  const bank = melFilters();
  const window = Float32Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WINDOW - 1)));
  const re = new Float32Array(FFT);
  const im = new Float32Array(FFT);
  const power = new Float32Array(FFT / 2 + 1);
  for (let f = 0; f < frames; f++) {
    re.fill(0);
    im.fill(0);
    const from = f * HOP - WINDOW / 2;
    for (let i = 0; i < WINDOW; i++) {
      const at = from + i;
      if (at < 0 || at >= pcm.length) continue;
      re[i] = (pcm[at] - (at > 0 ? 0.97 * pcm[at - 1] : 0)) * window[i];
    }
    fft(re, im);
    for (let k = 0; k < power.length; k++) power[k] = re[k] * re[k] + im[k] * im[k];
    bank.forEach(({ first, weights }, m) => {
      let sum = 0;
      for (let i = 0; i < weights.length; i++) sum += weights[i] * power[first + i];
      data[m * frames + f] = Math.log(sum + 2 ** -24);
    });
  }
  for (let m = 0; m < MELS; m++) {
    const row = data.subarray(m * frames, (m + 1) * frames);
    let mean = 0;
    for (const v of row) mean += v / frames;
    let spread = 0;
    for (const v of row) spread += (v - mean) ** 2;
    const scale = 1 / (Math.sqrt(spread / Math.max(1, frames - 1)) + 1e-5);
    for (let i = 0; i < frames; i++) row[i] = (row[i] - mean) * scale;
  }
  return { data, frames };
}

export interface Piece {
  /** Segundo del sonido en el que empieza. */
  at: number;
  pcm: Float32Array;
}

/** Trocea el sonido por donde menos se oye, para no partir palabras. Los trozos sin nada se descartan. */
export function speechPieces(pcm: Float32Array): Piece[] {
  const block = SPEECH_RATE / 20;
  const levels = Array.from({ length: Math.ceil(pcm.length / block) }, (_, i) => {
    const part = pcm.subarray(i * block, (i + 1) * block);
    let sum = 0;
    for (const v of part) sum += v * v;
    return Math.sqrt(sum / part.length);
  });
  // Media de 0,2 s: el hueco entre dos sílabas no cuenta como pausa.
  const smooth = levels.map((_, i) => (levels[i - 1] ?? 0) + levels[i] + (levels[i + 1] ?? 0) + (levels[i + 2] ?? 0));
  const pieces: Piece[] = [];
  let from = 0;
  while (from < levels.length) {
    let to = levels.length;
    if (to - from > MAX_PIECE * 20) {
      to = from + MIN_PIECE * 20;
      for (let i = to; i < from + MAX_PIECE * 20; i++) if (smooth[i] <= smooth[to]) to = i;
    }
    if (Math.max(...levels.slice(from, to)) > 0.003) {
      const pad = PAD * SPEECH_RATE;
      const part = pcm.subarray(from * block, to * block);
      const padded = new Float32Array(part.length + pad * 2);
      padded.set(part, pad);
      pieces.push({ at: (from * block) / SPEECH_RATE - PAD, pcm: padded });
    }
    from = to;
  }
  return pieces;
}

/** Respuesta del modelo a un trozo: la mejor pieza de cada idioma en cada instante. */
export interface Reading {
  frames: number;
  /** `frames × idiomas`: posición dentro del bloque del idioma. */
  best: Uint8Array;
  /** `frames × idiomas`: probabilidad de esa pieza, en logaritmo. */
  score: Float32Array;
  /** `frames`: probabilidad de que no se diga nada nuevo, en logaritmo. */
  blank: Float32Array;
}

/** El idioma que mejor explica lo oído. Sin nada reconocible, español. */
export function guessLang(readings: Reading[]): SpeechLang {
  const votes = SPEECH_LANGS.map((_, l) =>
    readings.reduce((sum, r) => {
      for (let f = 0; f < r.frames; f++) sum += Math.exp(r.score[f * SPEECH_LANGS.length + l]);
      return sum;
    }, 0),
  );
  const top = Math.max(...votes);
  return top < 0.5 ? 'es' : SPEECH_LANGS[votes.indexOf(top)];
}

/** Une las piezas de un trozo en palabras, con su principio y su final en segundos del sonido. */
export function readWords(reading: Reading, at: number, lang: SpeechLang, vocabulary: string[]): SpokenWord[] {
  const l = SPEECH_LANGS.indexOf(lang);
  const words: SpokenWord[] = [];
  let last = -1;
  for (let f = 0; f < reading.frames; f++) {
    const i = f * SPEECH_LANGS.length + l;
    const piece = reading.score[i] > reading.blank[f] ? reading.best[i] : -1;
    if (piece >= 0 && piece !== last) {
      const text = vocabulary[l * BLOCK + piece];
      const t = at + f * STEP;
      const word = words[words.length - 1];
      if (text !== '<unk>') {
        const letters = text.replaceAll('▁', '');
        if (word && !text.startsWith('▁')) {
          word[0] += letters;
          // Un signo de puntuación puede llegar tarde y no alarga la palabra.
          if (/[\p{L}\p{N}]/u.test(letters)) word[2] = t + STEP;
        } else {
          words.push([letters, t, t + STEP * 2]);
        }
      }
    }
    last = piece;
  }
  return tidy(words, lang);
}

const round = (t: number) => Math.round(Math.max(0, t) * 100) / 100;

/** Detalles que el modelo deja a medias: huecos, signos sueltos y la apertura de las preguntas. */
export function tidy(words: SpokenWord[], lang: SpeechLang): SpokenWord[] {
  const out: SpokenWord[] = [];
  for (const [text, from, to] of words) {
    // Una consonante suelta es una sílaba que se ha quedado a medias, no una palabra.
    if (!text || (lang === 'es' && /^[b-df-hj-np-tvwxz]\.?$/i.test(text))) continue;
    if (!/[\p{L}\p{N}]/u.test(text) && !/^[¿¡]/.test(text)) {
      if (out.length) out[out.length - 1][0] += text;
      continue;
    }
    out.push([text, round(from), round(to)]);
  }
  for (let i = 0; i < out.length; i++) {
    const next = out[i + 1];
    // El modelo marca cuándo reconoce la palabra, no cuándo acaba: se alarga hasta la siguiente si va seguida.
    const end = Math.max(out[i][2], out[i][1] + Math.min(0.5, 0.07 * out[i][0].length));
    out[i][2] = round(next ? Math.min(Math.max(end, next[1] - out[i][1] < 0.6 ? next[1] : 0), Math.max(next[1], out[i][1] + 0.04)) : end + 0.1);
  }
  if (lang === 'es') {
    for (const word of out) word[0] = fixVideo(word[0]);
    openQuestions(out);
  }
  out.forEach((word, i) => {
    if (i > 0 && /[.?!…]$/.test(out[i - 1][0])) word[0] = word[0].replace(/\p{L}/u, (c) => c.toLocaleUpperCase(lang));
  });
  return out;
}

/**
 * El modelo duda entre «video» y «vídeo» y a menudo escribe las dos a la vez: «vivídeo», «vivdeo», «viído».
 * Ninguna de esas formas es una palabra, y aquí es de las que más se dicen.
 */
function fixVideo(text: string): string {
  return text.replace(/^([¿¡]*)(v)(?:[iíve]*d[eé]o|iví?do|ido|i?ío)(o?s)?(?=[^\p{L}]*$)/iu, (_, open: string, v: string, end = '') => `${open}${v}ídeo${end.toLowerCase() === 'os' ? ' os' : end}`);
}

/** En español las preguntas también se abren; el modelo casi siempre las cierra, pero a veces se deja el principio. */
function openQuestions(words: SpokenWord[]): void {
  let start = 0;
  for (let i = 0; i < words.length; i++) {
    const text = words[i][0];
    for (const [close, open] of ['?¿', '!¡']) {
      if (text.endsWith(close) && !words.slice(start, i + 1).some((w) => w[0].includes(open))) {
        let from = i;
        while (from > start && !/[,;:]$/.test(words[from - 1][0])) from--;
        words[from][0] = open + words[from][0];
      }
    }
    if (/[.?!…]$/.test(text)) start = i + 1;
  }
}
