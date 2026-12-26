import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { clock } from '@/core/format';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';

import { useCover, type Coverable } from './useCover';

export function TemplateCard({ template, width, plain, onPress }: { template: Coverable & { summary?: string }; width: number; /** Solo la foto y el nombre, sin letras encima ni datos. */ plain?: boolean; onPress: () => void }) {
  const cover = useCover(template, !plain);
  const { targetDuration, format, music } = template.settings;
  const facts = [targetDuration == null ? 'Todo' : clock(targetDuration), format].join(' · ');
  return (
    <Tap onPress={onPress} accessibilityLabel={`${template.name}. ${template.summary ?? ''} ${facts}`} style={{ width, gap: space.s }}>
      <Image source={cover} style={[styles.cover, { width, height: width * 1.25 }]} contentFit="cover" transition={160} />
      <View>
        <Text variant="label" numberOfLines={1}>
          {template.name}
        </Text>
        <Text variant="small" tone="dim" numberOfLines={1}>
          {template.summary ?? music?.name ?? 'Sin música'}
        </Text>
        {plain ? null : (
          <Text variant="small" tone="faint" numberOfLines={1}>
            {facts}
          </Text>
        )}
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  // Con barras de cine la portada es negra por arriba y por abajo: el filo la separa del fondo.
  cover: { borderRadius: radius.m, backgroundColor: color.raised, borderWidth: 1, borderColor: color.line },
});
