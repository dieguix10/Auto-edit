import { View } from 'react-native';

import { TRANSITION_NAMES, TRANSITION_ORDER, TRANSITIONS } from '@/core/styles';
import type { TransitionLevel } from '@/core/types';
import { Chips } from '@/ui/Chips';
import { Segmented } from '@/ui/Segmented';
import { Text } from '@/ui/Text';
import { space } from '@/ui/theme';

import type { PanelProps } from './types';

const LEVELS: TransitionLevel[] = ['none', 'soft', 'strong'];

export function TransitionPanel({ settings, set, kinds = true }: PanelProps & { kinds?: boolean }) {
  const off = settings.transitions === 'none';
  return (
    <View style={{ gap: space.m }}>
      <Segmented
        label="Intensidad de las transiciones"
        options={LEVELS.map((value) => ({ value, label: TRANSITION_NAMES[value] }))}
        value={settings.transitions}
        onChange={(transitions) => set({ transitions })}
      />
      {kinds && !off ? (
        <>
          <Chips
            label="Tipo de transición"
            value={settings.transition}
            onChange={(transition) => set({ transition })}
            options={[{ value: 'mixed', label: 'Variadas' }, ...TRANSITION_ORDER.map((value) => ({ value, label: TRANSITIONS[value].name }))]}
          />
          <Text variant="small" tone="faint">
            {settings.transition === 'mixed' ? 'Reparte varias: las más fuertes, en los cortes que más lo piden' : TRANSITIONS[settings.transition].summary}.
          </Text>
        </>
      ) : null}
    </View>
  );
}
