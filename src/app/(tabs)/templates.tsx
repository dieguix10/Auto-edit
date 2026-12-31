import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CATEGORIES, TEMPLATES, type CategoryId } from '@/core/templates';
import { usePresets, type Preset } from '@/data/presets';
import { TemplateCard } from '@/features/media/TemplateCard';
import { Appear } from '@/ui/Appear';
import { IconButton } from '@/ui/Button';
import { Chips } from '@/ui/Chips';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { router } from '@/ui/nav';
import { Section } from '@/ui/Section';
import { TabPage } from '@/ui/TabPage';
import { space } from '@/ui/theme';
import { columnsIn, useRoom, useWide } from '@/ui/wide';

const ALL = 'all';
const MOST = 1240;

export default function Templates() {
  const { presets, remove } = usePresets();
  const [category, setCategory] = useState<CategoryId | typeof ALL>(ALL);
  const [target, setTarget] = useState<Preset | null>(null);
  const wide = useWide();
  const room = useRoom(MOST, true);
  const card = wide ? columnsIn(room, 170, space.l).cell : (room - space.m) / 2;
  const grid = [styles.grid, wide && { columnGap: space.l }];
  const shown = TEMPLATES.filter((t) => category === ALL || t.category === category);
  return (
    <TabPage title="Plantillas" most={MOST}>
      {presets.length > 0 ? (
        <Section title="Tus estilos">
          <View style={grid}>
            {presets.map((p) => (
              <View key={p.id}>
                <TemplateCard template={p} width={card} onPress={() => router.push(`/project/new?preset=${p.id}`)} />
                <IconButton icon="trash" size={16} label={`Eliminar ${p.name}`} onPress={() => setTarget(p)} style={styles.remove} />
              </View>
            ))}
          </View>
        </Section>
      ) : null}
      <View style={{ gap: space.l }}>
        <Chips label="Categoría" value={category} onChange={setCategory} options={[{ value: ALL, label: 'Todas' }, ...CATEGORIES.map((c) => ({ value: c.id, label: c.name }))]} />
        <Appear key={category} style={grid}>
          {shown.map((t) => (
            <TemplateCard key={t.id} template={t} width={card} onPress={() => router.push(`/project/new?template=${t.id}`)} />
          ))}
        </Appear>
      </View>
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

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.m, rowGap: space.xl },
  remove: { position: 'absolute', right: 6, top: 6, width: 34, height: 34, backgroundColor: 'rgba(0,0,0,0.6)' },
});
