import { createContext, useContext, useRef, type ReactNode } from 'react';
import { ScrollView, View, type AccessibilityRole, type ScrollViewInstance } from 'react-native';

import { space } from './theme';
import { useWide } from './wide';

/** Margen lateral de lo que contiene a una tira. Con él, la tira llega hasta el borde en vez de cortarse antes. */
export const Inset = createContext(0);

/** Fila que se desplaza de lado a lado, de borde a borde. En un ordenador hay sitio para verlo todo: se reparte en varias. */
export function Strip({ label, role, gap = space.s, openAt = 0, children }: { label?: string; role?: AccessibilityRole; gap?: number; /** Punto que se ve al aparecer: donde está lo elegido. */ openAt?: number; children: ReactNode }) {
  const inset = useContext(Inset);
  const scroll = useRef<ScrollViewInstance>(null);
  const placed = useRef(false);
  if (useWide()) {
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }} accessibilityRole={role} accessibilityLabel={label}>
        {children}
      </View>
    );
  }
  return (
    <ScrollView
      ref={scroll}
      onContentSizeChange={() => {
        if (!placed.current && openAt > 0) scroll.current?.scrollTo({ x: openAt, animated: false });
        placed.current = true;
      }}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0, marginHorizontal: -inset }}
      contentContainerStyle={{ gap, paddingHorizontal: inset }}
      accessibilityRole={role}
      accessibilityLabel={label}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}
