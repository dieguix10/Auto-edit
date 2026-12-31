import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { suggestedFps } from '@/core/cadence';
import { bytes, clock, plural } from '@/core/format';
import { aspectOf, estimateBytes, outputSize } from '@/core/output';
import { totalDuration } from '@/core/timeline';
import type { Quality, Resolution } from '@/core/types';
import * as mediaStore from '@/data/mediaStore';
import { usePreferences, type Preferences } from '@/data/preferences';
import { useProject, useProjects } from '@/data/projects';
import { sources } from '@/data/sources';
import { useTaste } from '@/data/taste';
import { engine } from '@/engine/engine';
import { EngineError, errorMessage } from '@/engine/types';
import { projectCover } from '@/features/media/ProjectCard';
import { MontagePlayer } from '@/features/player/MontagePlayer';
import { exportMontage } from '@/pipeline/exportMontage';
import { Backdrop } from '@/ui/Backdrop';
import { Button } from '@/ui/Button';
import { FormatPicker } from '@/ui/FormatPicker';
import { success } from '@/ui/haptics';
import { MediaThumb } from '@/ui/MediaThumb';
import { router } from '@/ui/nav';
import { NotFound } from '@/ui/NotFound';
import { Notice } from '@/ui/Notice';
import { Progress } from '@/ui/Progress';
import { ASIDE, goBack, Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';
import { useStayAwake } from '@/ui/useStayAwake';
import { useRoom, useWide } from '@/ui/wide';

const MOST = 1240;

const QUALITIES: { value: Quality; label: string }[] = [
  { value: 'light', label: 'Ligera' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'Máxima' },
];

export default function Export() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const project = useProject(id);
  const update = useProjects((s) => s.update);
  const preferences = usePreferences();
  const usual = engine.canCompose || preferences.fps !== 60 ? preferences.fps : 30;
  const suggested = project ? suggestedFps(project.timeline ?? [], project.media, usual) : usual;
  const [options, setOptions] = useState<Pick<Preferences, 'fps' | 'quality'> & { resolution: Resolution }>({
    resolution: preferences.resolution,
    fps: suggested,
    quality: preferences.quality,
  });
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const task = useRef<AbortController | null>(null);
  const window = useWindowDimensions();
  const wide = useWide();
  const room = useRoom(MOST);

  useEffect(() => () => task.current?.abort(), []);
  const [fourK, setFourK] = useState(false);
  const shape = project?.settings.format;
  useEffect(() => {
    if (!shape) return;
    let alive = true;
    const { width, height } = outputSize(shape, '2160p');
    void engine.canEncode?.(width, height).then((can) => alive && setFourK(can));
    return () => {
      alive = false;
    };
  }, [shape]);
  if (!project) return <NotFound />;

  const timeline = project.timeline ?? [];
  const length = totalDuration(timeline);
  const { format } = project.settings;
  const size = outputSize(format, options.resolution);
  const cover = projectCover(project);
  const used = new Set(timeline.map((c) => c.mediaId));
  const sharp = project.media.some((m) => used.has(m.id) && Math.min(m.width, m.height) > 1440);
  // En un ordenador la vista previa tiene su propia columna y se ve grande.
  const [inner, tall] = wide ? [room - ASIDE, Math.min(680, window.height - 130)] : [room, 300];
  const frameWidth = Math.min(inner, tall * aspectOf(format));
  const frame = { width: frameWidth, height: frameWidth / aspectOf(format) };
  const working = progress != null;

  const start = async () => {
    const controller = new AbortController();
    task.current = controller;
    setError(null);
    setProgress(0);
    try {
      const { record, warnings } = await exportMontage(project, options, engine, { ...mediaStore, ...sources }, {
        signal: controller.signal,
        onProgress: setProgress,
      });
      const latest = useProjects.getState().projects[project.id];
      if (controller.signal.aborted || !latest) {
        await mediaStore.deleteFile(record.ref);
        return;
      }
      // Exportar es la señal de que el montaje está como se quería: es el momento de aprender de los cambios.
      if (latest.proposal) useTaste.getState().learn(latest.proposal, timeline);
      update(project.id, { exports: [record, ...latest.exports], proposal: null });
      success();
      router.replace({ pathname: '/exported/[projectId]/[exportId]', params: { projectId: project.id, exportId: record.id, warning: warnings.join(' ') } });
    } catch (e) {
      if (!(e instanceof EngineError && e.code === 'cancelled')) setError(errorMessage(e));
    } finally {
      setProgress(null);
    }
  };

  return (
    <Screen
      title="Exportar"
      most={MOST}
      side={
        <View style={styles.stage}>
          {engine.canCompose ? (
            <MontagePlayer clips={timeline} media={project.media} settings={project.settings} maxWidth={frame.width} maxHeight={frame.height} />
          ) : (
            <MediaThumb media={cover.media} time={cover.time} style={[frame, { borderRadius: radius.m }]} />
          )}
          {working ? <Playhead value={progress} width={frame.width} height={frame.height} /> : null}
        </View>
      }
      backdrop={<Backdrop media={cover.media} time={cover.time} />}
      onBack={() => {
        task.current?.abort();
        goBack();
      }}
      footer={
        working ? (
          <Button label="Cancelar" kind="secondary" onPress={() => task.current?.abort()} />
        ) : (
          <Button label="Exportar vídeo" onPress={start} disabled={!engine.canExport || timeline.length === 0} />
        )
      }
    >
      {working ? (
        <Working value={progress} />
      ) : (
        <>
          {error ? (
            <Notice kind="error" title="No se ha podido exportar">
              {error}
            </Notice>
          ) : null}
          {engine.limitation ? <Notice title="Exportación no disponible aquí">{engine.limitation}</Notice> : null}

          <Section title="Resolución" aside={`${size.width} × ${size.height}`}>
            <Segmented
              label="Resolución"
              value={options.resolution}
              onChange={(resolution) => setOptions({ ...options, resolution })}
              options={[
                { value: '720p', label: '720p' },
                { value: '1080p', label: '1080p' },
                ...(fourK ? [{ value: '2160p' as const, label: '4K' }] : []),
              ]}
            />
            {options.resolution === '2160p' ? (
              <Text variant="small" tone="dim">
                {sharp ? 'Tarda unas cuatro veces más que 1080p y gasta mucha memoria y batería. Si la app se cierra, vuelve a 1080p.' : 'Ninguno de tus archivos llega a 4K: tardará más y no se verá más nítido que en 1080p.'}
              </Text>
            ) : null}
          </Section>
          <Section title="Formato">
            <FormatPicker value={format} onChange={(f) => update(project.id, { settings: { ...project.settings, format: f } })} />
          </Section>
          <Section title="Fluidez">
            <Segmented
              label="Fotogramas por segundo"
              value={options.fps}
              onChange={(fps) => setOptions({ ...options, fps })}
              options={[
                { value: 24, label: '24 fps' },
                { value: 25, label: '25 fps' },
                { value: 30, label: '30 fps' },
                ...(engine.canCompose ? [{ value: 60 as const, label: '60 fps' }] : []),
              ]}
            />
            {suggested !== usual ? (
              <Text variant="small" tone="dim">
                {options.fps === suggested ? `Tus vídeos están grabados a ${suggested} fps. Exportarlos igual evita tirones.` : `Tus vídeos están grabados a ${suggested} fps: a ${options.fps} se repetirán imágenes y puede verse a tirones.`}
              </Text>
            ) : null}
          </Section>
          {engine.canCompose ? (
            <Section title="Calidad">
              <Segmented label="Calidad" value={options.quality} onChange={(quality) => setOptions({ ...options, quality })} options={QUALITIES} />
            </Section>
          ) : null}
          <Text variant="small" tone="faint">
            {clock(length)}, {plural(timeline.length, 'clip', 'clips')}, unos {bytes(estimateBytes(size.width, size.height, options.fps, length, options.quality))} en MP4.
          </Text>
        </>
      )}
    </Screen>
  );
}

/** Un cabezal que recorre la imagen al ritmo de la exportación: a su izquierda, lo que ya está en el archivo. */
function Playhead({ value, width, height }: { value: number; width: number; height: number }) {
  const at = useSharedValue(0);
  useEffect(() => {
    at.value = withTiming(value * width, { duration: 400, easing: Easing.linear });
  }, [at, value, width]);
  const pending = useAnimatedStyle(() => ({ transform: [{ translateX: at.value }] }));
  return (
    <Animated.View entering={FadeIn.duration(300)} style={[styles.film, { width, height }]} pointerEvents="none">
      <Animated.View style={[styles.pending, pending]} />
    </Animated.View>
  );
}

function Working({ value }: { value: number }) {
  useStayAwake('exportacion');
  return (
    <View style={{ gap: space.m }}>
      <View style={styles.working}>
        <Text variant="title">Exportando</Text>
        <Text variant="time" style={{ color: color.dim }}>
          {Math.round(value * 100)} %
        </Text>
      </View>
      <Progress value={value} label="Exportación" />
      <Text variant="small" tone="faint">
        No cierres AutoCut hasta que termine.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: 'center' },
  film: { position: 'absolute', top: 0, borderRadius: radius.s, overflow: 'hidden' },
  pending: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.66)', borderLeftWidth: 2, borderLeftColor: '#FFFFFF' },
  working: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
});
