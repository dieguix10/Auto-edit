import { useCopies } from '@/data/copies';
import { Notice } from '@/ui/Notice';

/** Avisa a tiempo: sin copia, al cerrar la app el proyecto se queda sin sus archivos. */
export function CopyNotice() {
  const failed = useCopies((s) => s.failed);
  if (!failed) return null;
  return <Notice>No se ha podido guardar una copia de tus archivos: falta espacio o estás en modo privado. Termina y exporta antes de cerrar la app, porque después no se podrán abrir.</Notice>;
}
