import { useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { preciseClock, seconds } from '@/core/format';
import { createId } from '@/core/id';
import { logMedia, lutOf, setLogMedia } from '@/core/log';
import { aspectOf } from '@/core/output';
import { alignToBeat } from '@/core/planner';
import { itemSpan } from '@/core/scene';
import { canSplit, clipOffsets, locate, MAX_PHOTO, moveClip, patchClip, removeClip, splitAt, totalDuration, trimClip } from '@/core/timeline';
import type { OverlayItem, Project } from '@/core/types';
import { usePreferences } from '@/data/preferences';
import { useProject, useProjects } from '@/data/projects';
import { engine } from '@/engine/engine';
import { CaptionsPanel } from '@/features/editor/CaptionsPanel';
import { ClipPanel } from '@/features/editor/ClipPanel';
import { CutTools, type CutTool } from '@/features/editor/CutTools';
import { FrameSheet } from '@/features/editor/FrameSheet';
import { LayersPanel } from '@/features/editor/LayersPanel';
import { LayerStage } from '@/features/editor/LayerStage';
import { EditorRail, EditorTabs, type EditorTab } from '@/features/editor/Tabs';
import { SCALE, Timeline, type TimelineHandle, type Track, type Trim } from '@/features/editor/Timeline';
import { useTimelineHistory } from '@/features/editor/useTimelineHistory';
import { useTranscription } from '@/features/editor/useTranscription';
import { useVoiceover } from '@/features/editor/useVoiceover';
import { VoicePanel } from '@/features/editor/VoicePanel';
import { MontagePlayer, type PlayerHandle } from '@/features/player/MontagePlayer';
import { ColorPanel } from '@/features/studio/ColorPanel';
import { EffectsPanel } from '@/features/studio/EffectsPanel';
import { MusicPanel } from '@/features/studio/MusicPanel';
import { SoundPanel } from '@/features/studio/SoundPanel';
import { TitlePanel } from '@/features/studio/TitlePanel';
import { TransitionPanel } from '@/features/studio/TransitionPanel';
import { Appear } from '@/ui/Appear';
import { Button, IconButton } from '@/ui/Button';
import { useKeys } from '@/ui/keys';
import { router } from '@/ui/nav';
import { NotFound } from '@/ui/NotFound';
import { goBack } from '@/ui/Screen';
import { Inset } from '@/ui/Strip';
import { Text } from '@/ui/Text';
import { color, MAX_WIDTH, radius, space } from '@/ui/theme';
import { useEvent } from '@/ui/useEvent';
import { useWide } from '@/ui/wide';

/** Panel de ajustes de la versión de ordenador, sin contar la columna de herramientas. */
const PANEL = 362;

export default function ManualEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const project = useProject(id);
  if (!project) return <NotFound />;
  return <Editor project={project} />;
}

function Editor({ project }: { project: Project }) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const wide = useWide();
  // En un ordenador la línea de tiempo va de lado a lado de la ventana.
  const width = wide ? window.width : Math.min(window.width, MAX_WIDTH);
  const clips = project.timeline ?? [];
  const total = totalDuration(clips);

  const player = useRef<PlayerHandle>(null);
  const strip = useRef<TimelineHandle>(null);
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [selected, setSelected] = useState<string | null>(clips[0]?.id ?? null);
  const [chosen, setTab] = useState<EditorTab>('cut');
  const tab = wide && chosen === 'cut' ? (engine.canCompose ? 'clip' : 'transitions') : chosen;
  /** Se está cortando: manda el clip que hay bajo el cabezal. */
  const cutting = wide || tab === 'cut';
  const [layer, setLayer] = useState<string | null>(null);
  const [scale, setScale] = useState<number>(SCALE.start);
  const [trimming, setTrimming] = useState<Trim | null>(null);
  // Se decide al entrar: si se quitara tras el primer recorte, la tira se movería bajo el dedo.
  const [guide] = useState(() => !usePreferences.getState().knowsTimeline);
  const history = useTimelineHistory(project);
  const [frameAt, setFrameAt] = useState<number | null>(null);
  const transcription = useTranscription(project);
  const { settings } = project;

  const now = Math.min(time, total);
  const voiceover = useVoiceover(project, player, now, total, history.checkpoint);
  const under = clips[locate(clips, now)?.index ?? -1];
  // En marcha, y sin selección explícita válida, manda el clip bajo el cabezal: es el que se está viendo.
  const held = clips.find((c) => c.id === selected) ?? under;
  const clip = playing && cutting ? under : held;
  const index = clip ? clips.indexOf(clip) : -1;
  const media = clip && project.media.find((m) => m.id === clip.mediaId);
  // El panel no cambia de clip a cada corte mientras se reproduce.
  const heldMedia = held && project.media.find((m) => m.id === held.mediaId);

  const goTo = useCallback((t: number, glide = false) => {
    player.current?.pause();
    player.current?.seek(t);
    if (glide) strip.current?.glide(t);
    else strip.current?.follow(t);
    setTime(t);
  }, []);

  const onPlaying = (on: boolean) => {
    setPlaying(on);
    if (!on && cutting && under) setSelected(under.id);
  };

  const onTime = useCallback((t: number) => {
    setTime(t);
    strip.current?.follow(t);
  }, []);

  const onScrub = (t: number) => {
    const at = Math.min(t, total);
    player.current?.pause();
    player.current?.seek(at);
    setTime(at);
    const hit = clips[locate(clips, at)?.index ?? -1];
    if (hit) setSelected(hit.id);
  };

  const onTrimStart = (id: string) => {
    player.current?.pause();
    setSelected(id);
    history.checkpoint();
  };
  const onTrim = (change: Trim) => {
    const { id, start, duration } = change.clip;
    setTrimming(change);
    history.preview((list) => patchClip(list, id, { start, duration }));
    // Se enseña el fotograma del borde que se está moviendo.
    const from = clipOffsets(clips)[clips.findIndex((c) => c.id === id)];
    const t = change.edge === 'end' ? from + duration - 0.05 : from;
    player.current?.seek(t);
    setTime(t);
  };
  const onTrimEnd = (t: number) => {
    setTrimming(null);
    if (guide) usePreferences.getState().set({ knowsTimeline: true });
    player.current?.seek(t);
    setTime(t);
  };
  const nudge = (by: number) => {
    if (clip && media) history.apply((list) => trimClip(list, clip.id, media, clip.start, clip.duration + by));
  };
  const move = (id: string, by: number) => {
    history.apply((list) => moveClip(list, id, by));
    const next = moveClip(clips, id, by);
    goTo(clipOffsets(next)[next.findIndex((c) => c.id === id)]);
    setSelected(id);
  };
  const step = (change: () => void) => {
    change();
    // Vuelve a mandar el clip bajo el cabezal: el elegido puede haber quedado fuera de la vista.
    setSelected(null);
  };
  const duplicate = () => {
    if (clip) history.apply((list) => list.flatMap((c) => (c.id === clip.id ? [c, { ...c, id: createId('clip') }] : [c])));
  };
  const remove = () => {
    if (!clip) return;
    history.apply((list) => removeClip(list, clip.id));
    const next = removeClip(clips, clip.id);
    const to = Math.min(index, next.length - 1);
    setSelected(next[to]?.id ?? null);
    if (to >= 0) goTo(clipOffsets(next)[to]);
  };

  const cut = useEvent((tool: CutTool) => {
    if (tool === 'split') history.apply((list) => splitAt(list, now, project.media));
    else if (tool === 'still') setFrameAt(now);
    else if (tool === 'duplicate') duplicate();
    else if (tool === 'remove') remove();
    else if (clip) move(clip.id, tool === 'before' ? -1 : 1);
  });

  const openAuto = () => {
    player.current?.pause();
    router.push(`/project/${project.id}/auto`);
  };
  const openExport = () => {
    player.current?.pause();
    router.push(`/project/${project.id}/export`);
  };

  const onClips = wide || tab === 'cut' || tab === 'clip' || tab === 'voice';
  const panel = { settings, set: history.applySettings, drag: history.previewSettings, begin: history.checkpoint };
  const logSwitch =
    settings.color.log && heldMedia?.kind === 'video'
      ? { on: logMedia(project.media).has(heldMedia.id), onChange: (on: boolean) => useProjects.getState().update(project.id, { media: setLogMedia(project.media, heldMedia.id, on) }) }
      : undefined;
  const still = media ?? project.media[0];
  const sample = { media: still, time: clip ? clip.start + clip.duration / 2 : 0, log: lutOf(still, project.media, settings.color) };
  const pauseAll = () => player.current?.pause();
  const { overlays } = settings;
  const shown = overlays.filter((o) => {
    const { from, to } = itemSpan(o, total);
    return now >= from - 0.01 && now <= to + 0.01;
  });
  const aspect = aspectOf(settings.format);
  const frameWidth = Math.min(stage.width, stage.height * aspect);
  const tracks: Track[] = [
    { id: 'layers', spans: overlays.map((o) => itemSpan(o, total)) },
    { id: 'voice', spans: settings.voice.map((v) => ({ from: v.start, to: v.start + v.duration })) },
    { id: 'music', spans: settings.music ? [{ from: 0, to: total }] : [] },
  ];
  const selectLayer = (item: OverlayItem | null) => {
    setLayer(item?.id ?? null);
    if (!item) return;
    // Pasada la entrada, para verla ya en su sitio.
    const { from, to } = itemSpan(item, total);
    if (now < from + 0.5 || now > to - 0.3) goTo(Math.min(total, Math.max(from, Math.min(from + 1.5, to - 0.3))));
    else pauseAll();
  };
  const openTab = useEvent((next: EditorTab) => {
    setTab(next);
    // El título solo se ve al principio: se lleva allí la vista previa para no escribir a ciegas.
    if (next === 'title') goTo(Math.min(1.2, total));
  });

  const toggle = () => (playing ? player.current?.pause() : player.current?.play());
  // Igual que al mover la tira: se elige el clip que queda bajo el cabezal.
  const seek = (to: number) => {
    const at = Math.max(0, Math.min(total, to));
    onScrub(at);
    strip.current?.follow(at);
  };
  const zoom = (factor: number) => setScale((v) => Math.max(SCALE.min, Math.min(SCALE.max, v * factor)));
  const undo = () => history.canUndo && step(history.undo);
  const redo = () => history.canRedo && step(history.redo);
  const split = () => canSplit(clips, now) && cut('split');
  // Con la reproducción en marcha primero se para: así se ve qué clip se va a quitar.
  const erase = () => (playing ? pauseAll() : clip && voiceover.state === 'idle' && cut('remove'));
  useKeys({
    space: toggle,
    left: () => seek(now - 0.1),
    right: () => seek(now + 0.1),
    'shift+left': () => seek(now - 1),
    'shift+right': () => seek(now + 1),
    home: () => seek(0),
    end: () => seek(total),
    s: split,
    'mod+b': split,
    'mod+d': () => clip && cut('duplicate'),
    delete: erase,
    'mod+z': undo,
    'mod+shift+z': redo,
    'mod+y': redo,
    'mod+e': () => clips.length > 0 && openExport(),
    '+': () => zoom(1.25),
    '-': () => zoom(0.8),
  });

  const preview = (
    <View style={wide ? styles.wideStage : styles.stage} onLayout={(e) => setStage({ width: e.nativeEvent.layout.width - (wide ? 0 : space.gutter * 2), height: e.nativeEvent.layout.height })}>
      {clips.length === 0 ? (
        <View style={styles.empty}>
          <Text variant="heading">No quedan clips</Text>
          <Text tone="dim" style={{ textAlign: 'center' }}>
            Deshaz el último cambio o vuelve a montar desde tus archivos.
          </Text>
        </View>
      ) : stage.height > 0 ? (
        <MontagePlayer
          ref={player}
          clips={clips}
          media={project.media}
          settings={settings}
          maxWidth={stage.width}
          maxHeight={stage.height}
          onTime={onTime}
          onPlaying={onPlaying}
        />
      ) : null}
      {tab === 'layers' && stage.height > 0 && !playing && clips.length > 0 ? (
        <LayerStage
          width={frameWidth}
          height={frameWidth / aspect}
          items={shown}
          selected={layer}
          onSelect={setLayer}
          onBegin={history.checkpoint}
          onChange={(id, patch) => history.previewSettings({ overlays: overlays.map((o) => (o.id === id ? { ...o, ...patch } : o)) })}
        />
      ) : null}
    </View>
  );

  const playButton = <IconButton icon={playing ? 'pause' : 'play'} filled size={22} label={playing ? 'Pausar' : 'Reproducir'} keys="Espacio" disabled={clips.length === 0} onPress={toggle} />;

  const timeline = onClips ? (
    <Timeline
      ref={strip}
      clips={clips}
      media={project.media}
      tracks={tracks}
      width={width}
      selected={clip?.id ?? null}
      scale={scale}
      onScale={setScale}
      onSelect={(id, t) => {
        // Si el cabezal ya está en ese clip, elegirlo no mueve nada.
        if (under?.id !== id) goTo(t, true);
        else player.current?.pause();
        setSelected(id);
      }}
      onScrub={onScrub}
      edit={(wide ? voiceover.state !== 'idle' : tab === 'voice') ? undefined : { onTrimStart, onTrim, onTrimEnd, onMove: move }}
    />
  ) : null;

  const clipName = !clip || !media ? '' : trimming?.limit ? (media.kind === 'photo' ? `Una foto dura ${MAX_PHOTO} segundos como mucho` : 'No hay más vídeo por este lado') : `Clip ${index + 1} de ${clips.length} · ${media.name}`;
  const length = clip ? (
    <>
      <IconButton icon="minus" size={16} label="Acortar una décima" onPress={() => nudge(-0.1)} style={styles.step} />
      <Text variant="time" style={styles.length}>
        {seconds((trimming?.clip ?? clip).duration)}
      </Text>
      <IconButton icon="plus" size={16} label="Alargar una décima" onPress={() => nudge(0.1)} style={styles.step} />
    </>
  ) : null;
  const tools = <CutTools compact={wide} onUse={cut} split={canSplit(clips, now)} clip={!!clip} first={index <= 0} last={index >= clips.length - 1} still={!!engine.still} />;

  const options = (
    <Appear key={tab} style={{ gap: space.l }}>
      {tab === 'clip' && held && heldMedia ? <ClipPanel key={held.id} clip={held} clips={clips} media={heldMedia} settings={settings} history={history} log={logSwitch} /> : null}
      {tab === 'music' ? (
        <>
          <MusicPanel {...panel} onListen={pauseAll} />
          {settings.music?.bpm ? (
            <Button
              label="Ajustar los cortes a esta música"
              kind="secondary"
              onPress={() => history.apply((list) => alignToBeat(list, project.media, settings))}
            />
          ) : null}
        </>
      ) : null}
      {tab === 'color' ? <ColorPanel {...panel} sample={sample} media={project.media} /> : null}
      {tab === 'effects' ? <EffectsPanel {...panel} sample={sample} /> : null}
      {tab === 'sound' ? <SoundPanel {...panel} onListen={pauseAll} /> : null}
      {tab === 'layers' ? (
        <LayersPanel
          items={overlays}
          selected={layer}
          time={now}
          total={total}
          onSelect={selectLayer}
          set={(next) => history.applySettings({ overlays: next })}
          drag={(next) => history.previewSettings({ overlays: next })}
          begin={history.checkpoint}
        />
      ) : null}
      {tab === 'title' ? <TitlePanel {...panel} /> : null}
      {tab === 'transitions' ? <TransitionPanel {...panel} kinds={engine.canCompose} /> : null}
      {tab === 'captions' ? <CaptionsPanel project={project} time={now} task={transcription} history={history} onSeek={goTo} /> : null}
      {tab === 'voice' ? <VoicePanel settings={settings} time={now} voiceover={voiceover} set={history.applySettings} drag={history.previewSettings} begin={history.checkpoint} onSeek={goTo} /> : null}
    </Appear>
  );

  const steps = (
    <>
      <IconButton icon="undo" label="Deshacer" keys="Ctrl+Z" disabled={!history.canUndo} onPress={undo} />
      <IconButton icon="redo" label="Rehacer" keys="Ctrl+Y" disabled={!history.canRedo} onPress={redo} />
    </>
  );
  const exportButton = <Button label="Exportar" style={styles.compact} disabled={clips.length === 0} onPress={openExport} />;

  if (wide) {
    return (
      <View style={styles.wide}>
        <View style={styles.header}>
          <IconButton icon="back" label="Volver" onPress={goBack} />
          <Text variant="heading" numberOfLines={1} style={{ flexShrink: 1, marginRight: space.l }}>
            {project.name}
          </Text>
          {steps}
          <View style={{ flex: 1 }} />
          <Button label="Volver al montaje automático" icon="look" kind="plain" style={styles.compact} onPress={openAuto} />
          {exportButton}
        </View>

        <View style={styles.desk}>
          <View style={{ flex: 1 }}>{preview}</View>
          <ScrollView key={tab} style={styles.panel} contentContainerStyle={[styles.sheet, { paddingTop: space.gutter }]} keyboardShouldPersistTaps="handled">
            <Inset value={space.gutter}>{options}</Inset>
          </ScrollView>
          <EditorRail value={tab} onChange={openTab} studio={engine.canCompose} />
        </View>

        <View style={styles.tray}>
          <View style={styles.bar}>
            <View style={styles.barSide}>
              {tools}
              <View style={styles.rule} />
              {length}
            </View>
            <View style={styles.barMiddle}>
              <Text variant="time" tone="text" style={[styles.time, { textAlign: 'right' }]}>
                {preciseClock(now)}
              </Text>
              {playButton}
              <Text variant="time" tone="faint" style={styles.time}>
                {preciseClock(total)}
              </Text>
            </View>
            <View style={[styles.barSide, { justifyContent: 'flex-end' }]}>
              <Text variant="small" tone={trimming?.limit ? 'text' : 'faint'} numberOfLines={1} style={{ flexShrink: 1, marginRight: space.s }}>
                {guide && clips.length > 0 && !trimming ? 'Recorta con los bordes blancos · Ctrl + rueda acerca' : clipName}
              </Text>
              <IconButton icon="minus" size={16} label="Alejar" keys="-" onPress={() => zoom(0.8)} style={styles.step} />
              <IconButton icon="plus" size={16} label="Acercar" keys="+" onPress={() => zoom(1.25)} style={styles.step} />
            </View>
          </View>
          {timeline}
        </View>
        <FrameSheet project={project} time={frameAt} onClose={() => setFrameAt(null)} />
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, space.s) }]}>
      <View style={styles.header}>
        <IconButton icon="back" label="Volver" onPress={goBack} />
        {steps}
        <View style={{ flex: 1 }} />
        <IconButton icon="look" label="Volver al montaje automático" onPress={openAuto} style={{ marginRight: space.xs }} />
        {exportButton}
      </View>

      {preview}

      <View style={styles.transport}>
        <Text variant="time" tone="text" style={styles.time}>
          {preciseClock(now)}
        </Text>
        {playButton}
        <Text variant="time" tone="faint" style={[styles.time, { textAlign: 'right' }]}>
          {preciseClock(total)}
        </Text>
      </View>

      {timeline}

      {tab === 'cut' ? (
        <>
          {clip && media ? (
            <View style={styles.clipHead}>
              <Text variant="small" tone={trimming?.limit ? 'text' : 'dim'} numberOfLines={1} style={{ flex: 1 }}>
                {clipName}
              </Text>
              {length}
            </View>
          ) : null}
          {!guide || clips.length === 0 ? null : (
            <Text variant="small" tone="faint" style={styles.guide}>
              Arrastra los bordes blancos para recortar. Pellizca para acercar y mantén pulsado un clip para moverlo.
            </Text>
          )}
          {tools}
        </>
      ) : (
        <ScrollView
          key={tab}
          style={{ height: Math.min(onClips ? 210 : 300, window.height * (onClips ? 0.27 : 0.38)), flexGrow: 0 }}
          contentContainerStyle={styles.sheet}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Inset value={space.gutter}>{options}</Inset>
        </ScrollView>
      )}

      <EditorTabs value={tab} onChange={openTab} studio={engine.canCompose} />
      <FrameSheet project={project} time={frameAt} onClose={() => setFrameAt(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wide: { flex: 1, backgroundColor: color.bg },
  desk: { flex: 1, flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  wideStage: { flex: 1, justifyContent: 'center', margin: space.l },
  panel: { width: PANEL, flexGrow: 0, flexShrink: 0, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: color.line },
  tray: { paddingBottom: space.m, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  bar: { height: 54, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.m, gap: space.l },
  barSide: { flex: 1, flexBasis: 0, flexDirection: 'row', alignItems: 'center' },
  barMiddle: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  rule: { width: 1, height: 20, marginHorizontal: space.s, borderRadius: radius.s, backgroundColor: color.line },
  root: { flex: 1, backgroundColor: color.bg, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  header: { height: 52, flexDirection: 'row', alignItems: 'center', paddingLeft: space.s, paddingRight: space.gutter },
  compact: { height: 36, paddingHorizontal: 16 },
  stage: { flex: 1, justifyContent: 'center', marginVertical: space.s, minHeight: 120 },
  empty: { alignItems: 'center', gap: space.s, paddingHorizontal: space.xxl },
  transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.gutter },
  time: { width: 80 },
  clipHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.gutter, height: 44 },
  guide: { paddingHorizontal: space.gutter, paddingBottom: space.s },
  step: { width: 36, height: 36 },
  length: { minWidth: 48, textAlign: 'center' },
  sheet: { paddingHorizontal: space.gutter, paddingTop: space.s, paddingBottom: space.xl, gap: space.l },
});
