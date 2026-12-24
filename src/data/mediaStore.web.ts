import { noteError } from '@/core/diary';
import { createId } from '@/core/id';

import { blobForUri, registerBlob, releaseBlob } from './blobRegistry';
import { useCopies } from './copies';
import { canShareVideo, saveFile } from './saveFile.web';
import type { SaveResult } from './saveResult';

/** Versión web del almacén: los archivos viven en IndexedDB, dentro de este navegador. */
const DB = 'autocut-media';
const STORE = 'files';

/** Copia en memoria: evita releer el disco y mantiene la app usable si IndexedDB no está permitido. */
const session = new Map<string, Blob>();
const uris = new Map<string, string>();

let opening: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function importFile(source: { uri: string; name: string; file?: Blob }): Promise<{ ref: string; size: number }> {
  const blob = source.file ?? blobForUri(source.uri) ?? (await (await fetch(source.uri)).blob());
  const ref = createId('m');
  session.set(ref, blob);
  // Pide al navegador que no borre los proyectos para hacer sitio. Puede negarse.
  void navigator.storage?.persist?.().catch(() => false);
  // La copia sigue por detrás: con un vídeo largo tarda, y mientras tanto ya se puede usar el original.
  // Sin espacio o en modo privado, el archivo dura lo que dure la pestaña.
  void run('readwrite', (store) => store.put(blob, ref)).catch((error) => {
    noteError('Copia sin guardar', error ?? new Error('el navegador no la admite'));
    useCopies.setState({ failed: true });
  });
  return { ref, size: blob.size };
}

export async function resolveUri(ref: string): Promise<string | null> {
  const known = uris.get(ref);
  if (known) return known;
  let blob = session.get(ref) ?? null;
  if (!blob) {
    try {
      blob = (await run<Blob | undefined>('readonly', (store) => store.get(ref))) ?? null;
    } catch {
      blob = null;
    }
  }
  if (!blob) return null;
  session.set(ref, blob);
  const again = uris.get(ref);
  if (again) return again;
  const uri = registerBlob(blob);
  uris.set(ref, uri);
  return uri;
}

export async function deleteFile(ref: string): Promise<void> {
  const uri = uris.get(ref);
  if (uri) releaseBlob(uri);
  uris.delete(ref);
  session.delete(ref);
  try {
    await run('readwrite', (store) => store.delete(ref));
  } catch {
    // Si no se pudo abrir el almacén, tampoco se llegó a guardar.
  }
}

export async function listRefs(): Promise<string[]> {
  return (await run('readonly', (store) => store.getAllKeys())).map(String);
}

export function discardTemporary(uri: string): void {
  releaseBlob(uri);
}

export async function saveToDevice(ref: string, fileName = 'autocut.mp4'): Promise<SaveResult> {
  const uri = await resolveUri(ref);
  const blob = uri && blobForUri(uri);
  if (!blob) throw new Error('El vídeo exportado ya no está disponible.');
  return saveFile(blob.type === 'video/mp4' ? blob : new Blob([blob], { type: 'video/mp4' }), fileName);
}

export const saveLabel = canShareVideo ? 'Guardar' : 'Descargar';
