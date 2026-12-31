import { useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { settle } from './Appear';
import { leave } from './leave';
import { Inset } from './Strip';
import { color, MAX_WIDTH, radius, space } from './theme';
import { useEvent } from './useEvent';
import { useWide } from './wide';

const web = Platform.OS === 'web';
/** Lo que hay que bajarla, o a qué velocidad, para que se cierre al soltarla. */
const FAR = 90;
const FAST = 0.5;

/** Hoja inferior. Se cierra tocando fuera o arrastrándola hacia abajo. En un ordenador es un diálogo en el centro. */
export function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType={web ? 'none' : 'fade'} onRequestClose={onClose}>
      {visible ? <Panel onClose={onClose}>{children}</Panel> : null}
    </Modal>
  );
}

function Panel({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const wide = useWide();
  const shade = useRef<ComponentRef<typeof View>>(null);
  const panel = useRef<ComponentRef<typeof View>>(null);
  const pulled = useSharedValue(0);

  useLayoutEffect(() => {
    const parts = [shade.current, panel.current] as const;
    return () => leave(...parts, wide);
  }, [wide]);

  const drag = useEvent((dy: number) => {
    pulled.set(Math.max(0, dy));
  });
  const drop = useEvent((dy: number, vy: number) => {
    if (dy > FAR || (dy > 12 && vy > FAST)) onClose();
    else pulled.set(withTiming(0, { duration: 220 }));
  });
  const [grip] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderMove: (_, g) => drag(g.dy),
      onPanResponderRelease: (_, g) => drop(g.dy, g.vy),
      onPanResponderTerminate: () => drop(0, 0),
    }),
  );
  const follow = useAnimatedStyle(() => ({ transform: [{ translateY: pulled.value }] }));
  const dim = useAnimatedStyle(() => ({ opacity: 1 - Math.min(0.7, pulled.value / 500) }));
  const enter = (from: ViewStyle, to: ViewStyle) => (still ? null : { animationName: { from, to }, animationDuration: '360ms', animationTimingFunction: settle } as const);

  return (
    <>
      <Animated.View ref={shade} style={[StyleSheet.absoluteFill, dim]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.shade, enter({ opacity: 0 }, { opacity: 1 })]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Cerrar" />
        </Animated.View>
      </Animated.View>
      {wide ? (
        <View style={styles.middle} pointerEvents="box-none">
          <Animated.View ref={panel} style={[styles.sheet, styles.dialog, enter({ opacity: 0, transform: [{ scale: 0.97 }] }, { opacity: 1, transform: [{ scale: 1 }] })]}>
            <ScrollView contentContainerStyle={styles.dialogContent}>
              <Inset value={space.gutter}>{children}</Inset>
            </ScrollView>
          </Animated.View>
        </View>
      ) : (
        <Animated.View style={[styles.place, follow]}>
          <Animated.View ref={panel} style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, space.gutter) }, enter({ transform: [{ translateY: '100%' }] }, { transform: [{ translateY: '0%' }] })]}>
            <Inset value={space.gutter}>{children}</Inset>
            <View {...grip.panHandlers} style={styles.grip}>
              <View style={styles.handle} />
            </View>
          </Animated.View>
        </Animated.View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  shade: { backgroundColor: 'rgba(0,0,0,0.6)' },
  place: { position: 'absolute', bottom: 0, alignSelf: 'center', width: '100%', maxWidth: MAX_WIDTH },
  sheet: {
    backgroundColor: color.surface,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: space.gutter,
    paddingTop: 30,
    gap: space.s,
  },
  middle: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  dialog: { width: '100%', maxWidth: MAX_WIDTH, maxHeight: '100%', borderRadius: 22, paddingHorizontal: 0, paddingTop: 0, borderWidth: 1, borderColor: color.line, overflow: 'hidden' },
  dialogContent: { paddingHorizontal: space.gutter, paddingVertical: 22, gap: space.s },
  grip: { position: 'absolute', left: 0, right: 0, top: 0, height: 30, alignItems: 'center', paddingTop: 9, touchAction: 'none' } as ViewStyle,
  handle: { width: 36, height: 5, borderRadius: radius.full, backgroundColor: 'rgba(255,255,255,0.2)' },
});
