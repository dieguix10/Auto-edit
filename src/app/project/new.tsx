import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { LOOKS } from '@/core/color';
import { clock, dayMonth, plural } from '@/core/format';
import { layOut } from '@/core/planner';
import { basicOnly, changeDuration, DURATIONS, makeSettings, STYLES, TRANSITIONS } from '@/core/styles';
import { STARTS, TEMPLATES } from '@/core/templates';
import type { EditSettings, MediaItem, StyleId } from '@/core/types';
import { deleteFile } from '@/data/mediaStore';
import { usePreferences } from '@/data/preferences';
import { usePresets } from '@/data/presets';
import { useProjects } from '@/data/projects';
import { engine } from '@/engine/engine';
import { CopyNotice } from '@/features/media/CopyNotice';
import { Adapting } from '@/features/media/Adapting';
import { takeChosen } from '@/features/media/handoff';
import { MaterialCell } from '@/features/media/MaterialCell';
import { describe, preparesVideos, type Wanted } from '@/features/media/openLibrary';
import { pickMedia, type Adaptation } from '@/features/media/pickMedia';
import { Trouble } from '@/features/media/Trouble';
import { useCover, type Coverable } from '@/features/media/useCover';
import { errorMessage } from '@/engine/types';
import { Button } from '@/ui/Button';
import { useDrop } from '@/ui/drop';
import { FormatPicker } from '@/ui/FormatPicker';
import { LANDING } from '@/ui/hero';
import { Icon } from '@/ui/Icon';
import { Loader } from '@/ui/Loader';
import { router } from '@/ui/nav';
import { Notice } from '@/ui/Notice';
import { ASIDE, Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { Sweep } from '@/ui/Sweep';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, font, radius, space } from '@/ui/theme';
import { useEvent } from '@/ui/useEvent';
import { columnsIn, useRoom, useWide } from '@/ui/wide';

const COLUMNS = 3;
const MOST = 1160;

/** Algunos navegadores solo enseñan un tipo de archivo cuando se piden los dos: así siempre hay salida. */
const ONLY = [
  { want: 'photos', label: 'Solo fotos', icon: 'photos' },
  { want: 'videos', label: 'Solo vídeos', icon: 'film' },
] as const;

export default function NewProject() {
  const params = useLocalSearchParams<{ template?: string; preset?: string; style?: string; start?: string }>();
  const presets = usePresets((s) => s.presets);
  const defaultFormat = usePreferences((s) => s.format);
  const start = STARTS.find((s) => s.id === params.start);
  const [template] = useState((): (Coverable & { summary?: string }) | null => {
    const found = TEMPLATES.find((t) => t.id === params.template) ?? presets.find((p) => p.id === params.preset);
    if (found) return found;
    const style = params.style && params.style in STYLES ? STYLES[params.style as StyleId] : null;
    return style && { id: `style-${style.id}`, name: style.name, summary: style.promise, settings: makeSettings({ style: style.id }) };
  });
  const manual = start?.id === 'manual';
  const title = template?.name ?? start?.name ?? 'Nuevo proyecto';
  const { create, update } = useProjects.getState();

  const [name, setName] = useState('');
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [settings, setSettings] = useState<EditSettings>(() => {
    const first = template?.settings ?? (start ?? STARTS[0]).settings(defaultFormat);
    return engine.canCompose ? first : basicOnly(first);
  });
  const [importing, setImporting] = useState<{ total: number; done: number } | null>(null);
  /** 'waiting': iOS está preparando lo elegido. 'missed': se ha rendido sin decir nada. */
  const [handover, setHandover] = useState<'waiting' | 'missed' | null>(null);
  const [adapting, setAdapting] = useState<Adaptation | null>(null);
  const [problems, setProblems] = useState<{ count: number; lines: string[] } | null>(null);

  const [today] = useState(() => dayMonth(Date.now()));

  const wide = useWide();
  const room = useRoom(MOST);
  const cell = wide ? columnsIn(room - ASIDE, 128, space.s).cell : (room - space.s * (COLUMNS - 1)) / COLUMNS;
  const placeholder = `${start ? { auto: 'Montaje', manual: 'Montaje', talk: 'Vídeo hablado', photos: 'Fotos' }[start.id] : (template?.name ?? 'Montaje')} ${today}`;
  const footage = media.reduce((sum, m) => sum + m.duration, 0);

  // Si se sale sin crear el proyecto, las copias importadas sobran.
  const draft = useRef<{ media: MediaItem[]; kept: boolean }>({ media: [], kept: false });
  useEffect(() => {
    draft.current.media = media;
  }, [media]);
  // Al salir de la pantalla, una conversión a medias ya no le sirve a nadie.
  const skip = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    skip.current = adapting?.skip;
  }, [adapting]);
  useEffect(() => () => skip.current?.(), []);
  useEffect(() => {
    const ref = draft.current;
    ref.kept = false;
    return () => {
      if (!ref.kept) ref.media.forEach((m) => void deleteFile(m.ref));
    };
  }, []);

  const usual: Wanted = start?.id === 'photos' ? 'photos' : 'all';
  const add = async (want: Wanted, chosen?: ReturnType<typeof takeChosen>) => {
    setProblems(null);
    const asked = Date.now();
    const slow = preparesVideos && want !== 'photos';
    setHandover(slow ? 'waiting' : null);
    try {
      const report = await pickMedia(want, media, {
        onStart: (total) => {
          setHandover(null);
          setImporting({ total, done: 0 });
        },
        onStep: (done) => setImporting((s) => s && { ...s, done }),
        onItem: (item) => setMedia((list) => [...list, item]),
        onAdapt: setAdapting,
      }, chosen ?? undefined);
      // Quien solo se arrepiente cierra enseguida; quien ha elegido un vídeo tarda más.
      if (!report) setHandover(slow && Date.now() - asked > 5000 ? 'missed' : null);
      if (report?.rejected) setProblems({ count: report.rejected, lines: report.problems });
    } catch (error) {
      setHandover(null);
      setProblems({ count: 1, lines: [errorMessage(error)] });
    } finally {
      setImporting(null);
    }
  };

  // Quien viene de la portada ya tiene la galería abierta.
  const collect = useEvent(() => {
    const chosen = takeChosen();
    if (chosen) void add(usual, chosen);
  });
  useEffect(() => collect(), [collect]);

  useDrop(importing ? null : (files) => void add('all', describe(files)));

  const removeItem = (item: MediaItem) => {
    setMedia((list) => list.filter((m) => m.id !== item.id));
    void deleteFile(item.ref);
  };

  const inLog = engine.canCompose && media.some((m) => m.log);

  const next = () => {
    draft.current.kept = true;
    const { color: tone } = settings;
    // Se convierte y nada más; el color sigue siendo el del estilo.
    const chosen: EditSettings = inLog && tone.log === undefined ? { ...settings, color: { ...tone, log: { id: 'natural', amount: 1 } } } : settings;
    const project = create(name.trim() || placeholder, chosen, media);
    if (manual) update(project.id, { timeline: layOut(media) });
    router.replace(manual ? `/project/${project.id}/editor` : `/project/${project.id}/auto`);
  };

  const material = (
    <>
      {template ? <Intro template={template} /> : null}
      <Section
        title="Material"
        aside={media.length > 0 ? `${plural(media.length, 'archivo', 'archivos')}${footage > 0 ? ` · ${clock(footage)}` : ''}` : undefined}
      >
        {media.length === 0 && !importing ? (
          <Tap onPress={() => void add(usual)} style={[styles.empty, wide && styles.zone]} accessibilityLabel="Elegir vídeos y fotos">
            <View style={styles.plus}>
              <Icon name="plus" size={22} tint={color.onLight} />
            </View>
            <View style={{ alignItems: 'center', gap: 2 }}>
              <Text variant="heading">{start?.ask ?? 'Elige vídeos y fotos'}</Text>
              <Text variant="small" tone="faint">
                {wide ? 'O arrástralos hasta esta ventana' : 'Puedes marcar varios a la vez'}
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
                <Sweep times="infinite" />
                <Loader size={26} label="Añadiendo archivos" />
                <Text variant="small" tone="faint">
                  {importing.done} de {importing.total}
                </Text>
              </View>
            ) : (
              <Tap onPress={() => void add(usual)} accessibilityLabel="Añadir más archivos" style={[styles.add, { width: cell, height: cell }]}>
                <Icon name="plus" size={22} tint={color.dim} />
              </Tap>
            )}
          </View>
        )}
        {adapting ? <Adapting {...adapting} /> : null}
        <CopyNotice />
        {media.length > 0 ? (
          <Text variant="small" tone="faint">
            Toca un archivo para marcarlo como imprescindible o quitarlo.
          </Text>
        ) : null}
        {importing ? null : (
          <View style={styles.only}>
            {ONLY.map((o) => (
              <Tap key={o.want} onPress={() => void add(o.want)} style={styles.onlyItem} accessibilityLabel={`Añadir ${o.label.toLowerCase()}`}>
                <Icon name={o.icon} size={18} tint={color.dim} />
                <Text variant="label">{o.label}</Text>
              </Tap>
            ))}
          </View>
        )}
        {inLog ? <Notice title="Grabado en Apple Log">Se le pondrá la LUT «Natural» para que no se vea gris. En Color hay veinte más.</Notice> : null}
        {handover === 'waiting' ? (
          <Notice busy title="Esperando a que el iPhone entregue el vídeo">
            Los que grabas con la cámara los prepara antes de dárselos a AutoCut. Si es largo o en 4K puede tardar un minuto o más: no cambies de app.
          </Notice>
        ) : handover === 'missed' ? (
          <Notice title="No ha llegado ningún vídeo">
            Si habías elegido uno, el iPhone no ha podido prepararlo. Suele pasar cuando está en iCloud o queda poco espacio. Ábrelo antes en Fotos hasta que se vea nítido y vuelve a probar. Si sigue
            igual, en Fotos toca Compartir › Guardar en Archivos y elígelo aquí desde Archivos.
          </Notice>
        ) : null}
        {problems ? <Trouble {...problems} /> : null}
      </Section>
    </>
  );

  return (
    <Screen
      title={title}
      most={MOST}
      side={material}
      footer={<Button label={manual ? 'Abrir el editor' : 'Continuar'} onPress={next} disabled={media.length === 0 || importing != null} />}
    >
      <Section title="Formato de salida">
        <FormatPicker value={settings.format} onChange={(format) => setSettings({ ...settings, format })} />
      </Section>

      {manual ? null : (
        <Section title="Duración aproximada">
          <Segmented label="Duración" options={DURATIONS} value={settings.targetDuration} onChange={(d) => setSettings(changeDuration(settings, d))} />
        </Section>
      )}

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

/** Recuerda qué se ha elegido y qué trae puesto. */
function Intro({ template }: { template: Coverable & { summary?: string } }) {
  const cover = useCover(template);
  const { music, transition, transitions, color: look, title } = template.settings;
  const facts = engine.canCompose
    ? [
        music ? `Música ${music.name}` : 'Sin música',
        transitions === 'none' ? 'Cortes limpios' : transition === 'mixed' ? 'Transiciones variadas' : TRANSITIONS[transition].name,
        look.look === 'natural' ? null : `Color ${LOOKS[look.look].name}`,
        title ? 'Con título' : null,
      ].filter(Boolean)
    : [];
  return (
    <View style={styles.intro}>
      <View nativeID={LANDING} style={styles.cover}>
        <Image source={cover} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="title">{template.summary ?? 'Tu estilo guardado'}</Text>
        <Text variant="small" tone="dim">
          {facts.join(' · ')}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { flexDirection: 'row', alignItems: 'center', gap: space.l },
  cover: { width: 84, height: 105, borderRadius: radius.m, overflow: 'hidden', backgroundColor: color.raised },
  empty: { height: 208, borderRadius: radius.l, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center', gap: space.l },
  zone: { height: 300, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.16)' },
  plus: { width: 48, height: 48, borderRadius: radius.full, backgroundColor: color.text, alignItems: 'center', justifyContent: 'center' },
  only: { flexDirection: 'row', gap: space.s },
  onlyItem: { flex: 1, height: 46, borderRadius: radius.m, backgroundColor: color.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  add: { borderRadius: radius.s, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center', gap: space.s },
  input: { height: 50, borderRadius: radius.m, backgroundColor: color.surface, paddingHorizontal: space.l, color: color.text, fontFamily: font.regular, fontSize: 16 },
});
