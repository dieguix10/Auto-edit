import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { INK_OPTIONS, SHAPE_ORDER, SHAPES, TEXT_ANIM_ORDER, TEXT_ANIMS } from '@/core/effects';
import { seconds } from '@/core/format';
import type { OverlayItem, ShapeId } from '@/core/types';
import { importFile } from '@/data/mediaStore';
import { readPhoto } from '@/data/photo';
import { openFile } from '@/data/openFile';
import { errorMessage } from '@/engine/types';
import { Button, IconButton } from '@/ui/Button';
import { Chips } from '@/ui/Chips';
import { Field } from '@/ui/Field';
import { Icon, type IconName } from '@/ui/Icon';
import { Notice } from '@/ui/Notice';
import { Slider } from '@/ui/Slider';
import { Swatches } from '@/ui/Swatches';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { Toggle } from '@/ui/Toggle';
import { color, font, radius, space } from '@/ui/theme';

import { FaceChips } from '../studio/FaceChips';
import { layerName, newLayer } from './layers';

const EMOJI = ['❤️', '🔥', '✨', '😂', '😍', '👏', '🎉', '⭐', '📍', '👀', '💯', '🙌', '☀️', '🌊', '✈️', '🍕', '🐶', '🐱', '⚽', '🏆', '🎂', '💍', '🎶', '👇'];

const KINDS: { kind: OverlayItem['kind']; label: string; icon: IconName }[] = [
  { kind: 'text', label: 'Texto', icon: 'captions' },
  { kind: 'emoji', label: 'Emoji', icon: 'emoji' },
  { kind: 'shape', label: 'Dibujo', icon: 'draw' },
  { kind: 'image', label: 'Imagen', icon: 'image' },
];

interface Props {
  items: OverlayItem[];
  selected: string | null;
  time: number;
  total: number;
  onSelect: (item: OverlayItem | null) => void;
  /** Cambio puntual y cambio continuo. */
  set: (items: OverlayItem[]) => void;
  drag: (items: OverlayItem[]) => void;
  begin: () => void;
}

/** Lo que se coloca encima del vídeo: textos, emojis, dibujos e imágenes. */
export function LayersPanel({ items, selected, time, total, onSelect, set, drag, begin }: Props) {
  const [error, setError] = useState<string | null>(null);
  const item = items.find((i) => i.id === selected);

  const add = (kind: OverlayItem['kind'], over: Partial<OverlayItem>) => {
    const layer = newLayer(kind, time, total, over);
    set([...items, layer]);
    onSelect(layer);
  };
  const create = async (kind: OverlayItem['kind']) => {
    setError(null);
    if (kind === 'text') return add(kind, { text: 'Escribe aquí' });
    if (kind === 'emoji') return add(kind, { text: EMOJI[0] });
    if (kind === 'shape') return add(kind, { text: 'arrow', color: '#FFD84D' });
    const picked = await openFile('image/*');
    if (!picked) return;
    try {
      const file = (await readPhoto(picked.file))?.file ?? picked.file;
      const { ref } = await importFile({ uri: '', name: picked.name, file });
      add('image', { ref, text: picked.name.replace(/\.[^.]+$/, '') });
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const change = (patch: Partial<OverlayItem>) => items.map((i) => (i.id === item?.id ? { ...i, ...patch } : i));

  return (
    <View style={{ gap: space.l }}>
      <View style={styles.kinds}>
        {KINDS.map((k) => (
          <Tap key={k.kind} onPress={() => void create(k.kind)} accessibilityLabel={`Añadir ${k.label.toLowerCase()}`} style={styles.kind}>
            <Icon name={k.icon} size={20} />
            <Text variant="small">{k.label}</Text>
          </Tap>
        ))}
      </View>
      {error ? <Notice kind="error">{error}</Notice> : null}
      {items.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: space.s }}>
          {items.map((i) => (
            <Tap key={i.id} onPress={() => onSelect(i)} accessibilityState={{ selected: i.id === selected }} style={[styles.layer, i.id === selected && styles.active]}>
              <Text variant="label" tone={i.id === selected ? 'text' : 'dim'} numberOfLines={1} style={{ maxWidth: 120 }}>
                {layerName(i)}
              </Text>
            </Tap>
          ))}
        </ScrollView>
      ) : (
        <Text variant="small" tone="faint">
          Añade una capa y arrástrala sobre el vídeo. Con dos dedos cambias su tamaño y la giras.
        </Text>
      )}

      {item ? (
        <>
          <View style={styles.row}>
            {item.kind === 'text' || item.kind === 'emoji' ? (
              <TextInput
                value={item.text}
                onFocus={begin}
                onChangeText={(text) => drag(change({ text }))}
                accessibilityLabel={item.kind === 'text' ? 'Texto de la capa' : 'Emoji de la capa'}
                maxLength={item.kind === 'text' ? 120 : 8}
                multiline={item.kind === 'text'}
                selectTextOnFocus
                style={styles.input}
              />
            ) : (
              <Text variant="heading" style={{ flex: 1 }} numberOfLines={1}>
                {layerName(item)}
              </Text>
            )}
            <IconButton
              icon="duplicate"
              size={18}
              label="Duplicar la capa"
              onPress={() => add(item.kind, { ...item, id: newLayer(item.kind, 0, 1, {}).id, x: Math.min(0.9, item.x + 0.06), y: Math.min(0.9, item.y + 0.06) })}
            />
            <IconButton
              icon="trash"
              size={18}
              label="Eliminar la capa"
              onPress={() => {
                set(items.filter((i) => i.id !== item.id));
                onSelect(null);
              }}
            />
          </View>
          {item.kind === 'emoji' ? <Chips label="Emoji" value={item.text} onChange={(text) => set(change({ text }))} options={EMOJI.map((value) => ({ value, label: value }))} /> : null}
          {item.kind === 'shape' ? <Chips label="Dibujo" value={item.text as ShapeId} onChange={(text) => set(change({ text }))} options={SHAPE_ORDER.map((value) => ({ value, label: SHAPES[value] }))} /> : null}
          {item.kind === 'text' ? <FaceChips value={item.style} onChange={(style) => set(change({ style }))} /> : null}
          {item.kind === 'text' || item.kind === 'shape' ? (
            <Swatches label="Color de la capa" options={INK_OPTIONS} value={item.color} onChange={(ink) => set(change({ color: ink ?? '#FFFFFF' }))} />
          ) : null}
          <Slider label="Tamaño" value={item.size} min={0.3} max={4} origin={1} onBegin={begin} onChange={(size) => drag(change({ size }))} />
          <Slider label="Giro" value={item.turn} min={-180} max={180} step={1} origin={0} format={(v) => `${v}°`} onBegin={begin} onChange={(turn) => drag(change({ turn }))} />
          <Slider label="Opacidad" value={item.opacity} min={0.1} max={1} origin={1} onBegin={begin} onChange={(opacity) => drag(change({ opacity }))} />
          <Field label="Cómo entra">
            <Chips label="Animación de la capa" value={item.anim} onChange={(anim) => set(change({ anim }))} options={TEXT_ANIM_ORDER.map((value) => ({ value, label: value === 'type' && item.kind === 'shape' ? 'Se dibuja' : TEXT_ANIMS[value] }))} />
          </Field>
          <Slider label="Aparece en" value={Math.max(0, item.start)} min={0} max={Math.max(0.5, total - 0.5)} step={0.1} format={seconds} onBegin={begin} onChange={(start) => drag(change({ start }))} />
          <Toggle label="Hasta el final" value={item.seconds == null} onChange={(on) => set(change({ seconds: on ? null : 3 }))} />
          {item.seconds == null ? null : <Slider label="Tiempo en pantalla" value={item.seconds} min={0.5} max={Math.max(3, Math.min(30, total))} step={0.1} origin={3} format={seconds} onBegin={begin} onChange={(s) => drag(change({ seconds: s }))} />}
        </>
      ) : items.length > 0 ? (
        <Button label="Quitar todas las capas" kind="plain" onPress={() => set([])} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  kinds: { flexDirection: 'row', gap: space.s },
  kind: { flex: 1, height: 62, borderRadius: radius.m, backgroundColor: color.raised, alignItems: 'center', justifyContent: 'center', gap: 5 },
  layer: { height: 36, paddingHorizontal: 14, borderRadius: radius.s, backgroundColor: color.surface, justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  active: { borderColor: color.beam, backgroundColor: color.raised },
  row: { flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, minHeight: 48, borderRadius: radius.m, backgroundColor: color.surface, paddingHorizontal: space.l, paddingVertical: 13, color: color.text, fontFamily: font.regular, fontSize: 16 },
});
