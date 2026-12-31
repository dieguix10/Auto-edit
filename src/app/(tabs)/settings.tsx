import Constants from 'expo-constants';
import { View } from 'react-native';

import { bytes, plural } from '@/core/format';
import { traitLiked } from '@/core/story';
import { habits } from '@/core/taste';
import { usePreferences } from '@/data/preferences';
import { projectBytes, useRecentProjects } from '@/data/projects';
import { useTaste } from '@/data/taste';
import { engine } from '@/engine/engine';
import { Button } from '@/ui/Button';
import { FormatPicker } from '@/ui/FormatPicker';
import { useInstall } from '@/ui/install';
import { router } from '@/ui/nav';
import { Notice } from '@/ui/Notice';
import { Group, Row, Section } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { TabPage } from '@/ui/TabPage';
import { Text } from '@/ui/Text';
import { Toggle } from '@/ui/Toggle';
import { space } from '@/ui/theme';
import { useWide } from '@/ui/wide';

/** Lo que hace el teclado en el editor de vídeo. */
const SHORTCUTS: [string, string][] = [
  ['Reproducir o parar', 'Espacio'],
  ['Dividir el clip', 'S'],
  ['Eliminar el clip', 'Supr'],
  ['Duplicar el clip', 'Ctrl + D'],
  ['Moverse una décima', '← →'],
  ['Moverse un segundo', 'Mayús + ← →'],
  ['Acercar o alejar la línea de tiempo', '+ −'],
  ['Deshacer y rehacer', 'Ctrl + Z, Ctrl + Y'],
  ['Exportar', 'Ctrl + E'],
];

export default function Settings() {
  const { format, resolution, fps, set } = usePreferences();
  const projects = useRecentProjects();
  const wide = useWide();
  const install = useInstall();
  const used = projects.reduce((sum, p) => sum + projectBytes(p), 0);
  return (
    <TabPage title="Ajustes">
      <Section title="Formato por defecto">
        <FormatPicker value={format} onChange={(v) => set({ format: v })} />
        <Text variant="small" tone="faint">
          Los estilos y las plantillas traen el suyo.
        </Text>
      </Section>
      <Section title="Calidad de exportación">
        <Segmented
          label="Resolución"
          value={resolution}
          onChange={(v) => set({ resolution: v })}
          options={[
            { value: '720p', label: '720p' },
            { value: '1080p', label: '1080p' },
          ]}
        />
        <Segmented
          label="Fotogramas por segundo"
          value={fps}
          onChange={(v) => set({ fps: v })}
          options={[
            { value: 24, label: '24 fps' },
            { value: 25, label: '25 fps' },
            { value: 30, label: '30 fps' },
            ...(engine.canCompose ? [{ value: 60 as const, label: '60 fps' }] : []),
          ]}
        />
      </Section>
      <Learned />
      {wide ? (
        <Section title="Atajos del editor">
          <Group>
            {SHORTCUTS.map(([what, keys], i) => (
              <Row key={what} title={what} value={keys} last={i === SHORTCUTS.length - 1} />
            ))}
          </Group>
        </Section>
      ) : null}
      <Section title="Aplicación">
        <Group>
          {install ? <Row title="Instalar en este ordenador" detail="Se abre en su propia ventana, como un programa más" onPress={install} /> : null}
          <Row title="Almacenamiento" value={bytes(used)} onPress={() => router.push('/storage')} />
          <Row title="Privacidad" onPress={() => router.push('/privacy')} />
          <Row title="Qué hace y qué no" onPress={() => router.push('/capabilities')} />
          <Row title="Motor de vídeo" detail={engine.label} />
          <Row title="Versión" value={Constants.expoConfig?.version ?? '0.1.0'} last />
        </Group>
      </Section>
      {engine.limitation ? <Notice>{engine.limitation}</Notice> : null}
    </TabPage>
  );
}

/** Lo que se ha aprendido, a la vista y con la opción de borrarlo. */
function Learned() {
  const { taste, enabled, setEnabled, forget } = useTaste();
  const known = habits(taste);
  const list = (likes: boolean) => known.filter((h) => h.likes === likes).map((h) => traitLiked(h.trait)).join(', ');
  return (
    <Section title="Tu forma de editar">
      <View style={{ gap: space.m }}>
        <Toggle label="Aprender de mis cambios" detail="Compara lo que propone con lo que exportas" value={enabled} onChange={setEnabled} />
        <Text variant="small" tone="faint">
          {taste.projects === 0
            ? 'Todavía no ha aprendido nada. Empezará cuando exportes un montaje automático.'
            : known.length === 0
              ? `Ha mirado ${plural(taste.projects, 'montaje', 'montajes')}. Aún no ve una costumbre clara.`
              : [list(true) && `Sueles conservar: ${list(true)}.`, list(false) && `Sueles quitar: ${list(false)}.`].filter(Boolean).join(' ')}
        </Text>
        {taste.projects > 0 ? <Button label="Borrar lo aprendido" kind="secondary" onPress={forget} /> : null}
      </View>
    </Section>
  );
}
