import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { feature } from '@/core/features';
import { clock, plural } from '@/core/format';
import { changeDuration, changeStyle, DURATIONS, STYLE_ORDER, STYLES } from '@/core/styles';
import type { EditSettings, MediaItem, StyleId } from '@/core/types';
import { usePresets } from '@/data/presets';
import { useProject, useProjects } from '@/data/projects';
import { engine } from '@/engine/engine';
import { MaterialCell } from '@/features/media/MaterialCell';
import { ColorPanel } from '@/features/studio/ColorPanel';
import { describe } from '@/features/studio/describe';
import { MusicPanel } from '@/features/studio/MusicPanel';
import { RhythmPanel, SearchPanel } from '@/features/studio/RulesPanel';
import { TitlePanel } from '@/features/studio/TitlePanel';
import { TransitionPanel } from '@/features/studio/TransitionPanel';
import { Button } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { Fold } from '@/ui/Fold';
import { FormatPicker } from '@/ui/FormatPicker';
import { success, tick } from '@/ui/haptics';
import { NotFound } from '@/ui/NotFound';
import { Notice } from '@/ui/Notice';
import { RhythmStrip } from '@/ui/RhythmStrip';
import { Screen } from '@/ui/Screen';
import { Group, Pending, Row, Section } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { Sheet } from '@/ui/Sheet';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, font, radius, space } from '@/ui/theme';

type Panel = 'music' | 'transitions' | 'color' | 'title' | 'search' | 'rhythm';

export default function AutoEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const project = useProject(id);
  const update = useProjects((s) => s.update);
  const [confirming, setConfirming] = useState(false);
  const [open, setOpen] = useState<Panel | null>(null);
  const [saving, setSaving] = useState(false);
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

  return (
    <Screen
      title={project.name}
      footer={<Button label={project.timeline ? 'Volver a montar' : 'Crear montaje'} onPress={() => (project.timeline ? setConfirming(true) : start())} />}
    >
      <Section title="Estilo">
        <View style={styles.styles} accessibilityRole="radiogroup" accessibilityLabel="Estilo">
          {STYLE_ORDER.map((s) => (
            <StyleCard key={s} id={s} active={settings.style === s} settings={settings} onPress={() => replace(engine.canCompose ? changeStyle(settings, s) : { ...settings, style: s })} />
          ))}
        </View>
      </Section>

      <Section title="Duración">
        <Segmented label="Duración" options={DURATIONS} value={settings.targetDuration} onChange={(d) => replace(changeDuration(settings, d))} />
      </Section>

      <Section title="Formato">
        <FormatPicker value={settings.format} onChange={(format) => set({ format })} />
      </Section>

      <Section title="A tu gusto">
        <View style={{ gap: space.s }}>
          {engine.canCompose ? (
            <Fold icon="music" title="Música" {...fold('music')}>
              <MusicPanel {...panel} rules />
            </Fold>
          ) : null}
          <Fold icon="cuts" title="Transiciones" {...fold('transitions')}>
            <TransitionPanel {...panel} kinds={engine.canCompose} />
          </Fold>
          {engine.canCompose ? (
            <>
              <Fold icon="color" title="Color" {...fold('color')}>
                <ColorPanel {...panel} sample={{ media: cover, time: cover.duration / 2 }} />
              </Fold>
              <Fold icon="captions" title="Título" {...fold('title')}>
                <TitlePanel {...panel} />
              </Fold>
            </>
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

      <Section title="Material" aside={`${plural(media.length, 'archivo', 'archivos')} · ${clock(footage)}`}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s }}>
          {media.map((m) => (
            <MaterialCell key={m.id} media={m} size={84} onChange={(use) => setUse(m, use)} />
          ))}
        </ScrollView>
        <Text variant="small" tone="faint">
          Toca un archivo para marcarlo como imprescindible o dejarlo fuera.
        </Text>
      </Section>

      <Group>
        {engine.canCompose ? null : <Row title={feature('music').name} detail="Todavía no está en el motor del iPhone." dimmed right={<Pending />} />}
        <Row title={feature('subtitles').name} detail={feature('subtitles').detail} dimmed right={<Pending />} last />
      </Group>

      {engine.limitation ? <Notice>{engine.limitation}</Notice> : null}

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

function StyleCard({ id, active, settings, onPress }: { id: StyleId; active: boolean; settings: EditSettings; onPress: () => void }) {
  const style = STYLES[id];
  return (
    <Tap
      accessibilityRole="radio"
      accessibilityState={{ checked: active }}
      onPress={() => {
        tick();
        onPress();
      }}
      style={[styles.card, active && styles.active]}
    >
      <View style={{ gap: 2, flex: 1 }}>
        <Text variant="label" tone={active ? 'text' : 'dim'}>
          {style.name}
        </Text>
        <Text variant="small" tone={active ? 'dim' : 'faint'}>
          {style.summary}
        </Text>
      </View>
      <RhythmStrip style={id} transitions={settings.transitions} pace={active ? settings.pace : 1} height={12} active={active} />
    </Tap>
  );
}

function SaveSheet({ visible, settings, onClose }: { visible: boolean; settings: EditSettings; onClose: () => void }) {
  const save = usePresets((s) => s.save);
  const [name, setName] = useState('');
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={styles.saveText}>
        <Text variant="title">Guardar estilo</Text>
        <Text tone="dim">Lo tendrás en Plantillas para otros proyectos. No incluye el título ni la música o la LUT que hayas importado.</Text>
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
  styles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  card: { flexGrow: 1, flexBasis: '46%', minHeight: 126, paddingVertical: 14, paddingHorizontal: 12, borderRadius: radius.m, backgroundColor: color.surface, gap: space.m, borderWidth: 1, borderColor: 'transparent' },
  active: { backgroundColor: color.raised, borderColor: color.line },
  saveText: { gap: space.s, paddingBottom: space.m, paddingTop: space.s },
  input: { height: 50, borderRadius: radius.m, backgroundColor: color.raised, paddingHorizontal: space.l, color: color.text, fontFamily: font.regular, fontSize: 16, marginBottom: space.s },
});
