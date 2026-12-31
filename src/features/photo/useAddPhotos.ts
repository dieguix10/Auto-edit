import { useState } from 'react';
import { create } from 'zustand';

import { noteError } from '@/core/diary';
import { LIMITS } from '@/core/validation';
import { importFile } from '@/data/mediaStore';
import { readStudioPhoto } from '@/data/photo';
import { type PhotoDoc, usePhotos } from '@/data/photos';
import { errorMessage } from '@/engine/types';
import { describe, openLibrary } from '@/features/media/openLibrary';

/** Compartido: las fotos se eligen en la portada, pero el aviso hay que leerlo en la pantalla que se abre después. */
const useProblem = create<{ error: string | null }>(() => ({ error: null }));
export const clearPhotoProblem = () => useProblem.setState({ error: null });

/** Elige fotos del dispositivo y las abre una a una: varias a la vez no caben en la memoria de un móvil. */
export function useAddPhotos() {
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const error = useProblem((s) => s.error);

  /** Con `files`, las que se han soltado en la ventana; sin ellas se abre la galería. */
  const add = async (files?: File[]): Promise<PhotoDoc[]> => {
    clearPhotoProblem();
    const assets = (await (files ? describe(files) : openLibrary('photos')))?.slice(0, LIMITS.files);
    if (!assets) return [];
    const added: PhotoDoc[] = [];
    const problems = new Set<string>();
    setBusy({ done: 0, total: assets.length });
    for (const [i, asset] of assets.entries()) {
      try {
        if (!asset.file) throw new Error('no se ha podido abrir la foto');
        const photo = await readStudioPhoto(asset.file);
        const name = (asset.fileName ?? `Foto ${i + 1}`).replace(/\.\w{3,5}$/, '');
        const { ref, size } = await importFile({ uri: '', name, file: photo.file });
        const cover = photo.cover ? (await importFile({ uri: '', name: 'miniatura.jpg', file: photo.cover })).ref : null;
        added.push(usePhotos.getState().add({ name, ref, cover, size, width: photo.width, height: photo.height, takenAt: photo.takenAt ?? asset.file.lastModified ?? null }));
      } catch (e) {
        noteError('Foto sin abrir', e);
        problems.add(errorMessage(e));
      }
      setBusy({ done: i + 1, total: assets.length });
    }
    setBusy(null);
    const lost = assets.length - added.length;
    if (lost > 0) useProblem.setState({ error: `${lost === 1 ? 'No se ha añadido una foto' : `No se han añadido ${lost} fotos`}: ${[...problems].join('; ')}.` });
    return added;
  };
  /** Dónde seguir: a la foto si hay una; a la biblioteca si hay varias o alguna ha fallado. */
  const route = (added: PhotoDoc[]) => (added.length === 0 ? null : added.length === 1 && !useProblem.getState().error ? (`/photo/${added[0].id}` as const) : ('/photos' as const));
  return { add, busy, error, route };
}
