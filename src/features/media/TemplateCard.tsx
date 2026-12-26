import { Image } from 'expo-image';
import { useRef, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { clock } from '@/core/format';
import { lift } from '@/ui/nav';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';

import { useCover, type Coverable } from './useCover';

export function TemplateCard({ template, width, plain, onPress }: { template: Coverable & { summary?: string }; width: number; /** Solo la foto y el nombre, sin letras encima ni datos. */ plain?: boolean; onPress: () => void }) {
  const cover = useCover(template, !plain);
  const photo = useRef<ComponentRef<typeof View>>(null);
  const { targetDuration, format, music } = template.settings;
  const facts = [targetDuration == null ? 'Todo' : clock(targetDuration), format].join(' · ');
  return (
    <Tap
      onPress={() => {
        lift(photo.current);
        onPress();
      }}
      accessibilityLabel={`${template.name}. ${template.summary ?? ''} ${facts}`}
      style={{ width, gap: space.s }}
    >
      <View ref={photo} style={[styles.cover, { width, height: width * 1.25 }]}>
        <Image source={cover} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} />
      </View>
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
  cover: { borderRadius: radius.m, overflow: 'hidden', backgroundColor: color.raised, borderWidth: 1, borderColor: color.line },
});
