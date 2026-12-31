import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from './Button';
import { glides, router } from './nav';
import { Inset } from './Strip';
import { Text } from './Text';
import { Sidebar, type Place } from './Sidebar';
import { color, MAX_WIDTH, space } from './theme';
import { EDGE, useWide } from './wide';

interface Props {
  title?: string;
  /** Acción a la derecha de la cabecera. */
  action?: ReactNode;
  /** Barra fija inferior, normalmente la acción principal. */
  footer?: ReactNode;
  onBack?: () => void;
  scroll?: boolean;
  /** Lo que se mira. En un ordenador se queda a la izquierda y lo demás, con el pie, a la derecha. */
  side?: ReactNode;
  /** Hasta dónde crece el contenido en un ordenador. */
  most?: number;
  /** Sección de la barra lateral a la que pertenece, si en un ordenador la lleva. */
  place?: Place;
  /** Detrás de todo. */
  backdrop?: ReactNode;
  children: ReactNode;
}

export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** Pantalla interior: cabecera compacta, contenido y pie opcional. */
export function Screen(props: Props) {
  return useWide() ? <WideScreen {...props} /> : <PhoneScreen {...props} />;
}

function PhoneScreen({ title, action, footer, onBack = goBack, scroll = true, backdrop, side, children }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Animated.View entering={glides ? undefined : FadeIn.duration(200)} style={[styles.root, { paddingTop: insets.top }]}>
      {backdrop}
      <View style={styles.header}>
        <IconButton icon="back" label="Volver" onPress={onBack} />
        <Text variant="heading" role="heading" numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        <View style={styles.action}>{action}</View>
      </View>
      {scroll ? (
        <ScrollView
          style={styles.fill}
          contentContainerStyle={[styles.content, { paddingBottom: footer ? space.xl : insets.bottom + space.xxl }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Inset value={space.gutter}>
            {side}
            {children}
          </Inset>
        </ScrollView>
      ) : (
        <View style={styles.fill}>{children}</View>
      )}
      {footer ? <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.l) }]}>{footer}</View> : null}
    </Animated.View>
  );
}

/** La misma pantalla en una ventana de ordenador. */
function WideScreen({ title, action, footer, onBack = goBack, scroll = true, backdrop, side, most = 720, place, children }: Props) {
  const edge = place ? EDGE : space.gutter;
  const body = (
    <View style={styles.fill}>
      {backdrop}
      <View style={[styles.wideHeader, { maxWidth: most, paddingHorizontal: edge }]}>
        {place ? null : <IconButton icon="back" label="Volver" onPress={onBack} style={{ marginLeft: -12 }} />}
        <Text variant="title" role="heading" numberOfLines={1} style={{ flex: 1 }}>
          {title}
        </Text>
        {action}
      </View>
      {side ? (
        <View style={[styles.split, { maxWidth: most }]}>
          <ScrollView style={styles.fill} contentContainerStyle={[styles.content, { paddingBottom: space.xxl }]}>
            <Inset value={space.gutter}>{side}</Inset>
          </ScrollView>
          <View style={{ width: ASIDE }}>
            <ScrollView style={styles.fill} contentContainerStyle={[styles.content, { paddingBottom: space.xl }]} keyboardShouldPersistTaps="handled">
              <Inset value={space.gutter}>{children}</Inset>
            </ScrollView>
            {footer ? <View style={[styles.footer, styles.wideFooter]}>{footer}</View> : null}
          </View>
        </View>
      ) : (
        <>
          {scroll ? (
            <ScrollView style={styles.fill} contentContainerStyle={[styles.content, styles.centred, { maxWidth: most, paddingHorizontal: edge, paddingBottom: space.xxl }]} keyboardShouldPersistTaps="handled">
              <Inset value={edge}>{children}</Inset>
            </ScrollView>
          ) : (
            <View style={styles.fill}>{children}</View>
          )}
          {footer ? (
            <View style={[styles.footer, styles.wideFooter, styles.centred, { maxWidth: most, paddingHorizontal: edge }]}>
              <View style={styles.wideActions}>{footer}</View>
            </View>
          ) : null}
        </>
      )}
    </View>
  );
  return (
    <Animated.View entering={glides ? undefined : FadeIn.duration(200)} style={styles.wide}>
      {place ? <Sidebar at={place} /> : null}
      {body}
    </Animated.View>
  );
}

/** Columna de los ajustes y del botón principal. */
export const ASIDE = 420;

const styles = StyleSheet.create({
  wide: { flex: 1, flexDirection: 'row', backgroundColor: color.bg },
  centred: { width: '100%', alignSelf: 'center' },
  split: { flex: 1, flexDirection: 'row', width: '100%', alignSelf: 'center' },
  wideHeader: { height: 72, flexDirection: 'row', alignItems: 'center', gap: space.xs, width: '100%', alignSelf: 'center' },
  wideFooter: { borderTopWidth: 0, backgroundColor: 'transparent', paddingBottom: space.xl },
  wideActions: { width: '100%', maxWidth: 440, alignSelf: 'flex-end' },
  root: { flex: 1, backgroundColor: color.bg, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  fill: { flex: 1 },
  header: { height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.s },
  title: { flex: 1, textAlign: 'center' },
  action: { minWidth: 44, alignItems: 'flex-end' },
  content: { paddingHorizontal: space.gutter, paddingTop: space.m, gap: space.xl },
  footer: {
    paddingHorizontal: space.gutter,
    paddingTop: space.m,
    gap: space.s,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
    backgroundColor: color.bg,
  },
});
