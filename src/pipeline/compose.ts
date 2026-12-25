import { captionLines, lineLetters } from '@/core/captions';
import { resolveGrade, type Lut } from '@/core/color';
import { logMark, logMedia, logRef, logStage } from '@/core/log';
import { matchGains } from '@/core/match';
import { beatTimes } from '@/core/music';
import { aspectOf } from '@/core/output';
import type { Shot } from '@/core/scene';
import { duckCurve } from '@/core/sound';
import { placeSounds } from '@/core/soundscape';
import { clipEdges, clipOffsets, speedOf } from '@/core/timeline';
import { transitionsOf } from '@/core/transitions';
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
  const { music, color, design, overlays, captions } = settings;
  const pictures = overlays.flatMap((o) => (o.kind === 'image' && o.ref ? [o.ref] : []));
  const logFile = logRef(color.log);
  const [uris, musicUri, table, logTable, images, voice] = await Promise.all([
    Promise.all(media.map(async (m) => [m.id, await sources.resolveUri(m.ref)] as const)).then((pairs) => new Map(pairs)),
    music?.ref ? sources.resolveUri(music.ref) : music?.track ? sources.trackUri(music.track) : null,
    color.lut ? sources.loadLut(color.lut.ref).catch(() => null) : null,
    logFile ? sources.loadLut(logFile).catch(() => null) : null,
    Promise.all(pictures.map(async (ref) => [ref, await sources.resolveUri(ref)] as const)).then((pairs) => Object.fromEntries(pairs)),
    Promise.all(settings.voice.map(async ({ ref, start, duration, volume }) => ({ uri: await sources.resolveUri(ref), start, duration, volume }))),
  ]);
  const byId = new Map(media.map((m) => [m.id, m]));
  const edges = clipEdges(clips, transitionsOf(clips, settings), settings.transitions);
  const inLog = color.log ? logMedia(media) : new Set<string>();
  const gains = matchGains(clips, media, color.match, inLog);
  const shots = clips.map((clip, i): Shot => {
    const item = byId.get(clip.mediaId);
    const photo = item?.kind === 'photo';
    return {
      kind: item?.kind ?? 'video',
      uri: uris.get(clip.mediaId) ?? '',
      start: clip.start,
      duration: clip.duration,
      speed: photo ? 1 : speedOf(clip),
      ramp: photo ? null : (clip.ramp ?? null),
      volume: (clip.volume ?? 1) * settings.sourceVolume,
      aspect: item && item.width > 0 && item.height > 0 ? item.width / item.height : 16 / 9,
      framing: clip.framing ?? null,
      text: clip.text?.trim() || null,
      effect: clip.effect ?? null,
      gain: gains[i],
      log: item && inLog.has(item.id) ? logMark(item) : 0,
      date: item?.capturedAt ?? null,
      ...edges[i],
    };
  });
  const title = settings.title?.text.trim() ? settings.title : null;
  const beats = beatTimes(music, 8);
  return {
    aspect: aspectOf(settings.format),
    shots,
    fit: settings.fit,
    effects: settings.effects,
    beat: music?.bpm ? { first: beats[0] ?? 0, step: 60 / music.bpm } : null,
    title,
    captions: captions && { style: captions, lines: captionLines(clips, media, lineLetters(aspectOf(settings.format), captions.size, captions.look)) },
    overlays,
    images,
    grade: resolveGrade(color),
    lut: table ? { table, amount: color.amount } : null,
    log: logStage(color, shots.map((s) => s.log ?? 0), logTable),
    music: music && musicUri ? { uri: musicUri, start: music.start, duration: music.duration, volume: music.volume } : null,
    duck: music && settings.duck ? duckCurve(shots.map((s, i) => ({ ...s, profile: byId.get(clips[i].mediaId)?.sound }))) : null,
    cues: placeSounds({ clips, offsets: clipOffsets(clips), edges, design, hasTitle: title != null }),
    cueLevel: design.level,
    ambience: design.ambience && design.ambienceLevel > 0 ? { id: design.ambience, volume: design.ambienceLevel } : null,
    voice: voice.flatMap(({ uri, ...take }) => (uri ? [{ ...take, uri }] : [])),
  };
}
