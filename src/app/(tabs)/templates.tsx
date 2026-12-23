import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { TEMPLATES } from '@/core/styles';
import { usePresets, type Preset } from '@/data/presets';
import { TemplateCard } from '@/features/media/TemplateCard';
import { IconButton } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { Section } from '@/ui/Section';
import { TabPage } from '@/ui/TabPage';
import { Text } from '@/ui/Text';
import { space } from '@/ui/theme';

export default function Templates() {
  const { presets, remove } = usePresets();
  const [target, setTarget] = useState<Preset | null>(null);
  const included = TEMPLATES.map((t) => <TemplateCard key={t.id} template={t} width="100%" onPress={() => router.push(`/project/new?template=${t.id}`)} />);
  return (
    <TabPage title="Plantillas">
      <Text tone="dim">Cada barra es un plano. Cuanto más estrecha, más rápido el corte. Podrás cambiar cualquier ajuste antes de montar.</Text>
      {presets.length > 0 ? (
        <>
          <Section title="Tus estilos">
            <View style={{ gap: space.m }}>
              {presets.map((p) => (
                <View key={p.id}>
                  <TemplateCard template={p} width="100%" onPress={() => router.push(`/project/new?preset=${p.id}`)} />
                  <IconButton icon="trash" size={17} label={`Eliminar ${p.name}`} onPress={() => setTarget(p)} style={{ position: 'absolute', right: 6, bottom: 6 }} />
                </View>
              ))}
            </View>
          </Section>
          <Section title="Incluidas">
            <View style={{ gap: space.m }}>{included}</View>
          </Section>
        </>
      ) : (
        <View style={{ gap: space.m }}>{included}</View>
      )}
      <ConfirmSheet
        visible={target != null}
        title={`¿Eliminar «${target?.name}»?`}
        message="Los proyectos que ya lo usan no cambian."
        action="Eliminar estilo"
        onConfirm={() => target && remove(target.id)}
        onClose={() => setTarget(null)}
      />
    </TabPage>
  );
}
