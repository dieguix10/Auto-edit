import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { neutralise } from '@/core/photo/auto';
import { HUES, isTouched, NO_EDIT, NO_TONE, isEdited, isLocalNeutral, pasteEdit, patchMask, resetPart, type Part } from '@/core/photo/edit';
import { hueOf } from '@/core/photo/oklab';
import type { HueId, Point } from '@/core/photo/types';
import { createId } from '@/core/id';
import { usePhotos, type PhotoDoc } from '@/data/photos';
import { usePreferences } from '@/data/preferences';
import type { Histogram, PhotoLab } from '@/engine/photoTypes';
import { Appear } from '@/ui/Appear';
import { Button, IconButton } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { tick } from '@/ui/haptics';
import { Icon } from '@/ui/Icon';
import { useKeys } from '@/ui/keys';
import { router } from '@/ui/nav';
import { Notice } from '@/ui/Notice';
import { goBack } from '@/ui/Screen';
import { Sheet } from '@/ui/Sheet';
import { Inset } from '@/ui/Strip';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, MAX_WIDTH, radius, space } from '@/ui/theme';
import { ToolRail, ToolTabs, type ToolTab } from '@/ui/ToolTabs';
import { useEvent } from '@/ui/useEvent';
import { useWide } from '@/ui/wide';

import type { FirstStep } from './first';
import { DetailPanel, FinishPanel, HealPanel, LightPanel, PhotoColorPanel } from './panels/BasicPanels';
import { CropPanel } from './panels/CropPanel';
import { CurvePanel, hill } from './panels/CurvePanel';
import { LookPanel } from './panels/LookPanel';
import { MasksPanel } from './panels/MasksPanel';
import { MixerPanel } from './panels/MixerPanel';
import { WheelsPanel } from './panels/WheelsPanel';
import { Opening } from './Opening';
import { PhotoStage } from './PhotoStage';
import { SaveSheet } from './SaveSheet';
import type { StageMode } from './stage';
import { useMaskTool } from './useMaskTool';
import { usePhotoEdit } from './usePhotoEdit';

const TOOLS: ToolTab<Part>[] = [
  { id: 'look', label: 'Filtros', icon: 'color' },
  { id: 'light', label: 'Luz', icon: 'light' },
  { id: 'color', label: 'Color', icon: 'tint' },
  { id: 'crop', label: 'Recortar', icon: 'crop' },
  { id: 'masks', label: 'Selección', icon: 'select' },
  { id: 'patches', label: 'Borrar', icon: 'heal' },
  { id: 'detail', label: 'Detalle', icon: 'detail' },
  { id: 'curves', label: 'Curvas', icon: 'curve' },
  { id: 'mixer', label: 'Mezcla', icon: 'mixer' },
  { id: 'wheels', label: 'Etalonaje', icon: 'wheels' },
  { id: 'effects', label: 'Acabado', icon: 'effects' },
];
/** Las que tienen un botón propio para volver atrás, o no tendría sentido vaciar de golpe. */
const OWN_RESET: Part[] = ['crop', 'patches', 'masks'];

type Picking = 'grey' | 'hue' | 'object' | 'color';
const PICK_HINT: Record<Picking, string> = {
  grey: 'Toca algo gris o blanco',
  hue: 'Toca un color',
  object: 'Toca lo que quieras seleccionar',
  color: 'Toca un color',
};

const FIRST_TOOL: Record<FirstStep, Part> = { auto: 'light', blur: 'masks', mono: 'masks', erase: 'patches', crop: 'crop' };

export function PhotoStudio({ doc, uri, first }: { doc: PhotoDoc; /** Falta un instante, mientras se busca el archivo. */ uri: string | null; /** Lo que se tocó en la portada. */ first?: FirstStep }) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const wide = useWide();
  const actions = usePhotoEdit(doc.id);
  const { edit, begin, drag, set } = actions;
  const [lab, setLab] = useState<PhotoLab | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tool, setTool] = useState<Part>(first ? FIRST_TOOL[first] : 'look');
  const [picking, setPicking] = useState<Picking | null>(null);
  const [plain, setPlain] = useState(false);
  const [info, setInfo] = useState(false);
  const [clip, setClip] = useState(false);
  const [histogram, setHistogram] = useState<Histogram | null>(null);
  const [healSize, setHealSize] = useState(0.022);
  const [hue, setHue] = useState<HueId>('blue');
  // Lista fija mientras la hoja está abierta: si cambiara al repintar, se revelaría otra vez.
  const [saving, setSaving] = useState<PhotoDoc[] | null>(null);
  const [menu, setMenu] = useState(false);
  const [removing, setRemoving] = useState(false);
  const masks = useMaskTool(lab, actions);
  const [guide] = useState(() => !usePreferences.getState().knowsPhoto);
  const [held, setHeld] = useState(false);

  const begun = useRef(false);
  const beginWith = useEvent(() => {
    // Al recargar la página la foto ya tiene cambios: no se repite.
    if (!lab || begun.current || isEdited(edit)) return;
    begun.current = true;
    if (first === 'auto') set((e) => ({ ...e, tone: lab.auto(e) }));
    if (first === 'blur' || first === 'mono') masks.quick(first);
  });
  useEffect(() => beginWith(), [lab, beginWith]);

  // La miniatura se renueva cuando la mano para: hacerlo en cada paso frenaría el arrastre.
  useEffect(() => {
    if (!lab) return;
    const timer = setTimeout(() => void lab.cover(edit).then((cover) => cover && usePhotos.getState().setCover(doc.id, cover)), 900);
    return () => clearTimeout(timer);
  }, [lab, edit, doc.id]);

  const { mask } = masks;
  const painting = tool === 'masks' && masks.mode !== 'tune' && (mask?.kind === 'area' || mask?.kind === 'brush');
  const mode: StageMode =
    tool === 'crop'
      ? { kind: 'crop' }
      : picking
        ? { kind: 'tap' }
        : tool === 'patches'
          ? { kind: 'paint', r: healSize }
          : painting
            ? { kind: 'paint', r: masks.size }
            : tool === 'masks' && (mask?.kind === 'linear' || mask?.kind === 'radial')
              ? { kind: 'shape', mask }
              : { kind: 'look' };
  // Una selección sin ajustes no se notaría: se enseña en rojo hasta que cambia algo.
  const show = tool === 'masks' && mask && (masks.visible || painting || isLocalNeutral(mask.tone)) ? mask.id : null;

  const choose = (next: Part) => {
    setPicking(null);
    if (next === 'masks' && tool === 'masks') masks.open(null);
    setTool(next);
  };
  const pick = (what: Picking | null) => setPicking((p) => (p === what ? null : what));

  const onTap = (at: Point) => {
    if (!lab || !picking) return;
    tick();
    if (picking === 'grey') set((e) => ({ ...e, tone: { ...e.tone, ...neutralise(lab.colorAt(at)) } }));
    if (picking === 'hue') {
      const angle = hueOf(lab.labAt(at));
      const away = (a: number) => Math.abs(((a - angle + 540) % 360) - 180);
      setHue([...HUES].sort((a, b) => away(a.angle) - away(b.angle))[0].id);
    }
    if (picking === 'object') void masks.pickObject(at);
    if (picking === 'color') masks.pickColor(at);
    setPicking(null);
  };
  const onPaint = (path: Point[], phase: 'start' | 'move' | 'end' | 'cancel', r: number) => {
    if (tool === 'masks') return masks.onPaint(path, phase, r);
    if (!lab || phase !== 'end') return;
    set((e) => ({ ...e, patches: [...e.patches, { id: createId('r'), path, r, ...lab.patch(e, path, r) }] }));
  };

  const auto = lab && tool !== 'crop' && tool !== 'masks' && tool !== 'patches' ? () => {
    tick();
    const tone = lab.auto(edit);
    // Si ya está puesto, el mismo botón lo quita.
    set((e) => ({ ...e, tone: JSON.stringify(tone) === JSON.stringify(e.tone) ? NO_TONE : tone }));
  } : null;

  const measuring = info || tool === 'curves';
  const height = Math.round(Math.min(300, Math.max(210, window.height * 0.31)));
  const leave = () => {
    goBack();
  };
  const save = () => setSaving([{ ...doc, edit }]);
  const redo = () => actions.canRedo && actions.redo();
  useKeys({
    'mod+z': () => actions.canUndo && actions.undo(),
    'mod+shift+z': redo,
    'mod+y': redo,
    'mod+s': () => lab && save(),
  });

  const steps = (
    <>
      <IconButton icon="undo" size={19} label="Deshacer" keys="Ctrl+Z" disabled={!actions.canUndo} onPress={actions.undo} />
      <IconButton icon="redo" size={19} label="Rehacer" keys="Ctrl+Y" disabled={!actions.canRedo} onPress={actions.redo} />
    </>
  );
  const rest = (
    <>
      <IconButton icon="more" label="Más opciones" onPress={() => setMenu(true)} />
      <Button label="Guardar" disabled={!lab} style={styles.save} onPress={save} />
    </>
  );
  const stage = (
    <View style={{ flex: 1 }}>
      {uri ? (
      <PhotoStage
        uri={uri}
        edit={edit}
        mode={mode}
        show={show}
        plain={plain}
        clip={clip && info}
        onHistogram={measuring ? setHistogram : undefined}
        onLab={setLab}
        onError={setError}
        onTap={onTap}
        onPaint={onPaint}
        onShape={(next, phase) => {
          if (phase === 'start') begin();
          else drag((e) => patchMask(e, next.id, () => next));
        }}
        onCrop={(crop, phase) => {
          if (phase === 'start') begin();
          else drag((e) => ({ ...e, crop }));
        }}
        onHold={(on) => {
          setPlain(on);
          if (on) {
            setHeld(true);
            usePreferences.getState().set({ knowsPhoto: true });
          }
        }}
      />
      ) : null}
      {!lab && !error ? <Opening doc={doc} /> : null}
      {!lab && error ? (
        <View style={styles.wait}>
          <Notice kind="error" title="No se ha podido abrir">
            {error}
          </Notice>
        </View>
      ) : null}
      {lab && error ? (
        <View style={styles.wait}>
          <Notice kind="error">{error}</Notice>
        </View>
      ) : null}
      {lab && tool !== 'crop' ? (
        <View style={styles.over} pointerEvents="box-none">
          {auto ? (
            <Tap onPress={auto} accessibilityLabel="Ajuste automático" style={styles.pill}>
              <Icon name="auto" size={16} />
              <Text variant="label">Auto</Text>
            </Tap>
          ) : (
            <View />
          )}
          <View style={styles.right}>
            <Tap onPress={() => setInfo(!info)} accessibilityLabel={info ? 'Ocultar el histograma' : 'Ver el histograma'} style={[styles.round, info && styles.on]}>
              <Icon name="histogram" size={17} />
            </Tap>
            <Tap onPressIn={() => setPlain(true)} onPressOut={() => setPlain(false)} accessibilityLabel="Mantener pulsado para ver la original" style={styles.round}>
              <Icon name="compare" size={17} />
            </Tap>
          </View>
        </View>
      ) : null}
      {lab && (plain || picking || (guide && !held && isEdited(edit) && mode.kind === 'look')) ? (
        <View style={styles.hint} pointerEvents="none">
          <Text variant="small">{plain ? 'Original' : picking ? PICK_HINT[picking] : 'Mantén pulsada la foto para ver la original'}</Text>
        </View>
      ) : null}
      {info && histogram && tool !== 'crop' ? <HistogramCard value={histogram} clip={clip} onPress={() => setClip(!clip)} /> : null}
    </View>
  );
  const options = (
    <Inset value={space.gutter}>
      <Appear key={lab ? 'ready' : 'wait'} style={{ gap: space.l }}>
        {!lab ? null : tool === 'look' ? (
          <LookPanel actions={actions} lab={lab} />
        ) : tool === 'light' ? (
          <LightPanel actions={actions} />
        ) : tool === 'color' ? (
          <PhotoColorPanel actions={actions} picking={picking === 'grey'} onPick={() => pick('grey')} />
        ) : tool === 'crop' ? (
          <CropPanel actions={actions} lab={lab} />
        ) : tool === 'masks' ? (
          <MasksPanel actions={actions} tool={masks} picking={picking === 'object' || picking === 'color' ? picking : null} onPick={setPicking} />
        ) : tool === 'patches' ? (
          <HealPanel actions={actions} size={healSize} onSize={setHealSize} />
        ) : tool === 'detail' ? (
          <DetailPanel actions={actions} />
        ) : tool === 'curves' ? (
          <CurvePanel actions={actions} histogram={histogram} />
        ) : tool === 'mixer' ? (
          <MixerPanel actions={actions} value={hue} onChange={setHue} picking={picking === 'hue'} onPick={() => pick('hue')} />
        ) : tool === 'wheels' ? (
          <WheelsPanel actions={actions} />
        ) : (
          <FinishPanel actions={actions} />
        )}
        {lab && !OWN_RESET.includes(tool) && isTouched(edit, tool) ? <Button label={`Restablecer ${TOOLS.find((t) => t.id === tool)!.label.toLowerCase()}`} kind="plain" onPress={() => set((e) => resetPart(e, tool))} /> : null}
      </Appear>
    </Inset>
  );
  const marked = (id: Part) => isTouched(edit, id);
  const sheets = (
    <>
      {saving && lab ? <SaveSheet docs={saving} lab={lab} onClose={() => setSaving(null)} /> : null}
      {menu ? (
        <PhotoMenu
          doc={doc}
          onClose={() => setMenu(false)}
          onPaste={(from) => set((e) => pasteEdit(e, from))}
          onReset={() => {
            masks.open(null);
            set(() => NO_EDIT);
          }}
          onRemove={() => setRemoving(true)}
        />
      ) : null}
      <ConfirmSheet
        visible={removing}
        title="¿Eliminar esta foto?"
        message="Se borran la copia que guarda AutoCut y sus ajustes. La foto original no se toca."
        action="Eliminar foto"
        onConfirm={() => {
          leave();
          void usePhotos.getState().remove([doc.id]);
        }}
        onClose={() => setRemoving(false)}
      />
    </>
  );

  if (wide) {
    return (
      <View style={styles.wide}>
        <View style={styles.header}>
          <IconButton icon="back" label="Volver" onPress={leave} />
          <Text variant="heading" numberOfLines={1} style={{ flexShrink: 1, marginRight: space.l }}>
            {doc.name}
          </Text>
          {steps}
          <View style={{ flex: 1 }} />
          {rest}
        </View>
        <View style={styles.desk}>
          {stage}
          <ScrollView key={`${tool}:${mask?.id ?? ''}`} style={styles.aside} contentContainerStyle={styles.panel} keyboardShouldPersistTaps="handled">
            {options}
          </ScrollView>
          <ToolRail tabs={TOOLS} value={tool} onChange={choose} marked={marked} />
        </View>
        {sheets}
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <IconButton icon="back" label="Volver" onPress={leave} />
        <View style={styles.steps}>{steps}</View>
        {rest}
      </View>

      {stage}

      <ScrollView key={`${tool}:${mask?.id ?? ''}`} style={{ height, flexGrow: 0 }} contentContainerStyle={styles.panel} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {options}
      </ScrollView>

      <View style={{ paddingBottom: Math.max(insets.bottom, space.s) }}>
        <ToolTabs tabs={TOOLS} value={tool} onChange={choose} marked={marked} />
      </View>

      {sheets}
    </View>
  );
}

function HistogramCard({ value, clip, onPress }: { value: Histogram; clip: boolean; onPress: () => void }) {
  const [w, h] = [124, 52];
  const at = ([x, y]: Point): Point => [x * w, (1 - y) * h];
  return (
    <Tap onPress={onPress} accessibilityLabel={clip ? 'No marcar lo quemado' : 'Marcar lo quemado y lo negro'} style={[styles.card, clip && { borderColor: color.beam }]}>
      <Svg width={w} height={h}>
        {(['r', 'g', 'b'] as const).map((c) => (
          <Path key={c} d={hill(value[c], at)} fill={{ r: '#FF5A52', g: '#4FD06E', b: '#5B96FF' }[c]} fillOpacity={0.5} />
        ))}
      </Svg>
      <Text variant="small" tone={clip ? 'beam' : 'faint'} style={styles.cardText}>
        {clip ? 'Rojo: quemado · Azul: negro' : 'Toca para ver lo quemado'}
      </Text>
    </Tap>
  );
}

function PhotoMenu({ doc, onClose, onPaste, onReset, onRemove }: { doc: PhotoDoc; onClose: () => void; onPaste: (from: PhotoDoc['edit']) => void; onReset: () => void; onRemove: () => void }) {
  const copied = usePhotos((s) => s.copied);
  const run = (action: () => void) => () => {
    onClose();
    action();
  };
  return (
    <Sheet visible onClose={onClose}>
      <Text variant="title" numberOfLines={1}>
        {doc.name}
      </Text>
      <Text variant="small" tone="dim" style={{ marginBottom: space.s }}>
        {doc.width} × {doc.height}
      </Text>
      <Button label="Copiar ajustes" icon="duplicate" kind="secondary" disabled={!isEdited(doc.edit)} onPress={run(() => usePhotos.getState().copy(doc.edit))} />
      <Button label="Pegar ajustes" icon="paste" kind="secondary" disabled={!copied} onPress={run(() => copied && onPaste(copied))} />
      <Button
        label="Duplicar"
        icon="photos"
        kind="secondary"
        onPress={run(() => {
          usePhotos.getState().duplicate(doc.id);
          router.replace('/photos');
        })}
      />
      <Button label="Volver a la original" icon="undo" kind="secondary" disabled={!isEdited(doc.edit)} onPress={run(onReset)} />
      <Button label="Eliminar foto" icon="trash" kind="danger" onPress={run(onRemove)} />
      <Button label="Cerrar" kind="plain" onPress={onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  wide: { flex: 1, backgroundColor: color.bg },
  desk: { flex: 1, flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  aside: { width: 362, flexGrow: 0, flexShrink: 0, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: color.line },
  root: { flex: 1, backgroundColor: color.bg, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  header: { height: 52, flexDirection: 'row', alignItems: 'center', paddingLeft: space.s, paddingRight: space.l },
  steps: { flex: 1, flexDirection: 'row', justifyContent: 'center', paddingLeft: 60 },
  save: { height: 36, paddingHorizontal: 16 },
  wait: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: space.gutter },
  over: { position: 'absolute', left: space.m, right: space.m, bottom: space.m, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pill: { height: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 13, borderRadius: radius.full, backgroundColor: 'rgba(20,20,22,0.82)' },
  round: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, backgroundColor: 'rgba(20,20,22,0.82)' },
  on: { backgroundColor: color.pressed },
  right: { flexDirection: 'row', gap: space.s },
  hint: { position: 'absolute', alignSelf: 'center', bottom: 60, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.full, backgroundColor: 'rgba(20,20,22,0.82)' },
  card: { position: 'absolute', left: space.m, top: space.m, padding: 8, gap: 4, borderRadius: radius.s, borderWidth: 1, borderColor: 'transparent', backgroundColor: 'rgba(10,10,12,0.78)' },
  cardText: { fontSize: 10, lineHeight: 13, width: 124 },
  panel: { paddingHorizontal: space.gutter, paddingTop: space.l, paddingBottom: space.l, gap: space.l },
});
