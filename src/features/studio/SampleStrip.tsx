import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { tick } from '@/ui/haptics';
import { Strip } from '@/ui/Strip';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';

const OPTION = 70;

/** Opciones que se eligen viéndolas aplicadas a un fotograma del proyecto. */
export function SampleStrip<T extends string>({
  label,
  options,
  value,
  samples,
  onChange,
}: {
  label: string;
  options: { value: T; name: string }[];
  value: T;
  samples: Record<string, string> | null;
  onChange: (value: T) => void;
}) {
  const chosen = options.findIndex((o) => o.value === value);
  return (
    <Strip key={label} role="radiogroup" label={label} openAt={Math.max(0, chosen - 1) * (OPTION + space.s)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Tap
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            accessibilityLabel={o.name}
            onPress={() => {
              tick();
              onChange(o.value);
            }}
            style={styles.option}
          >
            <View style={[styles.frame, active && { borderColor: color.beam }]}>{samples?.[o.value] ? <Image source={{ uri: samples[o.value] }} style={styles.image} contentFit="cover" /> : null}</View>
            <Text variant="small" tone={active ? 'text' : 'faint'} numberOfLines={1} style={styles.name}>
              {o.name}
            </Text>
          </Tap>
        );
      })}
    </Strip>
  );
}

const styles = StyleSheet.create({
  option: { width: OPTION, gap: 6, alignItems: 'center' },
  frame: { width: 66, height: 84, borderRadius: radius.s + 2, borderWidth: 2, borderColor: 'transparent', backgroundColor: color.raised, padding: 2 },
  image: { flex: 1, borderRadius: radius.s - 2 },
  name: { fontSize: 12, lineHeight: 16 },
});
