import type { ImagePickerAsset } from 'expo-image-picker';

import { createId } from '@/core/id';
import { exifDate } from '@/core/photo';
import type { MediaItem } from '@/core/types';
import { describeRejection, validateCandidate } from '@/core/validation';
import { deleteFile, importFile, resolveUri } from '@/data/mediaStore';
import { readPhoto } from '@/data/photo';
import { engine } from '@/engine/engine';
import { errorMessage } from '@/engine/types';

import { openLibrary, type Wanted } from './openLibrary';

export interface ImportReport {
  added: MediaItem[];
  /** Una frase por motivo de rechazo. */
  problems: string[];
  rejected: number;
}

/** Abre el selector del sistema, valida cada archivo y lo copia al almacén de la app. */
export async function pickMedia(
  want: Wanted,
  existing: MediaItem[],
  onStart: (count: number) => void,
  onItem: (item: MediaItem) => void,
): Promise<ImportReport | null> {
  const assets = await openLibrary(want);
  if (!assets) return null;

  onStart(assets.length);
  const added: MediaItem[] = [];
  const failed = new Map<string, string[]>();
  for (const [index, asset] of assets.entries()) {
    const name = asset.fileName ?? `Archivo ${index + 1}`;
    try {
      const item = await importAsset(asset, name, [...existing, ...added]);
      added.push(item);
      onItem(item);
    } catch (error) {
      const reason = errorMessage(error);
      failed.set(reason, [...(failed.get(reason) ?? []), name]);
    }
  }
  const problems = [...failed].map(([reason, names]) => `${names.length > 2 ? `${names[0]} y ${names.length - 1} más` : names.join(' y ')}: ${reason}`);
  return { added, problems, rejected: assets.length - added.length };
}

async function importAsset(asset: ImagePickerAsset, name: string, existing: MediaItem[]): Promise<MediaItem> {
  const kind = asset.type === 'video' ? 'video' : asset.type === 'image' || asset.type === 'livePhoto' ? 'photo' : null;
  const size = asset.fileSize ?? 0;
  const early = validateCandidate({ name, kind, size, duration: null }, existing);
  if (early || !kind) throw new Error(describeRejection(early ?? 'unsupported'));

  const photo = kind === 'photo' && asset.file ? await readPhoto(asset.file) : null;
  if (kind === 'photo' && !photo && !(asset.width > 0)) throw new Error('no se ha podido abrir la foto');
  const file = photo?.file ?? asset.file;
  const stored = await importFile({ uri: asset.uri, name, ...(file ? { file } : null) });
  try {
    const item: MediaItem = {
      id: createId('m'),
      kind,
      ref: stored.ref,
      name,
      width: photo?.width ?? asset.width,
      height: photo?.height ?? asset.height,
      duration: kind === 'video' ? (asset.duration ?? 0) / 1000 : 0,
      size: stored.size || size,
      ...(size && stored.size !== size ? { originalSize: size } : null),
      hasAudio: kind === 'photo' ? false : null,
      capturedAt: photo?.takenAt ?? exifDate(asset.exif?.DateTimeOriginal ?? asset.exif?.DateTime) ?? asset.file?.lastModified ?? null,
      samples: null,
    };
    if (kind === 'video' && (engine.canAnalyze || !asset.duration)) {
      const uri = await resolveUri(stored.ref);
      if (!uri) throw new Error('no se ha podido copiar');
      const info = await engine.probe(uri);
      if (!info.playable && engine.canAnalyze) {
        throw new Error(
          info.codec === 'hevc'
            ? 'este navegador no lee HEVC, el formato habitual del iPhone. Prueba con H.264.'
            : 'este dispositivo no puede leer el códec del vídeo',
        );
      }
      item.duration = info.duration;
      item.width = info.width;
      item.height = info.height;
      item.hasAudio = info.hasAudio;
      item.capturedAt = info.capturedAt ?? item.capturedAt;
    }
    const late = validateCandidate({ name, kind, size: 0, duration: kind === 'video' ? item.duration : null }, []);
    if (late) throw new Error(describeRejection(late));
    return item;
  } catch (error) {
    await deleteFile(stored.ref);
    throw error;
  }
}
