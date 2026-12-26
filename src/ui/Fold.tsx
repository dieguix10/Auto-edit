import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Appear, settle } from './Appear';
import { Icon, type IconName } from './Icon';
import { Inset } from './Strip';
import { Tap } from './Tap';
import { Text } from './Text';
import { color, radius, space } from './theme';

/** Ajuste plegado: enseña lo elegido y se abre para cambiarlo sin salir de la pantalla. */
export function Fold({
  icon,
  title,
  value,
  open,
  onToggle,
  children,
}: {
  icon: IconName;
  title: string;
  value: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const box = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (!open || Platform.OS !== 'web') return;
    // Si se abre cerca del borde inferior, el contenido quedaría fuera de la vista.
    const element = box.current as unknown as HTMLElement | null;
    const timer = setTimeout(() => element?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    return () => clearTimeout(timer);
  }, [open]);

  return (
    <View ref={box} style={styles.box}>
      <Tap onPress={onToggle} accessibilityState={{ expanded: open }} accessibilityLabel={`${title}: ${value}`} style={styles.head}>
        <Icon name={icon} size={19} tint={open ? color.beam : color.dim} />
        <Text variant="heading">{title}</Text>
        <Text variant="small" tone="faint" numberOfLines={1} style={styles.value}>
          {open ? '' : value}
        </Text>
        <Animated.View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }], transitionProperty: 'transform', transitionDuration: '260ms', transitionTimingFunction: settle }}>
          <Icon name="down" size={18} tint={color.faint} />
        </Animated.View>
      </Tap>
      {open ? (
        <Appear rise={-6} style={styles.body}>
          <Inset value={space.l}>{children}</Inset>
        </Appear>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: color.surface, borderRadius: radius.m, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingHorizontal: space.l, height: 56 },
  value: { flex: 1, textAlign: 'right' },
  body: { paddingHorizontal: space.l, paddingBottom: space.l, paddingTop: space.xs, gap: space.l },
});
