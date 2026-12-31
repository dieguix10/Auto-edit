import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { create } from 'zustand';

import { useEvent } from './useEvent';

interface Taker {
  take: (files: File[]) => void;
  hint: string;
}
let taker: Taker | null = null;

const useOver = create<{ hint: string | null }>(() => ({ hint: null }));
/** Lo que se enseña mientras hay archivos en el aire. */
export const useDropHint = () => useOver((s) => s.hint);

const carries = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
const busy = () => !!document.querySelector('[aria-modal=true]');

let gone: ReturnType<typeof setTimeout> | undefined;
window.addEventListener('dragover', (e) => {
  if (!carries(e)) return;
  // Siempre: si no, el navegador abriría el archivo y cerraría la app.
  e.preventDefault();
  const now = busy() ? null : taker;
  e.dataTransfer!.dropEffect = now ? 'copy' : 'none';
  useOver.setState({ hint: now?.hint ?? null });
  // Salir de la ventana no siempre avisa; dejar de recibir esto, sí.
  clearTimeout(gone);
  gone = setTimeout(() => useOver.setState({ hint: null }), 180);
});
window.addEventListener('drop', (e) => {
  if (!carries(e)) return;
  e.preventDefault();
  clearTimeout(gone);
  useOver.setState({ hint: null });
  const files = Array.from(e.dataTransfer!.files);
  if (files.length > 0 && !busy()) taker?.take(files);
});
window.addEventListener('paste', (e) => {
  const files = Array.from(e.clipboardData?.files ?? []);
  if (files.length === 0 || busy()) return;
  e.preventDefault();
  taker?.take(files);
});

/** Archivos que se sueltan o se pegan en la pantalla que se está viendo. */
export function useDrop(take: ((files: File[]) => void) | null, hint = 'Suelta aquí tus vídeos y fotos'): void {
  const receive = useEvent((files: File[]) => take?.(files));
  const active = take != null;
  useFocusEffect(
    useCallback(() => {
      if (!active) return;
      const mine = { take: receive, hint };
      taker = mine;
      return () => {
        if (taker === mine) taker = null;
      };
    }, [active, receive, hint]),
  );
}
