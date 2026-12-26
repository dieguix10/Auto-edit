import { View } from 'react-native';

import { FEATURES, isReady, type Feature, type FeatureKind } from '@/core/features';
import { engine } from '@/engine/engine';
import { photoStudio } from '@/engine/photo';
import { Icon } from '@/ui/Icon';
import { Screen } from '@/ui/Screen';
import { Group, Pending, Row, Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { color, space } from '@/ui/theme';

const GROUPS: { kind: FeatureKind; title: string }[] = [
  { kind: 'ai', title: 'Con inteligencia artificial' },
  { kind: 'rules', title: 'Con mediciones y reglas' },
  { kind: 'edit', title: 'Edición' },
];

export default function Capabilities() {
  const ready = FEATURES.filter((f) => isReady(f, engine.canCompose));
  const planned = FEATURES.filter((f) => !isReady(f, engine.canCompose));
  return (
    <Screen title="Qué hace y qué no">
      <Text tone="dim">
        {engine.canCompose
          ? 'La inteligencia artificial reconoce qué aparece en la imagen y escribe lo que se dice. Elegir los tramos, darles estructura, cortar a ritmo y quitar pausas se hace con mediciones y reglas.'
          : 'En esta versión, la edición automática funciona con mediciones de la imagen y reglas de montaje, sin inteligencia artificial.'}
      </Text>
      {GROUPS.map(({ kind, title }) => {
        const items = ready.filter((f) => f.kind === kind);
        return items.length ? (
          <Section key={kind} title={title}>
            <List items={items} />
          </Section>
        ) : null;
      })}
      <Section title="Pendiente">
        <List items={planned} planned />
      </Section>
      {engine.canColor ? (
        <Text variant="small" tone="faint">
          Las LUT de película de la comunidad derivan de spektrafilm, de Andrea Volpato (github.com/andreavolpato/spektrafilm), a través de Stillwell, de gwongsam, con licencia CC BY-SA 4.0 y adaptadas a Apple Log y a fotos. ACES
          2.0 se calcula con OpenColorIO. AgX es de Troy Sobotka y Eary Chow, en la versión de Filament. Los nombres de película son marcas de sus dueños y solo indican qué se simula.
        </Text>
      ) : null}
      {photoStudio.available ? (
        <Text variant="small" tone="faint">
          Las selecciones en fotos usan Magic Touch y EfficientDet, de Google, con licencia Apache 2.0. Se ejecutan en tu dispositivo.
        </Text>
      ) : null}
      {engine.speech ? (
        <Text variant="small" tone="faint">
          Los subtítulos usan un modelo de voz FastConformer de NVIDIA NeMo, con licencia CC BY 4.0, reducido a 4 bits para que quepa en un móvil.
        </Text>
      ) : null}
    </Screen>
  );
}

function List({ items, planned }: { items: Feature[]; planned?: boolean }) {
  return (
    <Group>
      {items.map((f, i) => (
        <Row
          key={f.id}
          title={f.name}
          detail={f.detail}
          dimmed={planned}
          last={i === items.length - 1}
          right={
            planned ? (
              <View style={{ marginLeft: space.s }}>
                <Pending label={f.status === 'ready' ? 'Solo en la web' : `Fase ${f.phase}`} />
              </View>
            ) : (
              <Icon name="check" size={18} tint={color.beam} />
            )
          }
        />
      ))}
    </Group>
  );
}
