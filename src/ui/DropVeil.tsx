import { StyleSheet, View } from 'react-native';

import { Appear } from './Appear';
import { useDropHint } from './drop';
import { Icon } from './Icon';
import { Text } from './Text';
import { color, radius, space } from './theme';

/** Se ve mientras hay archivos en el aire sobre la ventana. */
export function DropVeil() {
  const hint = useDropHint();
  if (!hint) return null;
  return (
    <View style={styles.root} pointerEvents="none">
      <Appear style={styles.card}>
        <Icon name="plus" size={26} />
        <Text variant="title">{hint}</Text>
      </Appear>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, zIndex: 10, padding: space.l, backgroundColor: 'rgba(0,0,0,0.72)' },
  card: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.m, borderRadius: radius.l, borderWidth: 1.5, borderStyle: 'dashed', borderColor: color.beam },
});
