import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Animated from 'react-native-reanimated';

import { settle } from './Appear';
import { tick } from './haptics';
import { Icon, type IconName } from './Icon';
import { Tap } from './Tap';
import { Text } from './Text';
import { color, space } from './theme';

export interface ToolTab<T> {
  id: T;
  label: string;
  icon: IconName;
}

const LINE = 18;
/** Alto de cada herramienta en la columna. */
const CELL = 58;
/** Ancho de la columna. */
export const RAIL = 84;

/** Barra de herramientas de un editor. `marked` señala las que ya tienen algo cambiado. */
interface Props<T> {
  tabs: ToolTab<T>[];
  value: T;
  onChange: (id: T) => void;
  marked?: (id: T) => boolean;
}

/** Las mismas herramientas en una columna, para la versión de ordenador. */
export function ToolRail<T extends string>({ tabs, value, onChange, marked }: Props<T>) {
  const at = Math.max(0, tabs.findIndex((t) => t.id === value));
  return (
    <ScrollView style={styles.rail} contentContainerStyle={{ paddingVertical: space.s }} showsVerticalScrollIndicator={false} accessibilityRole="tablist">
      <Animated.View style={[styles.side, { transform: [{ translateY: space.s + at * CELL + (CELL - LINE) / 2 }], transitionProperty: 'transform', transitionDuration: '320ms', transitionTimingFunction: settle }]} />
      {tabs.map((t) => {
        const active = t.id === value;
        return (
          <Tap key={t.id} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => onChange(t.id)} style={styles.cell}>
            <Icon name={t.icon} size={20} tint={active ? color.text : color.faint} />
            <Text variant="small" tone={active ? 'text' : 'faint'} style={styles.label} numberOfLines={1}>
              {t.label}
            </Text>
            {marked?.(t.id) ? <View style={styles.mark} /> : null}
          </Tap>
        );
      })}
    </ScrollView>
  );
}

export function ToolTabs<T extends string>({ tabs, value, onChange, marked }: Props<T>) {
  const [spots, setSpots] = useState<Partial<Record<T, { x: number; width: number }>>>({});
  const scroll = useRef<ScrollViewInstance>(null);
  const wide = useRef(0);
  const spot = spots[value];
  return (
    <ScrollView
      ref={scroll}
      onLayout={(e) => {
        wide.current = e.nativeEvent.layout.width;
      }}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.bar}
      contentContainerStyle={styles.row}
      accessibilityRole="tablist"
    >
      {spot ? <Animated.View style={[styles.line, { transform: [{ translateX: spot.x + (spot.width - LINE) / 2 }], transitionProperty: 'transform', transitionDuration: '320ms', transitionTimingFunction: settle }]} /> : null}
      {tabs.map((t) => {
        const active = t.id === value;
        return (
          <Tap
            key={t.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onLayout={(e) => {
              const { x, width } = e.nativeEvent.layout;
              setSpots((s) => ({ ...s, [t.id]: { x, width } }));
            }}
            onPress={() => {
              tick();
              // La elegida se centra: así asoman las de los dos lados.
              const here = spots[t.id];
              if (here) scroll.current?.scrollTo({ x: Math.max(0, here.x + here.width / 2 - wide.current / 2), animated: true });
              onChange(t.id);
            }}
            style={styles.tab}
          >
            <Icon name={t.icon} size={20} tint={active ? color.text : color.faint} />
            <Text variant="small" tone={active ? 'text' : 'faint'} style={styles.label} numberOfLines={1}>
              {t.label}
            </Text>
            {marked?.(t.id) ? <View style={styles.mark} /> : null}
          </Tap>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: { flexGrow: 0, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  row: { flexGrow: 1, paddingTop: space.s, paddingHorizontal: space.xs },
  // El ancho deja la última pestaña visible a medias: se ve que hay más.
  tab: { flexGrow: 1, minWidth: 66, alignItems: 'center', gap: 4, paddingVertical: space.xs },
  line: { position: 'absolute', left: 0, top: 0, width: LINE, height: 2, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, backgroundColor: color.text },
  label: { fontSize: 11, lineHeight: 14 },
  rail: { width: RAIL, flexGrow: 0, flexShrink: 0, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: color.line },
  cell: { height: CELL, alignItems: 'center', justifyContent: 'center', gap: 5 },
  side: { position: 'absolute', left: 0, top: 0, width: 2, height: LINE, borderTopRightRadius: 2, borderBottomRightRadius: 2, backgroundColor: color.text },
  mark: { position: 'absolute', top: 2, right: 18, width: 5, height: 5, borderRadius: 3, backgroundColor: color.beam },
});
