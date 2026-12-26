import { Image } from 'expo-image';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { MediaItem } from '@/core/types';
import { useThumbnail } from '@/data/useThumbnail';

import { Sweep } from './Sweep';
import { color } from './theme';

/** Fotograma real de un archivo. Mientras llega, la franja de espera; `quiet` la quita donde hay muchos a la vez. */
export function MediaThumb({
  media,
  time,
  quiet,
  style,
}: {
  media: Pick<MediaItem, 'ref' | 'kind'> | undefined;
  time: number;
  quiet?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const source = useThumbnail(media, time);
  return (
    <View style={[styles.box, style]}>
      {source ? (
        <Image source={typeof source === 'string' ? { uri: source } : source} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} />
      ) : media && !quiet ? (
        <Sweep />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ box: { backgroundColor: color.raised, overflow: 'hidden' } });
