import { useRef, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';

import type { PhotoDoc } from '@/data/photos';
import { Icon } from '@/ui/Icon';
import { MediaThumb } from '@/ui/MediaThumb';
import { lift } from '@/ui/nav';
import { Tap } from '@/ui/Tap';
import { color, radius } from '@/ui/theme';

/** La miniatura de cómo va quedando o, si aún no se ha tocado, la propia foto. */
export const photoCover = (doc: PhotoDoc) => ({ ref: doc.cover ?? doc.ref, kind: 'photo' }) as const;

export function PhotoTile({ doc, width, height = width, selected, onPress }: { doc: PhotoDoc; width: number; height?: number; selected?: boolean; onPress: () => void }) {
  const photo = useRef<ComponentRef<typeof View>>(null);
  const press = () => {
    // Al elegir varias no se abre ninguna.
    if (selected == null) lift(photo.current);
    onPress();
  };
  return (
    <Tap onPress={press} accessibilityRole={selected == null ? 'button' : 'checkbox'} accessibilityState={selected == null ? undefined : { checked: selected }} accessibilityLabel={doc.name}>
      <View ref={photo} style={{ width, height, borderRadius: radius.s, overflow: 'hidden', opacity: selected === false ? 0.6 : 1 }}>
        <MediaThumb media={photoCover(doc)} time={0} style={{ width, height }} />
      </View>
      {selected != null ? <View style={[styles.check, selected && styles.on]}>{selected ? <Icon name="check" size={14} tint={color.onLight} /> : null}</View> : null}
    </Tap>
  );
}

const styles = StyleSheet.create({
  check: { position: 'absolute', right: 6, bottom: 6, width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: '#FFFFFF', backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
  on: { backgroundColor: color.text },
});
