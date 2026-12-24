import type { MediaItem } from './types';

export const LIMITS = { files: 100, videoSeconds: 20 * 60 } as const;

export type Rejection = 'unsupported' | 'empty' | 'too-long' | 'duplicate' | 'too-many';

export interface Candidate {
  name: string;
  kind: 'video' | 'photo' | null;
  size: number;
  /** null = todavía desconocida. */
  duration: number | null;
}

export function validateCandidate(c: Candidate, existing: Pick<MediaItem, 'name' | 'size' | 'originalSize'>[]): Rejection | null {
  if (existing.length >= LIMITS.files) return 'too-many';
  if (c.kind == null) return 'unsupported';
  if (c.kind === 'video' && c.duration != null) {
    if (!(c.duration > 0)) return 'empty';
    if (c.duration > LIMITS.videoSeconds) return 'too-long';
  }
  if (c.size > 0 && existing.some((e) => e.name === c.name && (e.originalSize ?? e.size) === c.size)) return 'duplicate';
  return null;
}

export function describeRejection(r: Rejection): string {
  switch (r) {
    case 'unsupported':
      return 'no es un vídeo ni una foto compatible';
    case 'empty':
      return 'no contiene imagen que se pueda leer';
    case 'too-long':
      return `dura más de ${LIMITS.videoSeconds / 60} minutos`;
    case 'duplicate':
      return 'ya está en el proyecto';
    case 'too-many':
      return `el proyecto admite ${LIMITS.files} archivos como máximo`;
  }
}
