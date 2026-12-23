import type { ImagePickerAsset } from 'expo-image-picker';

import { createId } from '@/core/id';
import type { MediaItem } from '@/core/types';
import { describeRejection, validateCandidate } from '@/core/validation';
import { deleteFile, importFile, resolveUri } from '@/data/mediaStore';
import { engine } from '@/engine/engine';
import { errorMessage } from '@/engine/types';

import { openLibrary } from './openLibrary';

export interface ImportReport {
  added: MediaItem[];
  /** Una frase por archivo rechazado. */
  problems: string[];
}

/** Abre el selector del sistema, valida cada archivo y lo copia al almacén de la app. */
export async function pickMedia(
  existing: MediaItem[],
  onStart: (count: number) => void,
  onItem: (item: MediaItem) => void,
): Promise<ImportReport | null> {
  const assets = await openLibrary();
  if (!assets) return null;

  onStart(assets.length);
  const added: MediaItem[] = [];
  const problems: string[] = [];
  for (const [index, asset] of assets.entries()) {
    const name = asset.fileName ?? `Archivo ${index + 1}`;
    try {
      const item = await importAsset(asset, name, [...existing, ...added]);
      added.push(item);
      onItem(item);
    } catch (error) {
      problems.push(`${name}: ${errorMessage(error)}`);
    }
  }
  return { added, problems };
}

async function importAsset(asset: ImagePickerAsset, name: string, existing: MediaItem[]): Promise<MediaItem> {
  const kind = asset.type === 'video' ? 'video' : asset.type === 'image' || asset.type === 'livePhoto' ? 'photo' : null;
  const size = asset.fileSize ?? 0;
  if (kind === 'photo' && !(asset.width > 0)) throw new Error('no se ha podido abrir la foto');
  const early = validateCandidate({ name, kind, size, duration: null }, existing);
  if (early || !kind) throw new Error(describeRejection(early ?? 'unsupported'));

  const stored = await importFile({ uri: asset.uri, name, ...(asset.file ? { file: asset.file } : null) });
  try {
    const item: MediaItem = {
      id: createId('m'),
      kind,
      ref: stored.ref,
      name,
      width: asset.width,
      height: asset.height,
      duration: kind === 'video' ? (asset.duration ?? 0) / 1000 : 0,
      size: stored.size || size,
      hasAudio: kind === 'photo' ? false : null,
      capturedAt: exifDate(asset.exif) ?? asset.file?.lastModified ?? null,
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

/** EXIF usa «2026:12:23 17:05:00», sin zona horaria. */
function exifDate(exif: Record<string, unknown> | null | undefined): number | null {
  const raw = exif?.DateTimeOriginal ?? exif?.DateTime;
  const m = typeof raw === 'string' ? /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(raw) : null;
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number);
  return new Date(y, mo - 1, d, h, mi, s).getTime();
}
