import type { FrameRate, OutputFormat, Quality, Resolution } from './types';

const SHORT_SIDE: Record<Resolution, number> = { '720p': 720, '1080p': 1080, '2160p': 2160 };

const RATIO: Record<OutputFormat, number> = { '9:16': 9 / 16, '16:9': 16 / 9, '4:5': 4 / 5, '1:1': 1 };

export const FORMATS: OutputFormat[] = ['9:16', '16:9', '4:5', '1:1'];
export const FORMAT_NAMES: Record<OutputFormat, string> = { '9:16': 'Vertical', '16:9': 'Horizontal', '4:5': 'Retrato', '1:1': 'Cuadrado' };

export function aspectOf(format: OutputFormat): number {
  return RATIO[format];
}

export function outputSize(format: OutputFormat, resolution: Resolution): { width: number; height: number } {
  const short = SHORT_SIDE[resolution];
  const ratio = RATIO[format];
  return ratio < 1 ? { width: short, height: Math.round(short / ratio) } : { width: Math.round(short * ratio), height: short };
}

const QUALITY: Record<Quality, number> = { light: 0.055, normal: 0.1, high: 0.17 };

/** Bits por segundo a partir de los bits por píxel y fotograma; por encima de 30 fps cada imagen cambia menos. */
export function videoBitrate(width: number, height: number, fps: FrameRate, quality: Quality = 'normal'): number {
  return Math.round(width * height * (30 * (fps / 30) ** 0.6) * QUALITY[quality]);
}

/** Aproximación: el codificador decide el tamaño final según lo complejas que sean las imágenes. */
export function estimateBytes(width: number, height: number, fps: FrameRate, seconds: number, quality: Quality = 'normal'): number {
  return Math.round(((videoBitrate(width, height, fps, quality) + 160_000) * seconds) / 8);
}
