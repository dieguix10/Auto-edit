import { useCallback, useRef, useState } from 'react';

import type { PhotoEdit } from '@/core/photo/types';
import { usePhotos } from '@/data/photos';

const LIMIT = 60;

/** Edición de una foto con deshacer y rehacer. El historial dura lo que dure la pantalla. */
export function usePhotoEdit(id: string) {
  const edit = usePhotos((s) => s.photos[id].edit);
  const past = useRef<PhotoEdit[]>([]);
  const future = useRef<PhotoEdit[]>([]);
  const [can, setCan] = useState({ undo: false, redo: false });
  const now = useCallback(() => usePhotos.getState().photos[id].edit, [id]);
  const put = useCallback((next: PhotoEdit) => usePhotos.getState().setEdit(id, next), [id]);
  const refresh = () => setCan({ undo: past.current.length > 0, redo: future.current.length > 0 });

  /** Punto al que volver: se llama una vez al empezar un gesto. */
  const begin = useCallback(() => {
    const at = now();
    // Tocar un control sin moverlo no es un cambio.
    if (past.current.at(-1) !== at) past.current = [...past.current.slice(-LIMIT + 1), at];
    future.current = [];
    refresh();
  }, [now]);
  /** Cambio dentro de un gesto que ya tiene su punto de retorno. */
  const drag = useCallback((change: (e: PhotoEdit) => PhotoEdit) => put(change(now())), [now, put]);
  const set = useCallback(
    (change: (e: PhotoEdit) => PhotoEdit) => {
      const next = change(now());
      if (next === now()) return;
      begin();
      put(next);
    },
    [begin, now, put],
  );
  const step = (from: { current: PhotoEdit[] }, to: { current: PhotoEdit[] }) => {
    const at = now();
    let target = from.current.pop();
    // Puntos guardados por gestos que no llegaron a cambiar nada.
    while (target === at) target = from.current.pop();
    if (target) {
      to.current.push(at);
      put(target);
    }
    refresh();
  };
  return { edit, begin, drag, set, undo: () => step(past, future), redo: () => step(future, past), canUndo: can.undo, canRedo: can.redo };
}

export type EditActions = Pick<ReturnType<typeof usePhotoEdit>, 'edit' | 'begin' | 'drag' | 'set'>;
