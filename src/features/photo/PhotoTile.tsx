import { StyleSheet, View } from 'react-native';

import type { PhotoDoc } from '@/data/photos';
import { Icon } from '@/ui/Icon';
import { MediaThumb } from '@/ui/MediaThumb';
import { Tap } from '@/ui/Tap';
import { color, radius } from '@/ui/theme';

export function PhotoTile({ doc, width, height = width, selected, onPress }: { doc: PhotoDoc; width: number; height?: number; selected?: boolean; onPress: () => void }) {
  return (
    <Tap onPress={onPress} accessibilityRole={selected == null ? 'button' : 'checkbox'} accessibilityState={selected == null ? undefined : { checked: selected }} accessibilityLabel={doc.name}>
      <MediaThumb media={{ ref: doc.cover ?? doc.ref, kind: 'photo' }} time={0} style={{ width, height, borderRadius: radius.s, opacity: selected === false ? 0.6 : 1 }} />
      {selected != null ? <View style={[styles.check, selected && styles.on]}>{selected ? <Icon name="check" size={14} tint={color.onLight} /> : null}</View> : null}
    </Tap>
  );
}

const styles = StyleSheet.create({
  check: { position: 'absolute', right: 6, bottom: 6, width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: '#FFFFFF', backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
  on: { backgroundColor: color.text },
});
