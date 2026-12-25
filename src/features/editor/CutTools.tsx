import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/ui/Icon';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { space } from '@/ui/theme';

export type CutTool = 'split' | 'duplicate' | 'before' | 'after' | 'still' | 'remove';

const TOOLS: { id: CutTool; icon: IconName; label: string }[] = [
  { id: 'split', icon: 'split', label: 'Dividir' },
  { id: 'duplicate', icon: 'duplicate', label: 'Duplicar' },
  { id: 'before', icon: 'moveLeft', label: 'Antes' },
  { id: 'after', icon: 'moveRight', label: 'Después' },
  { id: 'still', icon: 'camera', label: 'Foto' },
  { id: 'remove', icon: 'trash', label: 'Eliminar' },
];

interface Props {
  onUse: (tool: CutTool) => void;
  /** Se puede dividir en el cabezal. */
  split: boolean;
  /** Hay un clip elegido, y si es el primero o el último. */
  clip: boolean;
  first: boolean;
  last: boolean;
  /** Este dispositivo puede guardar un fotograma. */
  still: boolean;
}

/** Botones de la pestaña Cortar. */
export const CutTools = memo(function CutTools({ onUse, split, clip, first, last, still }: Props) {
  const off: Partial<Record<CutTool, boolean>> = { split: !split, before: first, after: last };
  return (
    <View style={styles.row}>
      {TOOLS.filter((t) => still || t.id !== 'still').map(({ id, icon, label }) => {
        const disabled = !clip || !!off[id];
        return (
          <Tap key={id} onPress={() => onUse(id)} disabled={disabled} style={styles.tool}>
            <View style={{ alignItems: 'center', gap: 5, opacity: disabled ? 0.35 : 1 }}>
              <Icon name={icon} size={20} />
              <Text variant="small" tone="dim" style={styles.label}>
                {label}
              </Text>
            </View>
          </Tap>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: space.m, paddingBottom: space.xs },
  tool: { flex: 1, paddingVertical: space.s },
  label: { fontSize: 11, lineHeight: 14 },
});
