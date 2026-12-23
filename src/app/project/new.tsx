import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';

import { clock, dayMonth, plural } from '@/core/format';
import { basicOnly, changeDuration, DURATIONS, makeSettings, TEMPLATES } from '@/core/styles';
import type { EditSettings, MediaItem } from '@/core/types';
import { deleteFile } from '@/data/mediaStore';
import { usePreferences } from '@/data/preferences';
import { usePresets } from '@/data/presets';
import { useProjects } from '@/data/projects';
import { engine } from '@/engine/engine';
import { MaterialCell } from '@/features/media/MaterialCell';
import { pickMedia } from '@/features/media/pickMedia';
import { errorMessage } from '@/engine/types';
import { Button } from '@/ui/Button';
import { FormatPicker } from '@/ui/FormatPicker';
import { Icon } from '@/ui/Icon';
import { Notice } from '@/ui/Notice';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, font, MAX_WIDTH, radius, space } from '@/ui/theme';

const COLUMNS = 3;

export default function NewProject() {
  const params = useLocalSearchParams<{ template?: string; preset?: string }>();
  const presets = usePresets((s) => s.presets);
  const template = TEMPLATES.find((t) => t.id === params.template) ?? presets.find((p) => p.id === params.preset);
  const defaultFormat = usePreferences((s) => s.format);
  const create = useProjects((s) => s.create);

  const [name, setName] = useState('');
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [settings, setSettings] = useState<EditSettings>(() => {
    const start = template?.settings ?? makeSettings({ style: 'cinematic', format: defaultFormat });
    return engine.canCompose ? start : basicOnly(start);
  });
  const [importing, setImporting] = useState<{ total: number; done: number } | null>(null);
  const [problems, setProblems] = useState<string[]>([]);

  const [today] = useState(() => dayMonth(Date.now()));

  const { width } = useWindowDimensions();
  const cell = (Math.min(width, MAX_WIDTH) - space.gutter * 2 - space.s * (COLUMNS - 1)) / COLUMNS;
  const placeholder = `${template?.name ?? 'Montaje'} ${today}`;
  const footage = media.reduce((sum, m) => sum + m.duration, 0);

  // Si se sale sin crear el proyecto, las copias importadas sobran.
  const draft = useRef<{ media: MediaItem[]; kept: boolean }>({ media: [], kept: false });
  useEffect(() => {
    draft.current.media = media;
  }, [media]);
  useEffect(() => {
    const ref = draft.current;
    ref.kept = false;
    return () => {
      if (!ref.kept) ref.media.forEach((m) => void deleteFile(m.ref));
    };
  }, []);

  const add = async () => {
    setProblems([]);
    try {
      const report = await pickMedia(
        media,
        (total) => setImporting({ total, done: 0 }),
        (item) => {
          setMedia((list) => [...list, item]);
          setImporting((s) => s && { ...s, done: s.done + 1 });
        },
      );
      if (report) setProblems(report.problems);
    } catch (error) {
      setProblems([errorMessage(error)]);
    } finally {
      setImporting(null);
    }
  };

  const removeItem = (item: MediaItem) => {
    setMedia((list) => list.filter((m) => m.id !== item.id));
    void deleteFile(item.ref);
  };

  const next = () => {
    draft.current.kept = true;
    const project = create(name.trim() || placeholder, settings, media);
    router.replace(`/project/${project.id}/auto`);
  };

  return (
    <Screen
      title={template ? template.name : 'Nuevo proyecto'}
      footer={<Button label="Continuar" onPress={next} disabled={media.length === 0 || importing != null} />}
    >
      <Section
        title="Material"
        aside={media.length > 0 ? `${plural(media.length, 'archivo', 'archivos')}${footage > 0 ? ` · ${clock(footage)}` : ''}` : undefined}
      >
        {media.length === 0 && !importing ? (
          <Tap onPress={add} style={styles.empty} accessibilityLabel="Elegir vídeos y fotos">
            <View style={styles.plus}>
              <Icon name="plus" size={22} tint={color.onLight} />
            </View>
            <View style={{ alignItems: 'center', gap: 2 }}>
              <Text variant="heading">Elige vídeos y fotos</Text>
              <Text variant="small" tone="faint">
                Puedes marcar varios a la vez
              </Text>
            </View>
          </Tap>
        ) : (
          <View style={styles.grid}>
            {media.map((m) => (
              <MaterialCell
                key={m.id}
                media={m}
                size={cell}
                onChange={(use) => setMedia((list) => list.map((x) => (x.id === m.id ? { ...x, use } : x)))}
                onRemove={() => removeItem(m)}
              />
            ))}
            {importing ? (
              <View style={[styles.add, { width: cell, height: cell }]}>
                <ActivityIndicator color={color.dim} />
                <Text variant="small" tone="faint">
                  {importing.done} de {importing.total}
                </Text>
              </View>
            ) : (
              <Tap onPress={add} accessibilityLabel="Añadir más archivos" style={[styles.add, { width: cell, height: cell }]}>
                <Icon name="plus" size={22} tint={color.dim} />
              </Tap>
            )}
          </View>
        )}
        {media.length > 0 ? (
          <Text variant="small" tone="faint">
            Toca un archivo para marcarlo como imprescindible o quitarlo.
          </Text>
        ) : null}
        {problems.length > 0 ? (
          <Notice kind="error" title={problems.length === 1 ? 'Un archivo no se ha añadido' : `${problems.length} archivos no se han añadido`}>
            {problems.join('\n')}
          </Notice>
        ) : null}
      </Section>

      <Section title="Formato de salida">
        <FormatPicker value={settings.format} onChange={(format) => setSettings({ ...settings, format })} />
      </Section>

      <Section title="Duración aproximada">
        <Segmented label="Duración" options={DURATIONS} value={settings.targetDuration} onChange={(d) => setSettings(changeDuration(settings, d))} />
      </Section>

      <Section title="Nombre">
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={placeholder}
          placeholderTextColor={color.faint}
          accessibilityLabel="Nombre del proyecto"
          maxLength={60}
          returnKeyType="done"
          style={styles.input}
        />
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  empty: { height: 208, borderRadius: radius.l, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center', gap: space.l },
  plus: { width: 48, height: 48, borderRadius: radius.full, backgroundColor: color.text, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  add: { borderRadius: radius.s, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center', gap: space.s },
  input: { height: 50, borderRadius: radius.m, backgroundColor: color.surface, paddingHorizontal: space.l, color: color.text, fontFamily: font.regular, fontSize: 16 },
});
