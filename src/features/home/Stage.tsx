import { useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/ui/Button';
import { tick } from '@/ui/haptics';
import { Sweep } from '@/ui/Sweep';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, font, MAX_WIDTH, space, TAB_BAR } from '@/ui/theme';

import { HEADER } from './layout';

export interface StagePage {
  id: string;
  title: string;
  promise: string;
}

/** Lo que ocupan los nombres, la frase y el botón, más el asomo de lo que hay debajo. */
const BELOW = 244;

/**
 * La portada: una foto, los nombres en una línea, una frase y un botón. Nada va encima de nada.
 * Se cambia deslizando la foto o tocando un nombre.
 */
export function Stage<P extends StagePage>({ pages, action, busy, picture, onGo }: { pages: P[]; action: string; busy?: string | null; picture: (page: P, size: { width: number; height: number; active: boolean }) => ReactNode; onGo: (page: P) => void }) {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const width = Math.min(window.width, MAX_WIDTH);
  const photo = width - space.gutter * 2;
  // El botón tiene que verse sin bajar, sea cual sea el móvil.
  const height = Math.round(Math.min(photo, Math.max(220, window.height - insets.top - HEADER - BELOW - TAB_BAR)));
  const [index, setIndex] = useState(0);
  const stage = useRef<ScrollViewInstance>(null);
  const names = useRef<ScrollViewInstance>(null);
  /** Dónde empieza cada nombre. */
  const starts = useRef<number[]>([]);
  /** Página a la que se va por haber tocado un nombre. */
  const going = useRef<number | null>(null);
  const page = pages[index];

  const show = (i: number) => {
    setIndex(i);
    names.current?.scrollTo({ x: Math.max(0, (starts.current[i] ?? 0) - space.gutter), animated: true });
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
    // Mientras la página corre hacia el nombre tocado, las de en medio no cuentan.
    if (going.current !== null && i !== going.current) return;
    going.current = null;
    if (i !== index && Math.abs(x - i * width) < width * 0.3) show(i);
  };

  return (
    <View>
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
        style={{ width, height }}
      >
        {pages.map((p, i) => (
          <View key={p.id} style={{ width, height, paddingHorizontal: space.gutter }}>
            <Pressable tabIndex={-1} disabled={!!busy} onPress={() => onGo(p)} style={styles.photo}>
              <Sweep />
              {Math.abs(i - index) <= 1 ? picture(p, { width: photo, height, active: i === index }) : null}
            </Pressable>
          </View>
        ))}
      </ScrollView>

      <ScrollView
        ref={names}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.names}
        // El hueco del final deja que también el último nombre llegue al borde izquierdo.
        contentContainerStyle={{ gap: space.gutter, paddingLeft: space.gutter, paddingRight: width * 0.6 }}
        accessibilityRole="radiogroup"
        accessibilityLabel="Estilo"
      >
        {pages.map((p, i) => (
          <View
            key={p.id}
            onLayout={(e) => {
              starts.current[i] = e.nativeEvent.layout.x;
            }}
          >
            <Tap accessibilityRole="radio" accessibilityState={{ checked: i === index }} accessibilityLabel={`${p.title}. ${p.promise}`} onPress={() => jump(i)}>
              <Text style={[styles.name, i === index && { color: color.text }]}>{p.title}</Text>
            </Tap>
          </View>
        ))}
      </ScrollView>

      <Animated.View key={page.id} entering={FadeIn.duration(260)} style={styles.promise}>
        <Text tone="dim" style={{ fontSize: 16 }}>
          {page.promise}
        </Text>
      </Animated.View>

      <View style={{ paddingHorizontal: space.gutter }}>
        <Button label={busy ?? action} busy={!!busy} onPress={() => onGo(page)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { flex: 1, borderRadius: 26, overflow: 'hidden', backgroundColor: color.surface },
  names: { flexGrow: 0, marginTop: space.l },
  name: { fontFamily: font.medium, fontSize: 29, lineHeight: 44, letterSpacing: -0.6, color: '#66666E' },
  promise: { paddingHorizontal: space.gutter, paddingBottom: space.gutter, minHeight: 42 },
});
