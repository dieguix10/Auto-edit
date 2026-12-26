import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from './Button';
import { glides, router } from './nav';
import { Inset } from './Strip';
import { Text } from './Text';
import { color, MAX_WIDTH, space } from './theme';

interface Props {
  title?: string;
  /** Acción a la derecha de la cabecera. */
  action?: ReactNode;
  /** Barra fija inferior, normalmente la acción principal. */
  footer?: ReactNode;
  onBack?: () => void;
  scroll?: boolean;
  /** Detrás de todo. */
  backdrop?: ReactNode;
  children: ReactNode;
}

export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** Pantalla interior: cabecera compacta, contenido y pie opcional. */
export function Screen({ title, action, footer, onBack = goBack, scroll = true, backdrop, children }: Props) {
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
          <Inset value={space.gutter}>{children}</Inset>
        </ScrollView>
      ) : (
        <View style={styles.fill}>{children}</View>
      )}
      {footer ? <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.l) }]}>{footer}</View> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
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
