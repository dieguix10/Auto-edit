import { resolveGrade, type Lut } from '@/core/color';
import { aspectOf } from '@/core/output';
import type { Shot } from '@/core/scene';
import { duckCurve } from '@/core/sound';
import { clipEdges, speedOf } from '@/core/timeline';
import type { Clip, EditSettings, MediaItem } from '@/core/types';
import type { Montage } from '@/engine/types';

export interface Sources {
  resolveUri: (ref: string) => Promise<string | null>;
  /** Dirección de una pista incluida, o null si esta plataforma no la tiene. */
  trackUri: (id: string) => string | null;
  loadLut: (ref: string) => Promise<Lut | null>;
}

/**
 * Reúne clips, ajustes y archivos en un montaje listo para dibujar.
 * Un archivo que falta queda con `uri` vacía: la vista previa lo enseña en negro y la exportación avisa.
 */
export async function composeMontage(clips: Clip[], media: MediaItem[], settings: EditSettings, sources: Sources): Promise<Montage> {
  const { music, color } = settings;
  const [uris, musicUri, table] = await Promise.all([
    Promise.all(media.map(async (m) => [m.id, await sources.resolveUri(m.ref)] as const)).then((pairs) => new Map(pairs)),
    music?.ref ? sources.resolveUri(music.ref) : music?.track ? sources.trackUri(music.track) : null,
    color.lut ? sources.loadLut(color.lut.ref).catch(() => null) : null,
  ]);
  const byId = new Map(media.map((m) => [m.id, m]));
  const edges = clipEdges(clips, settings.transition, settings.transitions);
  const shots = clips.map((clip, i): Shot => {
    const item = byId.get(clip.mediaId);
    return {
      kind: item?.kind ?? 'video',
      uri: uris.get(clip.mediaId) ?? '',
      start: clip.start,
      duration: clip.duration,
      speed: item?.kind === 'photo' ? 1 : speedOf(clip),
      volume: (clip.volume ?? 1) * settings.sourceVolume,
      aspect: item && item.width > 0 && item.height > 0 ? item.width / item.height : 16 / 9,
      framing: clip.framing ?? null,
      text: clip.text?.trim() || null,
      in: edges[i].in,
      out: edges[i].out,
    };
  });
  return {
    aspect: aspectOf(settings.format),
    shots,
    transition: settings.transition,
    title: settings.title?.text.trim() ? settings.title : null,
    grade: resolveGrade(color),
    lut: table ? { table, amount: color.amount } : null,
    music: music && musicUri ? { uri: musicUri, start: music.start, duration: music.duration, volume: music.volume } : null,
    duck:
      music && settings.duck
        ? duckCurve(shots.map((s, i) => ({ ...s, profile: byId.get(clips[i].mediaId)?.sound })))
        : null,
  };
}
