import { useState } from 'react';

import type { PhotoLook } from '@/core/photo/types';
import { usePhotos } from '@/data/photos';
import type { FirstStep } from '@/features/photo/first';
import { developAuto, renderCover } from '@/features/photo/render';
import { useAddPhotos } from '@/features/photo/useAddPhotos';
import { router } from '@/ui/nav';

/** Elige fotos y las abre con el aspecto o la herramienta que se tocó en la portada. */
export function useStartPhotos() {
  const { add, busy, error, route } = useAddPhotos();
  const [applying, setApplying] = useState<string | null>(null);

  const start = async ({ look, step, files }: { look?: PhotoLook; step?: FirstStep; /** Soltadas en la ventana. */ files?: File[] }) => {
    const added = await add(files);
    const { setEdit, setCover } = usePhotos.getState();
    if (look) for (const p of added) setEdit(p.id, { ...p.edit, look });
    const next = route(added);
    if (!next) return;
    if (next !== '/photos') return router.push(step ? `/photo/${added[0].id}?first=${step}` : next);
    // Con varias, las miniaturas tienen que salir ya cambiadas: ninguna se abre en pantalla.
    if (look || step === 'auto') {
      try {
        for (const [i, p] of added.entries()) {
          setApplying(`Revelando ${i + 1} de ${added.length}…`);
          if (step === 'auto') setEdit(p.id, await developAuto(p));
          const cover = await renderCover(usePhotos.getState().photos[p.id]);
          if (cover) await setCover(p.id, cover);
        }
      } catch (e) {
        // La foto está añadida y se puede abrir; solo le falta la miniatura nueva.
        console.warn('Miniatura sin revelar', e);
      } finally {
        setApplying(null);
      }
    }
    router.push(next);
  };

  return { start, error, busy: applying ?? (busy ? `Abriendo ${Math.min(busy.done + 1, busy.total)} de ${busy.total}…` : null) };
}
