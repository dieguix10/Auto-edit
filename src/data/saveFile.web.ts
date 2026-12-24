/**
 * Entrega un archivo al dispositivo. En un móvil, «compartir» es la única vía directa a la galería o a Archivos.
 * Dentro de un marco ajeno el navegador no lo permite, y en un ordenador es mejor descargar.
 */
export async function saveFile(blob: Blob, name: string): Promise<'shared' | 'download' | 'cancelled'> {
  const files = [new File([blob], name, { type: blob.type })];
  if (sharing && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      return 'shared';
    } catch (error) {
      if ((error as DOMException).name === 'AbortError') return 'cancelled';
      // Cualquier otro rechazo: queda la descarga normal.
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // El navegador necesita la dirección un momento más para empezar la descarga.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return 'download';
}

const sharing = window.self === window.top && window.matchMedia('(pointer: coarse)').matches;
/** Si guardar abre el menú de compartir en vez de descargar. */
export const canShareVideo = sharing && !!navigator.canShare?.({ files: [new File([''], 'autocut.mp4', { type: 'video/mp4' })] });
