import { useEffect, useRef, useState } from 'react';

import { DEFAULT_CAPTIONS } from '@/core/captions';
import type { Project, SpeechLang } from '@/core/types';
import { resolveUri } from '@/data/mediaStore';
import { useProjects } from '@/data/projects';
import { engine } from '@/engine/engine';
import { EngineError, errorMessage } from '@/engine/types';
import { transcribeMedia } from '@/pipeline/transcribe';

export interface Transcription {
  /** null si no está trabajando. */
  progress: { step: 'download' | 'listen'; value: number } | null;
  error: string | null;
  /** Terminó y no se oye hablar en ningún archivo. */
  silent: boolean;
  start: (options?: { again?: boolean; lang?: SpeechLang }) => void;
  cancel: () => void;
}

/** Escucha los archivos del montaje. Vive en el editor: cambiar de pestaña no lo interrumpe. */
export function useTranscription(project: Project): Transcription {
  const [progress, setProgress] = useState<Transcription['progress']>(null);
  const [error, setError] = useState<string | null>(null);
  const [silent, setSilent] = useState(false);
  const task = useRef<AbortController | null>(null);
  useEffect(() => () => task.current?.abort(), []);
  const { id } = project;

  const start: Transcription['start'] = ({ again, lang } = {}) => {
    if (!engine.speech || task.current) return;
    const controller = new AbortController();
    task.current = controller;
    const read = () => useProjects.getState().projects[id];
    const { update } = useProjects.getState();
    const used = new Set((project.timeline ?? []).map((c) => c.mediaId));
    setError(null);
    setSilent(false);
    setProgress({ step: 'listen', value: 0 });
    transcribeMedia({
      media: project.media.filter((m) => used.has(m.id)),
      again,
      lang,
      speech: engine.speech,
      resolveUri,
      signal: controller.signal,
      onProgress: (step, value) => !controller.signal.aborted && setProgress({ step, value }),
      onDone: (mediaId, result) => {
        const latest = read();
        if (latest) update(id, { media: latest.media.map((m) => (m.id === mediaId ? { ...m, ...result } : m)) });
      },
    })
      .then((voices) => {
        const latest = read();
        if (!latest || controller.signal.aborted) return;
        if (latest.media.some((m) => m.speech)) {
          if (!latest.settings.captions) update(id, { settings: { ...latest.settings, captions: DEFAULT_CAPTIONS } });
        } else if (voices === 0) setSilent(true);
      })
      .catch((e) => {
        if (!(e instanceof EngineError && e.code === 'cancelled')) setError(errorMessage(e));
      })
      .finally(() => {
        if (task.current === controller) task.current = null;
        if (!controller.signal.aborted) setProgress(null);
      });
  };
  const cancel = () => {
    task.current?.abort();
    task.current = null;
    setProgress(null);
  };
  return { progress, error, silent, start, cancel };
}
