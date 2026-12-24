import { Image } from 'expo-image';
import { ScrollView, StyleSheet, View } from 'react-native';

import { STYLE_ORDER, STYLES } from '@/core/styles';
import type { EditSettings, StyleId } from '@/core/types';
import { art } from '@/data/art';
import { tick } from '@/ui/haptics';
import { Icon } from '@/ui/Icon';
import { RhythmStrip } from '@/ui/RhythmStrip';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';

const WIDTH = 92;

/** `null` significa que lo elija AutoCut. */
export function StylePicker({ settings, onChange, auto }: { settings: EditSettings; onChange: (style: StyleId | null) => void; auto: boolean }) {
  const chosen = settings.autoStyle ? null : settings.style;
  const profile = chosen && STYLES[chosen];
  const card = (id: StyleId | null) => {
    const active = id === chosen;
    return (
      <Tap
        key={id ?? 'auto'}
        accessibilityRole="radio"
        accessibilityState={{ checked: active }}
        accessibilityLabel={id ? STYLES[id].name : 'Que elija AutoCut'}
        onPress={() => {
          tick();
          onChange(id);
        }}
        style={{ width: WIDTH, gap: 6 }}
      >
        <View style={[styles.frame, active && { borderColor: color.beam }]}>
          {id ? (
            <Image source={art(id)} style={styles.image} contentFit="cover" transition={160} />
          ) : (
            <View style={[styles.image, styles.auto]}>
              <Icon name="look" size={26} tint={color.beam} />
            </View>
          )}
        </View>
        <Text variant="small" tone={active ? 'text' : 'dim'} numberOfLines={1} style={styles.name}>
          {id ? STYLES[id].name : 'Que elija'}
        </Text>
      </Tap>
    );
  };
  return (
    <View style={{ gap: space.m }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Estilo">
        {auto ? card(null) : null}
        {/* El elegido va primero: con diez estilos podría quedar fuera de la vista. */}
        {[...STYLE_ORDER].sort((a, b) => Number(b === settings.style) - Number(a === settings.style)).map(card)}
      </ScrollView>
      <Text variant="small" tone="dim">
        {profile ? profile.summary : 'Mirará qué aparece, cuánto movimiento hay y si alguien habla. Al terminar te dirá qué ha elegido y por qué.'}
      </Text>
      {chosen ? <RhythmStrip style={chosen} transitions={settings.transitions} pace={settings.pace} height={12} active /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexGrow: 0, marginHorizontal: -space.gutter },
  row: { gap: space.s, paddingHorizontal: space.gutter },
  frame: { width: WIDTH, height: WIDTH * 1.25, borderRadius: radius.m, borderWidth: 2, borderColor: 'transparent', padding: 2 },
  image: { flex: 1, borderRadius: radius.m - 3, backgroundColor: color.raised },
  auto: { alignItems: 'center', justifyContent: 'center' },
  name: { textAlign: 'center' },
});
