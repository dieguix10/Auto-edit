import type { PhotoDoc } from '@/data/photos';
import { resolveUri } from '@/data/mediaStore';
import { photoStudio } from '@/engine/photo';
import type { PhotoLab, SaveOptions } from '@/engine/photoTypes';

export type PhotoSize = 'full' | '2048' | '1080';
export interface PhotoOutput {
  size: PhotoSize;
  format: 'jpeg' | 'png';
}

export const saveOptions = ({ size, format }: PhotoOutput, takenAt: number | null, onProgress?: (f: number) => void): SaveOptions => ({
  longest: size === 'full' ? null : Number(size),
  type: `image/${format}`,
  quality: 0.94,
  takenAt,
  onProgress,
});

export const fileName = (doc: PhotoDoc, format: PhotoOutput['format']) => `${doc.name.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Foto'} AutoCut.${format === 'png' ? 'png' : 'jpg'}`;

/** Abre una foto que no está en pantalla, hace lo que haga falta y la cierra. */
async function withLab<T>(doc: PhotoDoc, work: (lab: PhotoLab) => Promise<T>): Promise<T> {
  const uri = await resolveUri(doc.ref);
  if (!uri) throw new Error(`Falta el archivo de «${doc.name}».`);
  const lab = await photoStudio.open(uri, document.createElement('canvas'));
  try {
    return await work(lab);
  } finally {
    lab.dispose();
  }
}

export const renderPhoto = (doc: PhotoDoc, output: PhotoOutput) => withLab(doc, (lab) => lab.save(doc.edit, saveOptions(output, doc.takenAt)));
export const renderCover = (doc: PhotoDoc) => withLab(doc, (lab) => lab.cover(doc.edit));
export const developAuto = (doc: PhotoDoc) => withLab(doc, async (lab) => ({ ...doc.edit, tone: lab.auto(doc.edit) }));
