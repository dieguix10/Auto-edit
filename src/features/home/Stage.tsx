import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance, type ViewStyle } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Appear } from '@/ui/Appear';
import { Button } from '@/ui/Button';
import { tick } from '@/ui/haptics';
import { Sweep } from '@/ui/Sweep';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, font, MAX_WIDTH, space, TAB_BAR } from '@/ui/theme';

import { DRIFT, HEADER } from './layout';

export interface StagePage {
  id: string;
  title: string;
  promise: string;
}

/** Lo que ocupan los nombres, la frase y el botón, más el asomo de lo que hay debajo. */
const BELOW = 244;
/** Parte del ancho que ocupa la foto. El resto es de la siguiente, que asoma. */
const SHARE = 0.6;
const GAP = 14;

/**
 * La portada: una foto, los nombres en una línea, una frase y un botón. Nada va encima de nada.
 * Se cambia deslizando la foto o tocando un nombre, y las dos filas se mueven a la vez.
 */
export function Stage<P extends StagePage>({
  pages,
  action,
  busy,
  picture,
  onGo,
}: {
  pages: P[];
  action: string;
  busy?: string | null;
  picture: (page: P, size: { width: number; height: number; active: boolean }) => ReactNode;
  /** `photo` es la que se ve, por si viaja a la pantalla siguiente. */
  onGo: (page: P, photo: unknown) => void;
}) {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const width = Math.min(window.width, MAX_WIDTH);
  const photo = Math.round(Math.min(width * SHARE, 252));
  // El botón tiene que verse sin bajar, sea cual sea el móvil.
  const height = Math.round(Math.min(photo * 1.22, Math.max(200, window.height - insets.top - HEADER - BELOW - TAB_BAR)));
  const step = photo + GAP;
  const [index, setIndex] = useState(0);
  const stage = useRef<ScrollViewInstance>(null);
  const names = useRef<ScrollViewInstance>(null);
  const cards = useRef<(ComponentRef<typeof View> | null)[]>([]);
  /** Dónde empieza cada nombre. */
  const starts = useRef<number[]>([]);
  /** Página a la que se va por haber tocado un nombre. */
  const going = useRef<number | null>(null);
  /** Por dónde va el dedo, en páginas. */
  const at = useSharedValue(0);
  const page = pages[index];

  const jump = (i: number) => {
    if (i === index) return;
    tick();
    going.current = i;
    // De lejos se salta: pasar deprisa por siete imágenes marea.
    const far = Math.abs(i - index) > 2;
    stage.current?.scrollTo({ x: i * step, animated: !far });
    if (far) names.current?.scrollTo({ x: Math.max(0, (starts.current[i] ?? 0) - space.gutter), animated: true });
    setIndex(i);
  };
  const onScroll = (x: number) => {
    const now = Math.max(0, Math.min(pages.length - 1, x / step));
    const leap = Math.abs(now - at.value) > 1.5;
    at.value = now;
    if (!leap) {
      const [from, to] = [starts.current[Math.floor(now)] ?? 0, starts.current[Math.ceil(now)] ?? 0];
      names.current?.scrollTo({ x: Math.max(0, from + (to - from) * (now % 1) - space.gutter), animated: false });
    }
    const i = Math.round(now);
    // Mientras la página corre hacia el nombre tocado, las de en medio no cuentan.
    if (going.current !== null && i !== going.current) return;
    going.current = null;
    if (i !== index && Math.abs(now - i) < 0.3) setIndex(i);
  };
  const go = (p: P) => onGo(p, cards.current[index]);

  return (
    <View>
      <ScrollView
        ref={stage}
        horizontal
        // La web encaja cada página por su borde; el iPhone, por la distancia entre ellas.
        {...(Platform.OS === 'web' ? { pagingEnabled: true } : { snapToInterval: step, decelerationRate: 'fast' as const })}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onTouchStart={() => {
          going.current = null;
        }}
        onScroll={(e) => onScroll(e.nativeEvent.contentOffset.x)}
        accessibilityElementsHidden
        style={[{ width, height, flexGrow: 0 }, SNAP]}
        contentContainerStyle={{ paddingLeft: space.gutter, paddingRight: width - space.gutter - step }}
      >
        {pages.map((p, i) => (
          <View key={p.id} style={{ width: step, height }}>
            <Card at={at} index={i} width={photo} height={height}>
              <Pressable
                ref={(node) => {
                  cards.current[i] = node;
                }}
                tabIndex={-1}
                disabled={!!busy}
                onPress={() => (i === index ? go(p) : jump(i))}
                style={styles.photo}
              >
                <Sweep />
                {i >= index - 1 && i <= index + 2 ? (
                  <Drift at={at} index={i}>
                    {picture(p, { width: photo + DRIFT * 2, height, active: i === index })}
                  </Drift>
                ) : null}
              </Pressable>
            </Card>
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
              <Lit at={at} index={i}>
                <Text style={styles.name}>{p.title}</Text>
              </Lit>
            </Tap>
          </View>
        ))}
      </ScrollView>

      <Appear key={page.id} rise={5} style={styles.promise}>
        <Text tone="dim" style={{ fontSize: 16 }}>
          {page.promise}
        </Text>
      </Appear>

      <View style={{ paddingHorizontal: space.gutter }}>
        <Button label={busy ?? action} busy={!!busy} onPress={() => go(page)} />
      </View>
    </View>
  );
}

interface Follow {
  at: SharedValue<number>;
  index: number;
  children: ReactNode;
}

/** La que se mira, entera; las demás, un paso atrás. Cambia con el dedo, no después. */
function Card({ at, index, width, height, children }: Follow & { width: number; height: number }) {
  const still = useReducedMotion();
  const style = useAnimatedStyle(() => {
    const away = Math.min(1, Math.abs(at.value - index));
    return { opacity: interpolate(away, [0, 1], [1, 0.38]), transform: [{ scale: still ? 1 : interpolate(away, [0, 1], [1, 0.9]) }] };
  });
  return <Animated.View style={[{ width, height, transformOrigin: 'left center' }, style]}>{children}</Animated.View>;
}

/** La imagen se mueve algo menos que su marco, como al mirar por una ventana. */
function Drift({ at, index, children }: Follow) {
  const still = useReducedMotion();
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: still ? 0 : Math.max(-1, Math.min(1, at.value - index)) * DRIFT }] }));
  return <Animated.View style={[styles.drift, style]}>{children}</Animated.View>;
}

function Lit({ at, index, children }: Follow) {
  const style = useAnimatedStyle(() => ({ opacity: interpolate(Math.min(1, Math.abs(at.value - index)), [0, 1], [1, 0.42]) }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** El margen izquierdo cuenta como borde: así la foto encaja alineada con los textos. */
const SNAP = Platform.OS === 'web' ? ({ scrollPaddingLeft: space.gutter } as ViewStyle) : null;

const styles = StyleSheet.create({
  photo: { flex: 1, borderRadius: 24, overflow: 'hidden', backgroundColor: color.surface },
  drift: { position: 'absolute', left: -DRIFT, top: 0, bottom: 0 },
  names: { flexGrow: 0, marginTop: space.l },
  name: { fontFamily: font.medium, fontSize: 29, lineHeight: 44, letterSpacing: -0.6, color: color.text },
  promise: { paddingHorizontal: space.gutter, paddingBottom: space.gutter, minHeight: 42 },
});
