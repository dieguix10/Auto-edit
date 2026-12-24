import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Text } from './Text';
import { space } from './theme';

/** Un control con su nombre encima. */
export function Field({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.s }}>
      <Text variant="small" tone="dim">
        {label}
      </Text>
      {children}
      {note ? (
        <Text variant="small" tone="faint">
          {note}
        </Text>
      ) : null}
    </View>
  );
}
