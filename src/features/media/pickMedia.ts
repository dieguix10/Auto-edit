import type { ImagePickerAsset } from 'expo-image-picker';

import { note, noteError } from '@/core/diary';
import { createId } from '@/core/id';
import { exifDate } from '@/core/photo';
import type { MediaItem } from '@/core/types';
import { describeRejection, validateCandidate } from '@/core/validation';
import { deleteFile, discardTemporary, importFile, resolveUri } from '@/data/mediaStore';
import { readPhoto } from '@/data/photo';
import { engine } from '@/engine/engine';
import { EngineError, errorMessage, type ProbeResult } from '@/engine/types';

import { openLibrary, type Wanted } from './openLibrary';

export interface ImportReport {
  added: MediaItem[];
  /** Una frase por motivo de rechazo. */
  problems: string[];
  rejected: number;
}

/** Un vídeo que se está convirtiendo porque aquí no se puede leer. */
export interface Adaptation {
  name: string;
  fraction: number;
  skip: () => void;
}

interface Listener {
  onStart: (count: number) => void;
  /** Archivos ya resueltos, se hayan añadido o no. */
  onStep: (done: number) => void;
  onItem: (item: MediaItem) => void;
  onAdapt: (state: Adaptation | null) => void;
}

/** Abre el selector del sistema, valida cada archivo y lo copia al almacén de la app. */
export async function pickMedia(
  want: Wanted,
  existing: MediaItem[],
  { onStart, onStep, onItem, onAdapt }: Listener,
  /** Una elección que ya está en marcha. */
  chosen?: ReturnType<typeof openLibrary>,
): Promise<ImportReport | null> {
  note(`Elegir ${want}`);
  const assets = await (chosen ?? openLibrary(want));
  note(assets ? `Llegan ${assets.length}: ${assets.map((a) => a.file?.type || a.type || 'sin tipo').join(', ')}` : 'No llega ningún archivo');
  if (!assets) return null;

  onStart(assets.length);
  const added: MediaItem[] = [];
  const failed = new Map<string, string[]>();
  for (const [index, asset] of assets.entries()) {
    const name = asset.fileName ?? `Archivo ${index + 1}`;
    try {
      const item = await importAsset(asset, name, [...existing, ...added], onAdapt);
      added.push(item);
      onItem(item);
    } catch (error) {
      const reason = errorMessage(error);
      noteError('No se añade', error);
      failed.set(reason, [...(failed.get(reason) ?? []), name]);
    }
    onStep(index + 1);
  }
  const problems = [...failed].map(([reason, names]) => `${names.length > 2 ? `${names[0]} y ${names.length - 1} más` : names.join(' y ')}: ${reason}`);
  return { added, problems, rejected: assets.length - added.length };
}

async function importAsset(asset: ImagePickerAsset, name: string, existing: MediaItem[], onAdapt: Listener['onAdapt']): Promise<MediaItem> {
  const kind = asset.type === 'video' ? 'video' : asset.type === 'image' || asset.type === 'livePhoto' ? 'photo' : null;
  const size = asset.fileSize ?? 0;
  const early = validateCandidate({ name, kind, size, duration: null }, existing);
  if (early || !kind) throw new Error(describeRejection(early ?? 'unsupported'));

  const photo = kind === 'photo' && asset.file ? await readPhoto(asset.file) : null;
  if (kind === 'photo' && !photo && !(asset.width > 0)) throw new Error('no se ha podido abrir la foto');
  const file = photo?.file ?? asset.file;
  let stored = await importFile({ uri: asset.uri, name, ...(file ? { file } : null) });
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
      // Si no se entiende ni la cabecera, quizá el móvil sí sepa reproducirlo: se intenta convertir antes de rendirse.
      let info = await engine.probe(uri).catch((error) => {
        if (!engine.adapt) throw error;
        return error as Error;
      });
      if (!(info instanceof Error)) {
        note(`Vídeo: ${info.detail ?? info.codec}, ${info.duration.toFixed(1)} s, ${Math.round(size / 1e6)} MB, sonido ${info.hasAudio}, ${info.fps ?? '?'} fps, se lee ${info.playable}`);
        const long = validateCandidate({ name, kind, size: 0, duration: info.duration }, []);
        if (long) throw new Error(describeRejection(long));
      }
      if ((info instanceof Error || !info.playable) && engine.adapt) {
        const { capturedAt, log, logCast } = info instanceof Error ? { capturedAt: null, log: false, logCast: 0 } : info;
        const copy = await convert(uri, name, info, onAdapt);
        await deleteFile(stored.ref);
        stored = await importFile({ uri: copy, name });
        discardTemporary(copy);
        item.ref = stored.ref;
        item.size = stored.size;
        if (size) item.originalSize = size;
        info = { ...(await engine.probe((await resolveUri(stored.ref))!)), capturedAt, log, logCast };
      }
      if (info instanceof Error) throw info;
      if (!info.playable && engine.canAnalyze) {
        throw new Error(`este navegador no lee su formato (${info.detail ?? info.codec ?? 'desconocido'})`);
      }
      item.duration = info.duration;
      item.width = info.width;
      item.height = info.height;
      item.hasAudio = info.hasAudio;
      if (info.fps) item.fps = info.fps;
      // Solo se anota si el archivo lo dice: que no lo diga no significa que no lo sea.
      if (info.log) Object.assign(item, { log: true, ...(info.logCast ? { logCast: info.logCast } : null) });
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

async function convert(uri: string, name: string, info: ProbeResult | Error, onAdapt: Listener['onAdapt']): Promise<string> {
  const task = new AbortController();
  const show = (fraction: number) => onAdapt({ name, fraction, skip: () => task.abort() });
  show(0);
  try {
    return await engine.adapt!(uri, { signal: task.signal, onProgress: show });
  } catch (error) {
    if (task.signal.aborted || (error instanceof EngineError && error.code === 'cancelled')) throw new Error('has saltado su conversión');
    if (info instanceof Error) throw info;
    throw new Error(`no se puede leer ni convertir aquí (${info.detail ?? info.codec ?? 'formato desconocido'}; ${errorMessage(error)})`);
  } finally {
    onAdapt(null);
  }
}
