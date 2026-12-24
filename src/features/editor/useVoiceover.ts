import { useEffect, useRef, useState, type RefObject } from 'react';

import { createId } from '@/core/id';
import type { Project, VoiceTake } from '@/core/types';
import { importFile } from '@/data/mediaStore';
import { useProjects } from '@/data/projects';
import { canRecord, startRecording, type Recording } from '@/data/recorder';
import { errorMessage } from '@/engine/types';
import type { PlayerHandle } from '@/features/player/MontagePlayer';

export interface Voiceover {
  available: boolean;
  state: 'idle' | 'opening' | 'recording' | 'saving';
  /** Segundos grabados y volumen de 0 a 1, mientras graba. */
  elapsed: number;
  level: number;
  error: string | null;
  start: () => void;
  stop: () => void;
}

/** Graba la voz mientras se ve el montaje en silencio. Vive en el editor: cambiar de pestaña no la corta. */
export function useVoiceover(project: Project, player: RefObject<PlayerHandle | null>, time: number, total: number, checkpoint: () => void): Voiceover {
  const [state, setState] = useState<Voiceover['state']>('idle');
  const [meter, setMeter] = useState({ elapsed: 0, level: 0 });
  const [error, setError] = useState<string | null>(null);
  const take = useRef<{ recording: Recording; at: number; began: number; timer: ReturnType<typeof setInterval> } | null>(null);
  const { id } = project;

  useEffect(
    () => () => {
      if (!take.current) return;
      clearInterval(take.current.timer);
      take.current.recording.cancel();
    },
    [],
  );

  const stop = async () => {
    const current = take.current;
    if (!current) return;
    take.current = null;
    clearInterval(current.timer);
    player.current?.pause();
    setState('saving');
    try {
      const result = await current.recording.stop();
      if (!result) throw new Error('No se ha grabado nada.');
      const { ref, size } = await importFile({ uri: '', name: 'voz.m4a', file: result.file });
      const latest = useProjects.getState().projects[id];
      if (!latest) return;
      checkpoint();
      const next: VoiceTake = { id: createId('v'), ref, start: current.at, duration: Math.min(result.duration, total - current.at), volume: 1, size };
      useProjects.getState().update(id, { settings: { ...latest.settings, voice: [...latest.settings.voice, next] } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setState('idle');
    }
  };

  const start = async () => {
    if (state !== 'idle') return;
    setError(null);
    setMeter({ elapsed: 0, level: 0 });
    setState('opening');
    player.current?.pause();
    // En el último instante no cabe nada: se graba desde el principio.
    const at = time >= total - 0.3 ? 0 : time;
    try {
      const recording = await startRecording();
      player.current?.seek(at);
      player.current?.play(true);
      const began = performance.now();
      const timer = setInterval(() => {
        const elapsed = (performance.now() - began) / 1000;
        setMeter({ elapsed, level: recording.level() });
        if (at + elapsed >= total) void stop();
      }, 80);
      take.current = { recording, at, began, timer };
      setState('recording');
    } catch (e) {
      setError(errorMessage(e));
      setState('idle');
    }
  };

  return { available: canRecord, state, ...meter, error, start: () => void start(), stop: () => void stop() };
}
