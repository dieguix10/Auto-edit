import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { STYLES } from '@/core/styles';
import type { StyleId } from '@/core/types';
import { art } from '@/data/art';
import { Scrim } from '@/ui/Scrim';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';

/** Cartel de un tipo de vídeo en la portada. */
export function StylePoster({ id, width, onPress }: { id: StyleId; width: number; onPress: () => void }) {
  const { name, promise } = STYLES[id];
  return (
    <Tap onPress={onPress} accessibilityLabel={`${name}. ${promise}`} style={[styles.card, { width, height: width * 1.25 }]}>
      <Image source={art(id)} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
      <Scrim />
      <View style={styles.text}>
        <Text variant="display">{name}</Text>
        <Text variant="label" style={styles.promise}>
          {promise}
        </Text>
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.l, overflow: 'hidden', backgroundColor: color.raised, justifyContent: 'flex-end' },
  text: { padding: space.l, paddingBottom: 18, gap: 2 },
  promise: { color: 'rgba(255,255,255,0.86)' },
});
