import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import type { MediaItem } from '@/core/types';
import { useThumbnail } from '@/data/useThumbnail';

import { Scrim } from './Scrim';

/** La luz del propio vídeo, muy desenfocada, detrás de la pantalla. Es el único color que se permite el fondo. */
export function Backdrop({ media, time }: { media: Pick<MediaItem, 'ref' | 'kind'> | undefined; time: number }) {
  const source = useThumbnail(media, time);
  if (!source) return null;
  return (
    <View style={styles.box} pointerEvents="none" accessibilityElementsHidden>
      <Animated.View entering={FadeIn.duration(700)} style={StyleSheet.absoluteFill}>
        <Image source={typeof source === 'string' ? { uri: source } : source} style={styles.image} contentFit="cover" blurRadius={36} />
      </Animated.View>
      <Scrim from={0} to={1} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { position: 'absolute', top: 0, left: 0, right: 0, height: 460, overflow: 'hidden' },
  // Más grande que la caja: el desenfoque aclara los bordes y así quedan fuera.
  image: { position: 'absolute', top: -40, left: -40, right: -40, bottom: 0, opacity: 0.42 },
});
