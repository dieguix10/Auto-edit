import { StyleSheet, View } from 'react-native';

import { Icon } from './Icon';
import { Loader } from './Loader';
import { Text } from './Text';
import { color, radius, space } from './theme';

/** Aviso en línea. `error` para lo que ha fallado, `info` para lo que conviene saber. */
export function Notice({ kind = 'info', title, busy, children }: { kind?: 'info' | 'error'; title?: string; /** Algo está en marcha mientras se lee. */ busy?: boolean; children: string }) {
  return (
    <View style={styles.box} accessibilityRole={kind === 'error' ? 'alert' : undefined}>
      {busy ? <Loader size={20} label={title} /> : <Icon name={kind === 'error' ? 'alert' : 'info'} size={18} tint={kind === 'error' ? color.danger : color.dim} />}
      <View style={styles.text}>
        {title ? <Text variant="label">{title}</Text> : null}
        <Text variant="small" tone="dim">
          {children}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', gap: space.m, padding: space.l, borderRadius: radius.m, backgroundColor: color.surface },
  text: { flex: 1, gap: 2 },
});
