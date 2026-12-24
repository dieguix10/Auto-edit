export interface Photo {
  file: Blob;
  width: number;
  height: number;
  takenAt: number | null;
}

/** En iPhone el sistema ya entrega la foto abierta y medida. */
export async function readPhoto(_file: Blob): Promise<Photo | null> {
  return null;
}
