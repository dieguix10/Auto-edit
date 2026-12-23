import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from './Icon';
import { Tap } from './Tap';
import { Text } from './Text';
import { color, radius, space } from './theme';

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: space.m }}>
      <View style={styles.head}>
        <Text variant="heading" role="heading">
          {title}
        </Text>
        {typeof aside === 'string' ? (
          <Text variant="small" tone="faint">
            {aside}
          </Text>
        ) : (
          aside
        )}
      </View>
      {children}
    </View>
  );
}

/** Lista agrupada al estilo de Ajustes. */
export function Group({ children }: { children: ReactNode }) {
  return <View style={styles.group}>{children}</View>;
}

export function Row({
  title,
  detail,
  value,
  onPress,
  right,
  last,
  dimmed,
}: {
  title: string;
  detail?: string;
  value?: string;
  onPress?: () => void;
  right?: ReactNode;
  last?: boolean;
  dimmed?: boolean;
}) {
  const body = (
    <>
      <View style={styles.text}>
        <Text variant="body" tone={dimmed ? 'dim' : 'text'}>
          {title}
        </Text>
        {detail ? (
          <Text variant="small" tone="faint">
            {detail}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text variant="body" tone="dim">
          {value}
        </Text>
      ) : null}
      {right}
      {onPress ? <Icon name="right" size={18} tint={color.faint} /> : null}
    </>
  );
  const style = [styles.row, !last && styles.divider];
  return onPress ? (
    <Tap onPress={onPress} style={style}>
      {body}
    </Tap>
  ) : (
    <View style={style}>{body}</View>
  );
}

/** Etiqueta para lo que todavía no existe. */
export function Pending({ label = 'Próximamente' }: { label?: string }) {
  return (
    <View style={styles.pending}>
      <Text variant="small" tone="dim">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  group: { backgroundColor: color.surface, borderRadius: radius.l, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingHorizontal: space.l, paddingVertical: 13, minHeight: 52 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line },
  text: { flex: 1, gap: 2 },
  pending: { borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: color.raised },
});
