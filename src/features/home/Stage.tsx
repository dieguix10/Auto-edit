import { Image, type ImageSource } from 'expo-image';
import { useId, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Button } from '@/ui/Button';
import { tick } from '@/ui/haptics';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, MAX_WIDTH, space } from '@/ui/theme';

export interface StagePage {
  id: string;
  title: string;
  promise: string;
  /** Miniatura de la tira: una imagen o un símbolo. */
  thumb: ImageSource | number | ReactNode;
  isSymbol?: boolean;
}

const THUMB = { width: 46, height: 60, gap: 0 };

/**
 * La portada: una imagen a todo lo ancho por página, el nombre encima y un solo botón.
 * Se cambia deslizando o tocando la tira de abajo, que funciona como la línea de tiempo del editor.
 */
export function Stage<P extends StagePage>({ pages, action, busy, picture, onGo }: { pages: P[]; action: string; busy?: string | null; picture: (page: P, size: { width: number; height: number; active: boolean }) => ReactNode; onGo: (page: P) => void }) {
  const window = useWindowDimensions();
  const width = Math.min(window.width, MAX_WIDTH);
  const height = Math.round(Math.min(width * 1.25, Math.max(320, window.height * 0.5)));
  const [index, setIndex] = useState(0);
  const stage = useRef<ScrollViewInstance>(null);
  const strip = useRef<ScrollViewInstance>(null);
  /** Página a la que se va por haber tocado la tira. */
  const going = useRef<number | null>(null);
  const page = pages[index];

  const show = (i: number) => {
    setIndex(i);
    // La elegida queda centrada siempre que haya sitio a los dos lados.
    strip.current?.scrollTo({ x: Math.max(0, space.gutter + i * (THUMB.width + THUMB.gap) + THUMB.width / 2 - width / 2), animated: true });
  };
  const jump = (i: number) => {
    if (i === index) return;
    tick();
    going.current = i;
    // De lejos se salta: pasar deprisa por siete imágenes marea.
    stage.current?.scrollTo({ x: i * width, animated: Math.abs(i - index) < 3 });
    show(i);
  };
  const onScroll = (x: number) => {
    const i = Math.max(0, Math.min(pages.length - 1, Math.round(x / width)));
    // Mientras la página corre hacia la miniatura tocada, las de en medio no cuentan.
    if (going.current !== null && i !== going.current) return;
    going.current = null;
    if (i !== index && Math.abs(x - i * width) < width * 0.3) show(i);
  };

  return (
    <View>
      <View style={{ height }}>
        <ScrollView
          ref={stage}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          onTouchStart={() => {
            going.current = null;
          }}
          onScroll={(e) => onScroll(e.nativeEvent.contentOffset.x)}
          accessibilityElementsHidden
          style={{ width }}
        >
          {pages.map((p, i) => (
            <Pressable key={p.id} tabIndex={-1} disabled={!!busy} onPress={() => onGo(p)} style={{ width, height, overflow: 'hidden', backgroundColor: color.surface }}>
              {Math.abs(i - index) <= 1 ? picture(p, { width, height, active: i === index }) : null}
            </Pressable>
          ))}
        </ScrollView>
        <Veil />
        <Animated.View key={page.id} entering={FadeIn.duration(260)} style={styles.words} pointerEvents="none">
          <Text variant="display" style={[styles.title, width < 360 && styles.narrow]} numberOfLines={1} adjustsFontSizeToFit>
            {page.title}
          </Text>
          <Text style={styles.promise}>{page.promise}</Text>
        </Animated.View>
      </View>

      <View style={styles.action}>
        <Button label={busy ?? action} icon={busy ? undefined : 'plus'} disabled={!!busy} onPress={() => onGo(page)} />
      </View>

      <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.strip} accessibilityRole="radiogroup" accessibilityLabel="Estilo">
        {pages.map((p, i) => (
          <Tap key={p.id} accessibilityRole="radio" accessibilityState={{ checked: i === index }} accessibilityLabel={`${p.title}. ${p.promise}`} onPress={() => jump(i)} style={[styles.thumb, i === index && styles.chosen]}>
            <View style={[styles.frame, { opacity: i === index ? 1 : 0.7 }]}>{p.isSymbol ? (p.thumb as ReactNode) : <Image source={p.thumb as ImageSource} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" />}</View>
          </Tap>
        ))}
      </ScrollView>
    </View>
  );
}

/** Funde la imagen con el negro de la página y deja leer la cabecera y el título. */
function Veil() {
  const id = useId();
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none" accessibilityElementsHidden>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#000" stopOpacity="0.62" />
          <Stop offset="0.2" stopColor="#000" stopOpacity="0" />
          <Stop offset="0.45" stopColor="#000" stopOpacity="0" />
          <Stop offset="0.78" stopColor="#000" stopOpacity="0.68" />
          <Stop offset="1" stopColor="#000" stopOpacity="1" />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  words: { position: 'absolute', left: space.gutter, right: space.gutter, bottom: space.xs, gap: 2 },
  title: { fontSize: 42, lineHeight: 48, letterSpacing: -1.5 },
  narrow: { fontSize: 35, lineHeight: 42 },
  promise: { fontSize: 16, lineHeight: 22, color: 'rgba(255,255,255,0.86)' },
  action: { paddingHorizontal: space.gutter, paddingTop: space.l, paddingBottom: space.m },
  strip: { gap: THUMB.gap, paddingHorizontal: space.gutter, paddingVertical: 2 },
  thumb: { width: THUMB.width, height: THUMB.height, padding: 3, borderRadius: 11, borderWidth: 2, borderColor: 'transparent' },
  chosen: { borderColor: color.text },
  frame: { flex: 1, borderRadius: 6, overflow: 'hidden', backgroundColor: color.raised, alignItems: 'center', justifyContent: 'center' },
});
