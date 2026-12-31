import { StyleSheet, View } from 'react-native';

import { patchMask } from '@/core/photo/edit';
import type { LocalTone, Mask } from '@/core/photo/types';
import { Button, IconButton } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { tick } from '@/ui/haptics';
import { Icon, type IconName } from '@/ui/Icon';
import { Loader } from '@/ui/Loader';
import { Notice } from '@/ui/Notice';
import { Segmented } from '@/ui/Segmented';
import { signed, Slider } from '@/ui/Slider';
import { Strip } from '@/ui/Strip';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';
import { useWide } from '@/ui/wide';

import type { MaskTool, NewMask, Quick } from '../useMaskTool';
import type { EditActions } from '../usePhotoEdit';
import { stops } from './Tune';

const NEW: { id: NewMask; label: string; icon: IconName }[] = [
  { id: 'subject', label: 'Sujeto', icon: 'voice' },
  { id: 'background', label: 'Fondo', icon: 'photos' },
  { id: 'object', label: 'Tocar', icon: 'select' },
  { id: 'brush', label: 'Pincel', icon: 'brush' },
  { id: 'linear', label: 'Degradado', icon: 'compare' },
  { id: 'radial', label: 'Radial', icon: 'mask' },
  { id: 'light', label: 'Por luz', icon: 'light' },
  { id: 'color', label: 'Por color', icon: 'pick' },
];
const QUICK: { id: Quick; label: string }[] = [
  { id: 'blur', label: 'Desenfocar el fondo' },
  { id: 'lift', label: 'Iluminar al sujeto' },
  { id: 'mono', label: 'Fondo en blanco y negro' },
];

const LOCAL: { id: keyof LocalTone; label: string; signed: boolean }[] = [
  { id: 'exposure', label: 'Exposición', signed: true },
  { id: 'contrast', label: 'Contraste', signed: true },
  { id: 'highlights', label: 'Luces', signed: true },
  { id: 'shadows', label: 'Sombras', signed: true },
  { id: 'temp', label: 'Temperatura', signed: true },
  { id: 'tint', label: 'Matiz', signed: true },
  { id: 'saturation', label: 'Saturación', signed: true },
  { id: 'clarity', label: 'Claridad', signed: true },
  { id: 'dehaze', label: 'Quitar bruma', signed: true },
  { id: 'sharpen', label: 'Nitidez', signed: false },
  { id: 'denoise', label: 'Reducir ruido', signed: false },
  { id: 'blur', label: 'Desenfoque', signed: false },
];

export function MasksPanel({ actions, tool, picking, onPick }: { actions: EditActions; tool: MaskTool; picking: 'object' | 'color' | null; onPick: (what: 'object' | 'color' | null) => void }) {
  const { masks } = actions.edit;
  if (tool.mask) return <MaskEditor actions={actions} tool={tool} mask={tool.mask} />;
  return (
    <>
      {tool.busy ? (
        <View style={styles.row}>
          <Loader label="Buscando en la foto" />
          <Text variant="small" tone="dim" style={{ flex: 1 }}>
            Buscando en la foto… La primera vez tarda más, porque se descarga el modelo.
          </Text>
        </View>
      ) : picking ? (
        <View style={styles.row}>
          <Text variant="small" tone="dim" style={{ flex: 1 }}>
            {picking === 'object' ? 'Toca en la foto lo que quieras seleccionar.' : 'Toca en la foto el color que quieras seleccionar.'}
          </Text>
          <Button label="Cancelar" kind="secondary" style={styles.small} onPress={() => onPick(null)} />
        </View>
      ) : (
        <Text variant="small" tone="dim">
          {tool.full ? 'Ya hay ocho selecciones, el máximo.' : 'Elige una zona y cambia solo esa parte.'}
        </Text>
      )}
      <Strip label="Nueva selección">
        {NEW.map((m) => (
          <Tap
            key={m.id}
            disabled={tool.full || tool.busy}
            accessibilityLabel={`Nueva selección: ${m.label}`}
            onPress={() => {
              tick();
              if (m.id === 'object' || m.id === 'color') onPick(m.id);
              else {
                onPick(null);
                tool.create(m.id);
              }
            }}
            style={[styles.tile, picking === m.id && { backgroundColor: color.pressed }, (tool.full || tool.busy) && { opacity: 0.4 }]}
          >
            <Icon name={m.icon} size={20} />
            <Text variant="small" style={styles.tileLabel} numberOfLines={1}>
              {m.label}
            </Text>
          </Tap>
        ))}
      </Strip>
      {tool.note ? <Notice>{tool.note}</Notice> : null}
      {masks.length === 0 ? (
        <Field label="De un toque">
          <Strip label="De un toque">
            {QUICK.map((q) => (
              <Button key={q.id} label={q.label} kind="secondary" style={styles.small} disabled={tool.busy} onPress={() => tool.quick(q.id)} />
            ))}
          </Strip>
        </Field>
      ) : (
        <View style={{ gap: space.xs }}>
          {masks.map((m) => (
            <Tap key={m.id} onPress={() => tool.open(m)} accessibilityLabel={`Editar la selección ${m.name}`} style={styles.mask}>
              <Text variant="label" style={{ flex: 1 }}>
                {m.name}
              </Text>
              <Icon name="right" size={18} tint={color.faint} />
            </Tap>
          ))}
        </View>
      )}
    </>
  );
}

function MaskEditor({ actions: { begin, drag, set }, tool, mask }: { actions: EditActions; tool: MaskTool; mask: Mask }) {
  const wide = useWide();
  const change = (part: object) => drag((e) => patchMask(e, mask.id, (m) => ({ ...m, ...part }) as Mask));
  const painted = mask.kind === 'area' || mask.kind === 'brush';
  // En una selección hecha con IA lo que más se busca es separar al sujeto del fondo.
  const list = mask.kind === 'area' ? [LOCAL[LOCAL.length - 1], ...LOCAL.slice(0, -1)] : LOCAL;
  return (
    <>
      <View style={styles.head}>
        <IconButton icon="back" size={18} label="Ver todas las selecciones" onPress={() => tool.open(null)} style={styles.back} />
        <Text variant="heading" style={{ flex: 1 }} numberOfLines={1}>
          {mask.name}
        </Text>
        <IconButton icon="eye" size={18} label={tool.visible ? 'No verla en rojo' : 'Verla en rojo'} style={tool.visible && styles.on} onPress={() => tool.setVisible(!tool.visible)} />
        <IconButton icon="invert" size={18} label="Invertir la selección" style={mask.invert && styles.on} onPress={() => set((e) => patchMask(e, mask.id, (m) => ({ ...m, invert: !m.invert })))} />
        <IconButton
          icon="trash"
          size={18}
          label="Eliminar la selección"
          onPress={() => {
            set((e) => ({ ...e, masks: e.masks.filter((m) => m.id !== mask.id) }));
            tool.open(null);
          }}
        />
      </View>
      {painted ? (
        <Segmented
          label="Qué hacer"
          value={tool.mode}
          onChange={tool.setMode}
          options={[
            { value: 'tune', label: 'Ajustar' },
            { value: 'add', label: 'Añadir' },
            { value: 'remove', label: 'Quitar' },
          ]}
        />
      ) : null}
      {tool.note ? <Notice>{tool.note}</Notice> : null}
      {painted && tool.mode !== 'tune' ? (
        <>
          <Text variant="small" tone="dim">
            {tool.busy ? 'Buscando en la foto…' : mask.kind === 'area' ? `Toca un objeto para ${tool.mode === 'add' ? 'sumarlo' : 'quitarlo'}, o pinta encima.` : wide ? 'Pinta con el ratón. Con la rueda te acercas, y el pincel se hace más fino.' : 'Pinta con el dedo. Con dos te acercas, y el pincel se hace más fino.'}
          </Text>
          <Slider label="Grosor" value={tool.size} min={0.008} max={0.16} step={0.001} origin={0.04} format={(v) => String(Math.round((v / 0.16) * 100))} onChange={tool.setSize} />
          <Slider label="Suavidad del borde" value={tool.soft} min={0} max={1} origin={0.5} onChange={tool.setSoft} />
        </>
      ) : (
        <>
          {mask.kind === 'radial' ? <Slider label="Suavidad del borde" value={mask.feather} min={0.02} max={1} origin={0.6} onBegin={begin} onChange={(feather) => change({ feather })} /> : null}
          {mask.kind === 'light' ? (
            <>
              <Slider label="Desde" value={mask.low} min={0} max={1} origin={0.6} onBegin={begin} onChange={(low) => change({ low: Math.min(low, mask.high) })} />
              <Slider label="Hasta" value={mask.high} min={0} max={1} origin={1} onBegin={begin} onChange={(high) => change({ high: Math.max(high, mask.low) })} />
              <Slider label="Suavidad del borde" value={mask.feather} min={0.01} max={0.5} origin={0.15} onBegin={begin} onChange={(feather) => change({ feather })} />
            </>
          ) : null}
          {mask.kind === 'color' ? <Slider label="Colores parecidos" value={mask.range} min={0.02} max={0.3} step={0.002} origin={0.1} format={(v) => String(Math.round((v / 0.3) * 100))} onBegin={begin} onChange={(range) => change({ range })} /> : null}
          {list.map(({ id, label, signed: both }) => (
            <Slider
              key={id}
              label={label}
              value={mask.tone[id]}
              min={both ? -1 : 0}
              max={1}
              origin={0}
              format={id === 'exposure' ? stops : both ? signed : undefined}
              onBegin={begin}
              onChange={(v) => drag((e) => patchMask(e, mask.id, (m) => ({ ...m, tone: { ...m.tone, [id]: v } })))}
            />
          ))}
          <Slider label="Fuerza de toda la selección" value={mask.amount} min={0} max={1} origin={1} onBegin={begin} onChange={(amount) => change({ amount })} />
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  small: { height: 38, paddingHorizontal: 14 },
  tile: { width: 78, height: 66, borderRadius: radius.m, backgroundColor: color.raised, alignItems: 'center', justifyContent: 'center', gap: 6 },
  tileLabel: { fontSize: 12, lineHeight: 15 },
  mask: { flexDirection: 'row', alignItems: 'center', height: 46, borderRadius: radius.m, backgroundColor: color.surface, paddingHorizontal: space.l },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginVertical: -space.xs },
  back: { marginLeft: -space.m },
  on: { backgroundColor: color.pressed },
});
