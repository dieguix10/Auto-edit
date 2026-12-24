import { ANALYSIS_VERSION } from '@/core/analysis';
import { clock, plural } from '@/core/format';
import { planMontage } from '@/core/planner';
import { suggestStyle } from '@/core/story';
import { changeStyle, STYLES } from '@/core/styles';
import type { Taste } from '@/core/taste';
import { totalDuration } from '@/core/timeline';
import { pendingSpeech } from '@/core/captions';
import type { Clip, EditSettings, MediaItem, SubjectKind } from '@/core/types';
import { EngineError, errorMessage, throwIfCancelled, type VideoEngine } from '@/engine/types';

import { transcribeMedia } from './transcribe';

export type StageId = 'check' | 'analyze' | 'select' | 'listen' | 'assemble';
export type StageStatus = 'waiting' | 'running' | 'done' | 'skipped';

export interface Stage {
  id: StageId;
  title: string;
  status: StageStatus;
  detail: string | null;
  /** 0 a 1 mientras se ejecuta. */
  progress: number;
}

export interface AutoEditResult {
  media: MediaItem[];
  timeline: Clip[];
  /** Los mismos que entraron, salvo que el estilo lo haya elegido AutoCut. */
  settings: EditSettings;
}

interface Input {
  media: MediaItem[];
  settings: EditSettings;
  /** Lo aprendido de montajes anteriores. */
  taste?: Taste | null;
  engine: Pick<VideoEngine, 'analyze' | 'canAnalyze' | 'speech'>;
  resolveUri: (ref: string) => Promise<string | null>;
  onStages: (stages: Stage[]) => void;
  /** Archivo que se está analizando, para enseñarlo en pantalla. */
  onCurrent?: (media: MediaItem) => void;
  /** Se llama con cada archivo ya medido. */
  onMeasured?: (media: MediaItem) => void;
  signal?: AbortSignal;
}

export const initialStages = (captions = false): Stage[] => [
  { id: 'check', title: 'Comprobar los archivos', status: 'waiting', detail: null, progress: 0 },
  { id: 'analyze', title: 'Mirar y escuchar cada toma', status: 'waiting', detail: null, progress: 0 },
  { id: 'select', title: 'Elegir los mejores tramos', status: 'waiting', detail: null, progress: 0 },
  ...(captions ? [{ id: 'listen' as const, title: 'Escribir lo que se dice', status: 'waiting' as const, detail: null, progress: 0 }] : []),
  { id: 'assemble', title: 'Montar la línea de tiempo', status: 'waiting', detail: null, progress: 0 },
];

/**
 * Edición automática de principio a fin. No conoce la interfaz ni la plataforma.
 * Las etapas reflejan trabajo real: las que son instantáneas pasan al instante.
 */
export async function runAutoEdit(input: Input): Promise<AutoEditResult> {
  const { engine, resolveUri, signal } = input;
  let { settings } = input;
  const listens = settings.captions != null && engine.speech != null;
  let stages = initialStages(listens);
  const set = (id: StageId, patch: Partial<Stage>) => {
    stages = stages.map((s) => (s.id === id ? { ...s, ...patch } : s));
    input.onStages(stages);
  };

  set('check', { status: 'running' });
  const uris = new Map<string, string>();
  for (const item of input.media) {
    throwIfCancelled(signal);
    const uri = await resolveUri(item.ref);
    if (uri) uris.set(item.id, uri);
  }
  const available = input.media.filter((m) => uris.has(m.id));
  if (available.length === 0) {
    throw new EngineError('unreadable', 'Los archivos de este proyecto ya no están en el dispositivo.');
  }
  const footage = available.reduce((sum, m) => sum + m.duration, 0);
  const missing = input.media.length - available.length;
  set('check', {
    status: 'done',
    progress: 1,
    detail: [
      footage > 0 ? `${plural(available.length, 'archivo', 'archivos')}, ${clock(footage)} de vídeo` : plural(available.length, 'foto', 'fotos'),
      missing ? `${missing} no ${missing === 1 ? 'está disponible' : 'están disponibles'}` : null,
    ]
      .filter(Boolean)
      .join(' · '),
  });

  const measured = new Map<string, MediaItem>();
  const wanted = available.filter((m) => m.use !== 'skip');
  const todo = wanted.filter((m) => !m.samples || (m.analysis ?? 1) < ANALYSIS_VERSION);
  if (wanted.length === 0) {
    throw new EngineError('unreadable', 'Has marcado todos los archivos como «No usar».');
  } else if (!engine.canAnalyze) {
    set('analyze', { status: 'skipped', detail: 'No disponible aquí. Se usan tramos repartidos por igual.' });
  } else {
    let failed = 0;
    const weight = (m: MediaItem) => m.duration || 1;
    const seconds = todo.reduce((sum, m) => sum + weight(m), 0) || 1;
    let done = 0;
    for (const [index, item] of todo.entries()) {
      throwIfCancelled(signal);
      input.onCurrent?.(item);
      set('analyze', { status: 'running', detail: `${index + 1} de ${todo.length} · ${item.name}`, progress: done / seconds });
      try {
        const result = await engine.analyze(uris.get(item.id)!, item, {
          signal,
          onProgress: (f) => set('analyze', { progress: (done + f * weight(item)) / seconds }),
        });
        const next: MediaItem = { ...item, ...result, analysis: ANALYSIS_VERSION };
        measured.set(item.id, next);
        input.onMeasured?.(next);
      } catch (error) {
        throwIfCancelled(signal);
        if (error instanceof EngineError && error.code === 'cancelled') throw error;
        failed++;
      }
      done += weight(item);
    }
    const ok = wanted.length - failed;
    set('analyze', {
      status: ok === 0 ? 'skipped' : 'done',
      progress: 1,
      detail:
        ok === 0
          ? 'No se ha podido medir ningún archivo. Se usan tramos repartidos por igual.'
          : [
              todo.length === 0 ? 'Ya estaban medidos' : plural(ok, 'archivo medido', 'archivos medidos'),
              failed ? `${failed} sin medir` : null,
              describeSubjects(wanted.map((m) => measured.get(m.id) ?? m)),
            ]
              .filter(Boolean)
              .join(' · '),
    });
  }

  throwIfCancelled(signal);
  set('select', { status: 'running' });
  let media = input.media.map((m) => measured.get(m.id) ?? m);
  let chosen: string | null = null;
  if (settings.autoStyle) {
    const { style, reason } = suggestStyle(media.filter((m) => uris.has(m.id)));
    settings = { ...changeStyle(settings, style), autoStyle: false };
    chosen = `Estilo ${STYLES[style].name}: ${reason}`;
  }
  const timeline = planMontage(media.filter((m) => uris.has(m.id)), settings, input.taste);
  if (timeline.length === 0) {
    throw new EngineError('unreadable', 'Los clips son demasiado cortos para montar algo con ellos.');
  }
  const sources = new Set(timeline.map((c) => c.mediaId)).size;
  const framed = timeline.filter((c) => c.framing && media.find((m) => m.id === c.mediaId)?.kind === 'video').length;
  set('select', {
    status: 'done',
    progress: 1,
    detail: [
      chosen,
      `${plural(timeline.length, 'plano', 'planos')} de ${plural(sources, 'archivo', 'archivos')}`,
      framed ? `${framed} ${framed === 1 ? 'encuadrado' : 'encuadrados'} hacia el sujeto` : null,
    ]
      .filter(Boolean)
      .join(' · '),
  });

  if (listens) {
    // Solo se escuchan las tomas que han entrado: transcribir es lo más lento de todo.
    const used = new Set(timeline.map((c) => c.mediaId));
    const chosenMedia = media.filter((m) => used.has(m.id));
    set('listen', { status: 'running', detail: pendingSpeech(chosenMedia).length ? 'Preparando el modelo de voz' : null });
    try {
      await transcribeMedia({
        media: chosenMedia,
        speech: engine.speech!,
        resolveUri: async (ref) => uris.get(input.media.find((m) => m.ref === ref)!.id) ?? null,
        signal,
        onProgress: (step, progress) => set('listen', { progress, detail: step === 'download' ? 'Descargando el modelo de voz. Solo pasa una vez' : 'Escuchando' }),
        onDone: (id, result) => {
          media = media.map((m) => (m.id === id ? { ...m, ...result } : m));
        },
      });
      const words = media.reduce((sum, m) => sum + (used.has(m.id) ? (m.speech?.words.length ?? 0) : 0), 0);
      set('listen', { status: 'done', progress: 1, detail: words ? plural(words, 'palabra', 'palabras') : 'No se oye hablar en los planos elegidos' });
    } catch (error) {
      throwIfCancelled(signal);
      // El montaje vale igual sin subtítulos: se pueden pedir después desde el editor.
      set('listen', { status: 'skipped', detail: errorMessage(error) });
    }
  }

  const length = totalDuration(timeline);
  const short = settings.targetDuration != null && length < settings.targetDuration - 0.5;
  set('assemble', {
    status: 'done',
    progress: 1,
    detail: short
      ? `${clock(length)}: no hay material para llegar a ${clock(settings.targetDuration as number)}`
      : `${clock(length)} de duración${settings.music?.bpm && settings.beat !== 'off' && STYLES[settings.style].shotLength != null && settings.targetDuration != null ? `, con los cortes a ${Math.round(settings.music.bpm)} pulsos por minuto` : ''}`,
  });
  return { media, timeline, settings };
}

const SUBJECTS: Record<SubjectKind, string> = { person: 'personas', animal: 'animales', food: 'comida o bebida', vehicle: 'vehículos', object: 'objetos' };

/** Qué ha reconocido el modelo y en cuántos archivos. */
export function describeSubjects(media: MediaItem[]): string | null {
  if (!media.some((m) => m.sightings)) return null;
  const found = (Object.keys(SUBJECTS) as SubjectKind[])
    .map((kind) => ({ kind, count: media.filter((m) => m.sightings?.some((s) => s.kind === kind)).length }))
    .filter((f) => f.count > 0);
  return found.length ? found.map((f) => `${SUBJECTS[f.kind]} en ${f.count}`).join(', ') : 'no se ha reconocido nada concreto';
}
