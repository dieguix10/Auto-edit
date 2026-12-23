/** Solo web: relaciona cada blob: URI con su Blob para leerlo sin pasar por la red. */
const blobs = new Map<string, Blob>();

export function registerBlob(blob: Blob): string {
  const uri = URL.createObjectURL(blob);
  blobs.set(uri, blob);
  return uri;
}

export function blobForUri(uri: string): Blob | null {
  return blobs.get(uri) ?? null;
}

export function releaseBlob(uri: string): void {
  if (blobs.delete(uri)) URL.revokeObjectURL(uri);
}
