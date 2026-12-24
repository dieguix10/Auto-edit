import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { bytes, clock, plural } from '@/core/format';
import { aspectOf, estimateBytes, outputSize } from '@/core/output';
import { totalDuration } from '@/core/timeline';
import type { Quality } from '@/core/types';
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
import { Button } from '@/ui/Button';
import { FormatPicker } from '@/ui/FormatPicker';
import { success } from '@/ui/haptics';
import { MediaThumb } from '@/ui/MediaThumb';
import { NotFound } from '@/ui/NotFound';
import { Notice } from '@/ui/Notice';
import { Progress } from '@/ui/Progress';
import { goBack, Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { Text } from '@/ui/Text';
import { color, MAX_WIDTH, radius, space } from '@/ui/theme';
import { useStayAwake } from '@/ui/useStayAwake';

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
  const [options, setOptions] = useState<Pick<Preferences, 'resolution' | 'fps' | 'quality'>>({
    resolution: preferences.resolution,
    fps: engine.canCompose || preferences.fps !== 60 ? preferences.fps : 30,
    quality: preferences.quality,
  });
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const task = useRef<AbortController | null>(null);
  const { width: windowWidth } = useWindowDimensions();

  useEffect(() => () => task.current?.abort(), []);
  if (!project) return <NotFound />;

  const timeline = project.timeline ?? [];
  const length = totalDuration(timeline);
  const { format } = project.settings;
  const size = outputSize(format, options.resolution);
  const cover = projectCover(project);
  const inner = Math.min(windowWidth, MAX_WIDTH) - space.gutter * 2;
  const frameWidth = Math.min(inner, 300 * aspectOf(format));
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
      <View style={styles.stage}>
        {engine.canCompose ? (
          <View style={{ opacity: working ? 0.45 : 1 }}>
            <MontagePlayer clips={timeline} media={project.media} settings={project.settings} maxWidth={frame.width} maxHeight={frame.height} />
          </View>
        ) : (
          <MediaThumb media={cover.media} time={cover.time} style={[frame, { borderRadius: radius.m, opacity: working ? 0.45 : 1 }]} />
        )}
      </View>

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
              value={options.resolution as string}
              onChange={(resolution) => setOptions({ ...options, resolution: resolution as Preferences['resolution'] })}
              options={[
                { value: '720p', label: '720p' },
                { value: '1080p', label: '1080p' },
                { value: '2160p', label: '4K, pronto', disabled: true },
              ]}
            />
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
                { value: 30, label: '30 fps' },
                ...(engine.canCompose ? [{ value: 60 as const, label: '60 fps' }] : []),
              ]}
            />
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
  working: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
});
