import { Image } from 'expo-image';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { croppedSize } from '@/core/photo/geometry';
import type { PhotoDoc } from '@/data/photos';
import { useThumbnail } from '@/data/useThumbnail';
import { LANDING } from '@/ui/hero';
import { Loader } from '@/ui/Loader';

import { photoCover } from './PhotoTile';

/** La miniatura, a su tamaño definitivo, mientras se prepara la foto grande: al tocarla ya se está viendo. */
export function Opening({ doc }: { doc: PhotoDoc }) {
  const source = useThumbnail(photoCover(doc), 0);
  const { width, height } = croppedSize(doc, doc.edit.crop);
  const aspect = width / height;
  return (
    <Animated.View exiting={FadeOut.duration(180)} style={styles.box} pointerEvents="none">
      <View nativeID={LANDING} style={[styles.photo, fit(aspect)]}>
        {source ? <Image source={typeof source === 'string' ? { uri: source } : source} style={StyleSheet.absoluteFill} contentFit="contain" /> : null}
      </View>
      {/* Solo si tarda: en una foto normal no da tiempo a verlo. */}
      <Animated.View entering={FadeIn.delay(700).duration(200)} style={styles.wait}>
        <Loader size={44} label="Abriendo la foto" />
      </Animated.View>
    </Animated.View>
  );
}

const web = Platform.OS === 'web';
/** La web sabe encajar una caja en otra sin medirla antes, y así la foto llega ya a su sitio. */
const fit = (aspect: number): ViewStyle => (web ? ({ width: `min(100cqw, ${(aspect * 100).toFixed(2)}cqh)`, aspectRatio: aspect } as unknown as ViewStyle) : { width: '100%', height: '100%' });

const styles = StyleSheet.create({
  box: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', ...(web ? ({ containerType: 'size' } as ViewStyle) : null) },
  photo: { overflow: 'hidden' },
  wait: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
