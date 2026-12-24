import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { clock } from '@/core/format';
import type { MediaItem, SubjectKind } from '@/core/types';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { MediaThumb } from '@/ui/MediaThumb';
import { Segmented } from '@/ui/Segmented';
import { Sheet } from '@/ui/Sheet';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { radius, space } from '@/ui/theme';

const SEEN: Record<SubjectKind, string> = { person: 'personas', animal: 'animales', food: 'comida o bebida', vehicle: 'vehículos', object: 'objetos' };

/** Un archivo del proyecto. Al tocarlo se decide si es imprescindible, si sobra o si se quita. */
export function MaterialCell({
  media,
  size,
  onChange,
  onRemove,
}: {
  media: MediaItem;
  size: number;
  onChange: (use: MediaItem['use']) => void;
  onRemove?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const seen = (Object.keys(SEEN) as SubjectKind[]).filter((k) => media.sightings?.some((s) => s.kind === k)).map((k) => SEEN[k]);
  const state = media.use === 'must' ? ', imprescindible' : media.use === 'skip' ? ', no se usará' : '';
  return (
    <>
      <Tap onPress={() => setOpen(true)} accessibilityLabel={`Opciones de ${media.name}${state}`} style={{ width: size, height: size }}>
        <MediaThumb
          media={media}
          time={Math.min(1, media.duration / 2)}
          style={{ width: size, height: size, borderRadius: radius.s, opacity: media.use === 'skip' ? 0.3 : 1 }}
        />
        {media.use ? (
          <View style={styles.mark}>
            <Icon name={media.use === 'must' ? 'star' : 'hide'} size={13} filled={media.use === 'must'} />
          </View>
        ) : null}
        <View style={styles.length}>
          <Text variant="time" style={styles.lengthText}>
            {media.kind === 'photo' ? 'Foto' : clock(media.duration)}
          </Text>
        </View>
      </Tap>
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <View style={styles.head}>
          <MediaThumb media={media} time={Math.min(1, media.duration / 2)} style={styles.thumb} />
          <View style={{ flex: 1 }}>
            <Text variant="heading" numberOfLines={1}>
              {media.name}
            </Text>
            <Text variant="small" tone="faint">
              {[media.kind === 'photo' ? 'Foto' : clock(media.duration), `${media.width} × ${media.height}`, seen.length ? `Se ven ${seen.join(', ')}` : null]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
        </View>
        <Segmented
          label="Uso en el montaje"
          value={media.use ?? 'auto'}
          onChange={(v) => onChange(v === 'auto' ? undefined : v)}
          options={[
            { value: 'skip', label: 'No usar' },
            { value: 'auto', label: 'Automático' },
            { value: 'must', label: 'Imprescindible' },
          ]}
        />
        <View style={styles.actions}>
          {onRemove ? (
            <Button
              label="Quitar"
              kind="danger"
              style={{ flex: 1 }}
              onPress={() => {
                setOpen(false);
                onRemove();
              }}
            />
          ) : null}
          <Button label="Listo" kind="secondary" style={{ flex: 1 }} onPress={() => setOpen(false)} />
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  mark: { position: 'absolute', top: 5, right: 5, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' },
  length: { position: 'absolute', left: 5, bottom: 5, paddingHorizontal: 6, borderRadius: 5, backgroundColor: 'rgba(0,0,0,0.65)' },
  lengthText: { fontSize: 11, lineHeight: 18 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingBottom: space.m },
  thumb: { width: 56, height: 56, borderRadius: radius.s },
  actions: { flexDirection: 'row', gap: space.m, paddingTop: space.s },
});
