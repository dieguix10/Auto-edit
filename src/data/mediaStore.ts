import { Directory, File, Paths } from 'expo-file-system';
import { Asset, requestPermissionsAsync } from 'expo-media-library';

import { createId } from '@/core/id';

import type { SaveResult } from './saveResult';

/**
 * Archivos propios de la app en el iPhone.
 * Se guarda la ruta relativa: iOS cambia la carpeta contenedora al actualizar la app.
 */
const root = () => {
  const dir = new Directory(Paths.document, 'media');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
};

const extensionOf = (name: string) => /\.[a-z0-9]{2,5}$/i.exec(name)?.[0].toLowerCase() ?? '';

/** Copia un archivo al almacén y devuelve su referencia. */
export async function importFile(source: { uri: string; name: string; file?: Blob }): Promise<{ ref: string; size: number }> {
  const ref = `${createId('m')}${extensionOf(source.name) || extensionOf(source.uri)}`;
  const target = new File(root(), ref);
  await new File(source.uri).copy(target);
  return { ref, size: target.size ?? 0 };
}

export async function resolveUri(ref: string): Promise<string | null> {
  const file = new File(root(), ref);
  return file.exists ? file.uri : null;
}

export async function deleteFile(ref: string): Promise<void> {
  const file = new File(root(), ref);
  if (file.exists) file.delete();
}

export async function listRefs(): Promise<string[]> {
  return root()
    .list()
    .map((entry) => entry.name);
}

/** Borra el temporal que deja el motor una vez copiado al almacén. */
export function discardTemporary(uri: string): void {
  const file = new File(uri);
  if (file.exists) file.delete();
}

/** Guarda un vídeo exportado en Fotos. */
export async function saveToDevice(ref: string, _fileName?: string): Promise<SaveResult> {
  const uri = await resolveUri(ref);
  if (!uri) throw new Error('El vídeo exportado ya no está disponible.');
  const permission = await requestPermissionsAsync(true);
  if (!permission.granted) {
    throw new Error('AutoCut no tiene permiso para guardar en Fotos. Puedes dárselo en los Ajustes del iPhone.');
  }
  await Asset.create(uri);
  return 'photos';
}

export const saveLabel = 'Guardar en Fotos';
