import { createContext, useContext, type ReactNode } from 'react';
import { ScrollView, type AccessibilityRole } from 'react-native';

import { space } from './theme';

/** Margen lateral de lo que contiene a una tira. Con él, la tira llega hasta el borde en vez de cortarse antes. */
export const Inset = createContext(0);

/** Fila que se desplaza de lado a lado, de borde a borde. */
export function Strip({ label, role, gap = space.s, children }: { label?: string; role?: AccessibilityRole; gap?: number; children: ReactNode }) {
  const inset = useContext(Inset);
  return (
    <ScrollView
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
