import Constants from 'expo-constants';
import { router } from 'expo-router';

import { bytes } from '@/core/format';
import { usePreferences } from '@/data/preferences';
import { projectBytes, useRecentProjects } from '@/data/projects';
import { engine } from '@/engine/engine';
import { FormatPicker } from '@/ui/FormatPicker';
import { Notice } from '@/ui/Notice';
import { Group, Row, Section } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { TabPage } from '@/ui/TabPage';

export default function Settings() {
  const { format, resolution, fps, set } = usePreferences();
  const projects = useRecentProjects();
  const used = projects.reduce((sum, p) => sum + projectBytes(p), 0);
  return (
    <TabPage title="Ajustes">
      <Section title="Formato por defecto">
        <FormatPicker value={format} onChange={(v) => set({ format: v })} />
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
            { value: 30, label: '30 fps' },
            ...(engine.canCompose ? [{ value: 60 as const, label: '60 fps' }] : []),
          ]}
        />
      </Section>
      <Section title="Aplicación">
        <Group>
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
