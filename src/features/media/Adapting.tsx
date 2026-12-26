import { StyleSheet, View } from 'react-native';

import { Button } from '@/ui/Button';
import { Progress } from '@/ui/Progress';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';
import { useStayAwake } from '@/ui/useStayAwake';

import type { Adaptation } from './pickMedia';

/** Un vídeo que se está convirtiendo para poder usarlo. Puede ser largo: dice por qué, cuánto lleva y deja saltarlo. */
export function Adapting({ name, fraction, skip }: Adaptation) {
  useStayAwake('adapt');
  const percent = Math.round(fraction * 100);
  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
          Convirtiendo {name}
        </Text>
        <Text variant="time" tone="dim">
          {percent} %
        </Text>
      </View>
      <Progress value={fraction} label="Conversión" />
      <Text variant="small" tone="faint">
        Este navegador no lo lee tal cual. Se convierte aquí, sin subirlo a ningún sitio. Tarda lo que dura el vídeo o algo más, para no perder ningún fotograma: no cambies de app.
      </Text>
      <Button label="Saltar este vídeo" kind="secondary" onPress={skip} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.m, backgroundColor: color.surface, padding: space.l, gap: space.m },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.m },
});
