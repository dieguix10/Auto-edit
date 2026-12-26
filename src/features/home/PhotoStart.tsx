import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useAddPhotos } from '@/features/photo/useAddPhotos';
import { Icon } from '@/ui/Icon';
import { Notice } from '@/ui/Notice';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';

/** Entrada al estudio de fotos: abre la galería directamente. */
export function PhotoStart() {
  const { add, busy, error, route } = useAddPhotos();
  const open = async () => {
    const next = route(await add());
    if (next) router.push(next);
  };
  return (
    <>
      <Tap disabled={!!busy} onPress={() => void open()} accessibilityLabel="Editar fotos. Luz, color, selecciones con IA, borrar objetos y recorte" style={styles.tile}>
        <View style={styles.icon}>
          <Icon name="mixer" size={20} />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <Text variant="heading">Editar fotos</Text>
          <Text variant="small" tone="dim">
            {busy ? `Abriendo ${Math.min(busy.done + 1, busy.total)} de ${busy.total}…` : 'Luz, color, selecciones, borrar y recortar'}
          </Text>
        </View>
        <Icon name="right" size={18} tint={color.faint} />
      </Tap>
      {error ? <Notice kind="error">{error}</Notice> : null}
    </>
  );
}

const styles = StyleSheet.create({
  tile: { flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.m, paddingRight: space.l, borderRadius: radius.m, backgroundColor: color.surface },
  icon: { width: 44, height: 44, borderRadius: radius.s + 2, backgroundColor: color.raised, alignItems: 'center', justifyContent: 'center' },
});
