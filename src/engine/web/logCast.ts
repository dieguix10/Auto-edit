import { ALL_FORMATS, BlobSource, CanvasSink, Input } from 'mediabunny';

import { note, noteError } from '@/core/diary';
import { LOG_CASTS, uncast, type Rgb } from '@/core/log';

import { CHART_COLORS, CHART_VIDEO } from './chart';
import { makeCanvas } from './source';

/** Medio nivel de diferencia no se distingue del ruido: ante la duda, los colores llegan intactos. */
const MARGIN = 1 / 255;
const PATIENCE = 4000;

let known: Promise<number> | null = null;

/**
 * Averigua qué hace este navegador con los colores de un vídeo en Apple Log antes de entregarlos.
 * Unos los dan tal cual y otros los pasan a los de la pantalla, que es justo lo que ya hace la LUT:
 * sin saberlo, el color saldría corregido dos veces. Se mide una vez por sesión con una carta conocida.
 */
export function measureLogCast(): Promise<number> {
  known ??= Promise.race([
    measure(),
    new Promise<number>((_, reject) => setTimeout(() => reject(new Error('no responde')), PATIENCE)),
  ]).catch((error) => {
    noteError('Carta de color', error);
    return 0;
  });
  return known;
}

async function measure(): Promise<number> {
  const input = new Input({ source: new BlobSource(new Blob([Uint8Array.from(atob(CHART_VIDEO), (c) => c.charCodeAt(0))])), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    const frame = track && (await new CanvasSink(track, { width: 256, height: 256, fit: 'fill' }).getCanvas(0));
    if (!frame) throw new Error('no se puede leer');
    const { ctx } = makeCanvas(256, 256, true);
    ctx.drawImage(frame.canvas, 0, 0);
    const got = CHART_COLORS.map((_, i): Rgb => {
      const { data } = ctx.getImageData((i % 4) * 64 + 16, Math.floor(i / 4) * 64 + 16, 32, 32);
      const sum: Rgb = [0, 0, 0];
      for (let at = 0; at < data.length; at += 4) for (let c = 0; c < 3; c++) sum[c] += data[at + c];
      return sum.map((v) => v / (data.length / 4) / 255) as Rgb;
    });
    const errors = LOG_CASTS.map((_, cast) => {
      let total = 0;
      got.forEach((rgb, i) => uncast(rgb, cast).forEach((v, c) => (total += Math.abs(v - CHART_COLORS[i][c]))));
      return total / got.length / 3;
    });
    const best = errors.indexOf(Math.min(...errors));
    const cast = errors[best] < errors[0] - MARGIN ? best : 0;
    note(`Color de Apple Log en este navegador: ${LOG_CASTS[cast]} (error ${(errors[cast] * 255).toFixed(1)}, sin corregir ${(errors[0] * 255).toFixed(1)})`);
    return cast;
  } finally {
    input.dispose();
  }
}
