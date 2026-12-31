import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { feature } from '@/core/features';
import { clock, plural } from '@/core/format';
import { lutOf } from '@/core/log';
import { changeDuration, changeStyle, DURATIONS } from '@/core/styles';
import type { EditSettings, MediaItem } from '@/core/types';
import { usePresets } from '@/data/presets';
import { useProject, useProjects } from '@/data/projects';
import { engine } from '@/engine/engine';
import { MaterialCell } from '@/features/media/MaterialCell';
import { ProjectMenu } from '@/features/media/ProjectMenu';
import { CaptionOption } from '@/features/studio/CaptionOption';
import { ColorPanel } from '@/features/studio/ColorPanel';
import { describe } from '@/features/studio/describe';
import { EffectsPanel } from '@/features/studio/EffectsPanel';
import { MusicPanel } from '@/features/studio/MusicPanel';
import { RhythmPanel, SearchPanel } from '@/features/studio/RulesPanel';
import { SoundPanel } from '@/features/studio/SoundPanel';
import { StylePicker } from '@/features/studio/StylePicker';
import { TitlePanel } from '@/features/studio/TitlePanel';
import { TransitionPanel } from '@/features/studio/TransitionPanel';
import { Button, IconButton } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { Fold } from '@/ui/Fold';
import { FormatPicker } from '@/ui/FormatPicker';
import { success } from '@/ui/haptics';
import { router } from '@/ui/nav';
import { NotFound } from '@/ui/NotFound';
import { Notice } from '@/ui/Notice';
import { Screen } from '@/ui/Screen';
import { Group, Pending, Row, Section } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { Sheet } from '@/ui/Sheet';
import { Strip } from '@/ui/Strip';
import { Text } from '@/ui/Text';
import { color, font, radius, space } from '@/ui/theme';
import { useWide } from '@/ui/wide';

type Panel = 'captions' | 'music' | 'sound' | 'transitions' | 'color' | 'effects' | 'title' | 'search' | 'rhythm';

export default function AutoEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const project = useProject(id);
  const update = useProjects((s) => s.update);
  const [confirming, setConfirming] = useState(false);
  const [open, setOpen] = useState<Panel | null>(null);
  const [saving, setSaving] = useState(false);
  const [menu, setMenu] = useState(false);
  const wide = useWide();
  if (!project) return <NotFound />;

  const { settings, media } = project;
  const footage = media.reduce((sum, m) => sum + m.duration, 0);
  const replace = (next: EditSettings) => update(project.id, { settings: next });
  const set = (patch: Partial<EditSettings>) => replace({ ...settings, ...patch });
  const setUse = (item: MediaItem, use: MediaItem['use']) => update(project.id, { media: media.map((m) => (m.id === item.id ? { ...m, use } : m)) });
  const start = () => router.push(`/project/${project.id}/processing`);

  const panel = { settings, set, drag: set };
  const fold = (name: Panel) => ({ open: open === name, onToggle: () => setOpen(open === name ? null : name), value: describe[name](settings) });
  const cover = media.find((m) => m.use !== 'skip') ?? media[0];
  const sample = { media: cover, time: (cover?.duration ?? 0) / 2, log: lutOf(cover, media, settings.color) };

  const style = (
    <Section title="Estilo">
      <StylePicker
        settings={settings}
        auto={engine.canCompose}
        onChange={(s) => {
          if (!s) set({ autoStyle: true });
          else replace({ ...(engine.canCompose ? changeStyle(settings, s) : { ...settings, style: s }), autoStyle: false });
        }}
      />
    </Section>
  );
  const material = (
    <Section title="Material" aside={`${plural(media.length, 'archivo', 'archivos')} · ${clock(footage)}`}>
      <Strip>
        {media.map((m) => (
          <MaterialCell key={m.id} media={m} size={84} onChange={(use) => setUse(m, use)} />
        ))}
      </Strip>
      <Text variant="small" tone="faint">
        Toca un archivo para marcarlo como imprescindible o dejarlo fuera.
      </Text>
    </Section>
  );

  return (
    <Screen
      title={project.name}
      most={1160}
      side={
        wide ? (
          <>
            {style}
            {material}
          </>
        ) : undefined
      }
      action={<IconButton icon="more" label="Más opciones del proyecto" onPress={() => setMenu(true)} />}
      footer={<Button label={project.timeline ? 'Volver a montar' : 'Crear montaje'} onPress={() => (project.timeline ? setConfirming(true) : start())} />}
    >
      {wide ? null : style}

      <Section title="Duración">
        <Segmented label="Duración" options={DURATIONS} value={settings.targetDuration} onChange={(d) => replace(changeDuration(settings, d))} />
      </Section>

      <Section title="Formato">
        <FormatPicker value={settings.format} onChange={(format) => set({ format })} />
      </Section>

      <Section title="A tu gusto">
        {settings.autoStyle ? (
          <Text variant="small" tone="faint">
            Lo que cambies aquí se respeta. El resto lo pondrá el estilo que elija.
          </Text>
        ) : null}
        <View style={{ gap: space.s }}>
          {engine.canCompose ? (
            <>
              <Fold icon="music" title="Música" {...fold('music')}>
                <MusicPanel {...panel} rules />
              </Fold>
              <Fold icon="sound" title="Efectos de sonido" {...fold('sound')}>
                <SoundPanel {...panel} />
              </Fold>
            </>
          ) : null}
          <Fold icon="cuts" title="Transiciones" {...fold('transitions')}>
            <TransitionPanel {...panel} kinds={engine.canCompose} />
          </Fold>
          {engine.canCompose ? (
            <>
              <Fold icon="color" title="Color" {...fold('color')}>
                <ColorPanel {...panel} sample={sample} media={media} />
              </Fold>
              <Fold icon="effects" title="Efectos" {...fold('effects')}>
                <EffectsPanel {...panel} sample={sample} />
              </Fold>
              <Fold icon="captions" title="Título" {...fold('title')}>
                <TitlePanel {...panel} />
              </Fold>
            </>
          ) : null}
          {engine.speech ? (
            <Fold icon="subtitles" title="Subtítulos" {...fold('captions')}>
              <CaptionOption {...panel} />
            </Fold>
          ) : null}
          <Fold icon="star" title="Qué buscar" {...fold('search')}>
            <SearchPanel {...panel} />
          </Fold>
          <Fold icon="clip" title="Ritmo y orden" {...fold('rhythm')}>
            <RhythmPanel {...panel} />
          </Fold>
        </View>
        <Button label="Guardar como estilo propio" icon="bookmark" kind="plain" onPress={() => setSaving(true)} />
      </Section>

      {wide ? null : material}

      {engine.canCompose ? null : (
        <Group>
          <Row title={feature('music').name} detail="Todavía no está en el motor del iPhone." dimmed right={<Pending />} />
          <Row title={feature('subtitles').name} detail="Todavía no está en el motor del iPhone." dimmed right={<Pending />} last />
        </Group>
      )}

      {engine.limitation ? <Notice>{engine.limitation}</Notice> : null}

      {menu ? <ProjectMenu project={project} onClose={() => setMenu(false)} onRemoved={() => router.dismissTo('/')} /> : null}
      <SaveSheet visible={saving} settings={settings} onClose={() => setSaving(false)} />
      <ConfirmSheet
        visible={confirming}
        title="¿Volver a montar?"
        message="Se creará una línea de tiempo nueva con estos ajustes. Perderás los cortes que hayas hecho a mano."
        action="Sustituir el montaje"
        onConfirm={start}
        onClose={() => setConfirming(false)}
      />
    </Screen>
  );
}

function SaveSheet({ visible, settings, onClose }: { visible: boolean; settings: EditSettings; onClose: () => void }) {
  const save = usePresets((s) => s.save);
  const [name, setName] = useState('');
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={styles.saveText}>
        <Text variant="title">Guardar estilo</Text>
        <Text tone="dim">Lo tendrás en Plantillas para otros proyectos. No incluye el texto del título ni los archivos que hayas importado.</Text>
      </View>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Nombre del estilo"
        placeholderTextColor={color.faint}
        accessibilityLabel="Nombre del estilo"
        maxLength={40}
        style={styles.input}
      />
      <Button
        label="Guardar"
        disabled={!name.trim()}
        onPress={() => {
          save(name.trim(), settings);
          success();
          setName('');
          onClose();
        }}
      />
      <Button label="Cancelar" kind="plain" onPress={onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  saveText: { gap: space.s, paddingBottom: space.m, paddingTop: space.s },
  input: { height: 50, borderRadius: radius.m, backgroundColor: color.raised, paddingHorizontal: space.l, color: color.text, fontFamily: font.regular, fontSize: 16, marginBottom: space.s },
});
