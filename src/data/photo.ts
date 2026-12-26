export interface Photo {
  file: Blob;
  width: number;
  height: number;
  takenAt: number | null;
  /** Copia pequeña para las listas. */
  cover?: Blob;
}

/** En iPhone el sistema ya entrega la foto abierta y medida. */
export async function readPhoto(_file: Blob): Promise<Photo | null> {
  return null;
}

export async function readStudioPhoto(_file: Blob): Promise<Photo> {
  throw new Error('El estudio de fotos solo está en la versión web.');
}
