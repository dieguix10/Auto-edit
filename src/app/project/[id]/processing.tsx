import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { clock, plural } from '@/core/format';
import { planMontage } from '@/core/planner';
import { STYLES } from '@/core/styles';
import { sourceSpan, totalDuration } from '@/core/timeline';
import type { MediaItem, Project } from '@/core/types';
import { resolveUri } from '@/data/mediaStore';
import { useProject, useProjects } from '@/data/projects';
import { currentTaste } from '@/data/taste';
import { engine } from '@/engine/engine';
import { EngineError, errorMessage } from '@/engine/types';
import { MontagePlayer, type PlayerHandle } from '@/features/player/MontagePlayer';
import { StoryStrip } from '@/features/studio/StoryStrip';
import { initialStages, runAutoEdit, type Stage } from '@/pipeline/autoEdit';
import { CopyNotice } from '@/features/media/CopyNotice';
import { projectCover } from '@/features/media/ProjectCard';
import { Backdrop } from '@/ui/Backdrop';
import { Button, IconButton } from '@/ui/Button';
import { success } from '@/ui/haptics';
import { Icon } from '@/ui/Icon';
import { Loader } from '@/ui/Loader';
import { MediaThumb } from '@/ui/MediaThumb';
import { router } from '@/ui/nav';
import { NotFound } from '@/ui/NotFound';
import { Notice } from '@/ui/Notice';
import { Progress } from '@/ui/Progress';
import { Section } from '@/ui/Section';
import { SignalStrip } from '@/ui/SignalStrip';
import { Inset } from '@/ui/Strip';
import { Sweep } from '@/ui/Sweep';
import { Text } from '@/ui/Text';
import { ASIDE } from '@/ui/Screen';
import { color, MAX_WIDTH, radius, space } from '@/ui/theme';
import { useStayAwake } from '@/ui/useStayAwake';
import { useRoom, useWide } from '@/ui/wide';

const MOST = 1240;

export default function Processing() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const project = useProject(id);
  if (!project) return <NotFound />;
  return <Run project={project} />;
}

function Run({ project }: { project: Project }) {
  useStayAwake('montaje');
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const wide = useWide();
  const room = useRoom(MOST);
  /** Lo que se mira y, en un ordenador, la columna de al lado. */
  const [width, beside] = wide ? [room - ASIDE, ASIDE - space.gutter * 2] : [room, room];
  const tall = wide ? Math.min(680, window.height - 230) : 420;
  const update = useProjects((s) => s.update);

  const listens = project.settings.captions != null && engine.speech != null;
  const [stages, setStages] = useState<Stage[]>(() => initialStages(listens));
  const [current, setCurrent] = useState<MediaItem | undefined>(project.media[0]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const input = useRef(project);

  useEffect(() => {
    const controller = new AbortController();
    runAutoEdit({
      media: input.current.media,
      settings: input.current.settings,
      taste: currentTaste(),
      engine,
      resolveUri,
      signal: controller.signal,
      onStages: setStages,
      onCurrent: setCurrent,
    })
      .then(({ media, timeline, settings }) => {
        if (controller.signal.aborted) return;
        update(input.current.id, { media, timeline, settings, proposal: timeline });
        setDone(true);
        success();
      })
      .catch((e) => {
        if (controller.signal.aborted || (e instanceof EngineError && e.code === 'cancelled')) return;
        setError(errorMessage(e));
      });
    return () => controller.abort();
  }, [attempt, update]);

  const retry = () => {
    setError(null);
    setStages(initialStages(listens));
    setAttempt((n) => n + 1);
  };

  /** Mismos ajustes y mismas medidas, otra combinación de tramos. No hace falta volver a analizar. */
  const another = () => {
    const settings = { ...project.settings, seed: project.settings.seed + 1 };
    const timeline = planMontage(project.media, settings, currentTaste());
    if (timeline.length > 0) update(project.id, { settings, timeline, proposal: timeline });
  };

  const cover = done ? projectCover(project) : { media: current, time: current ? current.duration / 2 : 0 };
  const leave = () => (router.canGoBack() ? router.back() : router.replace(`/project/${project.id}/auto`));

  const watching = done ? (
    <Result project={project} width={width} height={tall} onAnother={another} />
  ) : (
    <>
      <View style={[styles.watching, { width, height: Math.min(width * 0.6, tall), opacity: error ? 0.4 : 1 }]}>
        <MediaThumb quiet media={current} time={current ? current.duration / 2 : 0} style={StyleSheet.absoluteFill} />
        {error ? null : <Sweep scan />}
        <StageLine stages={stages} />
      </View>
      <Text variant="display">{error ? 'No se ha podido montar' : 'Montando'}</Text>
    </>
  );
  const report = (
    <>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Section title={done ? 'Cómo se ha hecho' : 'Etapas'}>
        <View style={{ gap: space.l }}>
          {stages.map((s) => (
            <StageRow key={s.id} stage={s} />
          ))}
        </View>
      </Section>
      {done ? (
        <>
          <StoryStrip project={project} />
          <Selection project={project} width={beside} />
        </>
      ) : null}
    </>
  );
  const actions = done ? (
    <>
      <Button label="Retocar" kind="secondary" style={styles.half} onPress={() => router.replace(`/project/${project.id}/editor`)} />
      <Button label="Exportar" style={styles.half} onPress={() => router.replace(`/project/${project.id}/export`)} />
    </>
  ) : error ? (
    <>
      <Button label="Volver" kind="secondary" style={styles.half} onPress={leave} />
      <Button label="Reintentar" style={styles.half} onPress={retry} />
    </>
  ) : (
    <Button label="Cancelar" kind="secondary" style={styles.half} onPress={leave} />
  );
  const close = <IconButton icon="close" label={done ? 'Cerrar' : 'Cancelar'} onPress={done ? () => router.dismissTo('/') : leave} />;

  if (wide) {
    return (
      <View style={{ flex: 1, backgroundColor: color.bg }}>
        <Backdrop media={cover.media} time={cover.time} />
        <View style={[styles.header, styles.wide, { height: 64 }]}>{close}</View>
        <View style={[styles.wide, { flex: 1, flexDirection: 'row' }]}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content}>
            <Inset value={space.gutter}>{watching}</Inset>
          </ScrollView>
          <View style={{ width: ASIDE }}>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content}>
              <Inset value={space.gutter}>{report}</Inset>
            </ScrollView>
            <View style={[styles.footer, { paddingBottom: space.xl, borderTopWidth: 0 }]}>{actions}</View>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <Backdrop media={cover.media} time={cover.time} />
      <View style={styles.header}>{close}</View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Inset value={space.gutter}>
          {watching}
          {report}
        </Inset>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.l) }]}>{actions}</View>
    </View>
  );
}

/** El montaje como línea de tiempo: un tramo por etapa, que se llena con lo que lleva hecho. */
function StageLine({ stages }: { stages: Stage[] }) {
  return (
    <View style={styles.line}>
      {stages.map((s) => (
        // Mirar los vídeos es casi todo el trabajo: su tramo es el más largo.
        <View key={s.id} style={{ flex: s.id === 'analyze' || s.id === 'listen' ? 4 : 1 }}>
          <Progress value={s.status === 'done' || s.status === 'skipped' ? 1 : s.status === 'running' ? s.progress : 0} label={s.title} over idle={s.status !== 'running'} />
        </View>
      ))}
    </View>
  );
}

function StageRow({ stage }: { stage: Stage }) {
  const waiting = stage.status === 'waiting';
  return (
    <View style={styles.stage}>
      <View style={styles.mark}>
        {stage.status === 'done' ? (
          <Icon name="check" size={18} tint={color.beam} />
        ) : stage.status === 'skipped' ? (
          <Icon name="minus" size={18} tint={color.faint} />
        ) : stage.status === 'running' ? (
          <Loader size={18} label={stage.title} />
        ) : (
          <View style={styles.dot} />
        )}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text variant="label" tone={waiting ? 'faint' : 'text'}>
          {stage.title}
        </Text>
        {stage.detail ? (
          <Text variant="small" tone="dim" numberOfLines={3}>
            {stage.detail}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function Result({ project, width, height, onAnother }: { project: Project; width: number; height: number; onAnother: () => void }) {
  const player = useRef<PlayerHandle>(null);
  const [playing, setPlaying] = useState(false);
  const timeline = project.timeline ?? [];
  const total = totalDuration(timeline);
  return (
    <Animated.View entering={FadeIn.duration(300)} style={{ gap: space.l }}>
      <View>
        <MontagePlayer
          ref={player}
          clips={timeline}
          media={project.media}
          settings={project.settings}
          maxWidth={width}
          maxHeight={height}
          onPlaying={setPlaying}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pausar' : 'Reproducir el montaje'}
          onPress={() => (playing ? player.current?.pause() : player.current?.play())}
          style={styles.play}
        >
          {playing ? null : (
            <View style={styles.playButton}>
              <Icon name="play" size={22} filled />
            </View>
          )}
        </Pressable>
      </View>
      <CopyNotice />
      <View style={{ gap: space.xs }}>
        <View style={styles.summary}>
          <Text variant="display">{clock(total)}</Text>
          {STYLES[project.settings.style].shotLength != null && project.settings.targetDuration != null ? (
            <Button label="Otra versión" icon="shuffle" kind="secondary" onPress={onAnother} style={styles.another} />
          ) : null}
        </View>
        <Text tone="dim">
          {[STYLES[project.settings.style].name, plural(timeline.length, 'plano', 'planos'), project.settings.music?.name].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </Animated.View>
  );
}

/** Enseña qué tramo de cada toma ha entrado y por qué: la curva es el movimiento medido. */
function Selection({ project, width }: { project: Project; width: number }) {
  const used = project.media.filter((m) => m.kind === 'video' && m.samples && project.timeline?.some((c) => c.mediaId === m.id));
  if (used.length === 0) return null;
  const strip = width - 68;
  return (
    <Section title="Lo que ha elegido">
      <Text variant="small" tone="dim">
        La curva es el movimiento de cada toma. Lo iluminado está en el montaje.
      </Text>
      <View style={{ gap: space.m }}>
        {used.map((m) => {
          const windows = (project.timeline ?? []).filter((c) => c.mediaId === m.id).map((c) => ({ start: c.start, duration: sourceSpan(c) }));
          return (
            <View key={m.id} style={styles.signal} accessibilityLabel={`${m.name}: ${plural(windows.length, 'tramo elegido', 'tramos elegidos')}`}>
              <MediaThumb media={m} time={windows[0].start} style={styles.signalThumb} />
              <SignalStrip samples={m.samples} duration={m.duration} width={strip} height={40} windows={windows} />
            </View>
          );
        })}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  watching: { borderRadius: radius.l, overflow: 'hidden', backgroundColor: color.raised },
  line: { position: 'absolute', left: space.l, right: space.l, bottom: space.l, flexDirection: 'row', gap: 4 },
  wide: { width: '100%', maxWidth: MOST, alignSelf: 'center' },
  root: { flex: 1, backgroundColor: color.bg, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  header: { height: 52, paddingHorizontal: space.s, justifyContent: 'center' },
  content: { paddingHorizontal: space.gutter, paddingBottom: space.xl, gap: space.xl },
  footer: { flexDirection: 'row', gap: space.m, paddingHorizontal: space.gutter, paddingTop: space.m, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  half: { flex: 1 },
  stage: { flexDirection: 'row', gap: space.m },
  mark: { width: 22, height: 20, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: color.pressed },
  play: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  playButton: { width: 60, height: 60, paddingLeft: 3, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(10,10,11,0.7)' },
  summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.m },
  another: { height: 40, paddingHorizontal: 15 },
  signal: { flexDirection: 'row', gap: space.m, alignItems: 'flex-end' },
  signalThumb: { width: 56, height: 40, borderRadius: 6 },
});
