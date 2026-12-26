import { StyleSheet, View } from 'react-native';

import { signed, Slider } from '@/ui/Slider';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';
import { space } from '@/ui/theme';

import type { EditActions } from '../usePhotoEdit';
import { Tune } from './Tune';

export function LightPanel({ actions }: { actions: EditActions }) {
  return (
    <>
      <Tune id="exposure" label="Exposición" actions={actions} />
      <Tune id="contrast" label="Contraste" actions={actions} />
      <Tune id="highlights" label="Luces" actions={actions} />
      <Tune id="shadows" label="Sombras" actions={actions} />
      <Tune id="whites" label="Blancos" actions={actions} />
      <Tune id="blacks" label="Negros" actions={actions} />
    </>
  );
}

export function PhotoColorPanel({ actions, picking, onPick }: { actions: EditActions; picking: boolean; onPick: () => void }) {
  return (
    <>
      <View style={styles.pick}>
        <Text variant="small" tone="dim" style={{ flex: 1 }}>
          {picking ? 'Toca algo que en la realidad sea gris o blanco.' : '¿Se ve amarilla o azulada?'}
        </Text>
        <Button label={picking ? 'Cancelar' : 'Elegir un gris'} icon={picking ? undefined : 'pick'} kind="secondary" style={styles.small} onPress={onPick} />
      </View>
      <Tune id="temp" label="Temperatura" actions={actions} />
      <Tune id="tint" label="Matiz" actions={actions} />
      <Tune id="vibrance" label="Intensidad" actions={actions} />
      <Tune id="saturation" label="Saturación" actions={actions} />
    </>
  );
}

export function DetailPanel({ actions }: { actions: EditActions }) {
  const { edit, begin, drag } = actions;
  return (
    <>
      <Slider label="Nitidez" value={edit.sharpen} min={0} max={1} onBegin={begin} onChange={(sharpen) => drag((e) => ({ ...e, sharpen }))} />
      <Slider label="Reducir ruido" value={edit.denoise} min={0} max={1} onBegin={begin} onChange={(denoise) => drag((e) => ({ ...e, denoise }))} />
      <Tune id="clarity" label="Claridad" actions={actions} />
      <Tune id="texture" label="Textura" actions={actions} />
      <Tune id="dehaze" label="Quitar bruma" actions={actions} />
      <Text variant="small" tone="faint">
        La nitidez y el ruido se juzgan mejor de cerca: toca dos veces la foto.
      </Text>
    </>
  );
}

export function FinishPanel({ actions: { edit, begin, drag } }: { actions: EditActions }) {
  const { effects } = edit;
  const put = (id: keyof typeof effects) => (v: number) => drag((e) => ({ ...e, effects: { ...e.effects, [id]: v } }));
  return (
    <>
      <Slider label="Viñeta" value={effects.vignette} min={-1} max={1} origin={0} format={signed} onBegin={begin} onChange={put('vignette')} />
      {effects.vignette !== 0 ? <Slider label="Zona limpia de la viñeta" value={effects.vignetteSize} min={0} max={1} origin={0.5} onBegin={begin} onChange={put('vignetteSize')} /> : null}
      <Slider label="Grano" value={effects.grain} min={0} max={1} onBegin={begin} onChange={put('grain')} />
      {effects.grain > 0 ? <Slider label="Tamaño del grano" value={effects.grainSize} min={0} max={1} origin={0.4} onBegin={begin} onChange={put('grainSize')} /> : null}
      <Slider label="Halo en las luces" value={effects.glow} min={0} max={1} onBegin={begin} onChange={put('glow')} />
      <Slider label="Negros lavados" value={effects.fade} min={0} max={1} onBegin={begin} onChange={put('fade')} />
    </>
  );
}

export function HealPanel({ actions: { edit, set }, size, onSize }: { actions: EditActions; size: number; onSize: (v: number) => void }) {
  const n = edit.patches.length;
  return (
    <>
      <Text variant="small" tone="dim">
        Toca una mancha o pinta por encima de lo que quieras borrar. Se tapa con otra parte de la foto, así que va mejor con cosas pequeñas sobre fondos sencillos.
      </Text>
      <Slider label="Grosor" value={size} min={0.006} max={0.09} step={0.001} origin={0.022} format={(v) => String(Math.round((v / 0.09) * 100))} onChange={onSize} />
      {n > 0 ? (
        <View style={styles.pair}>
          <Button label="Quitar el último" icon="undo" kind="secondary" style={styles.half} onPress={() => set((e) => ({ ...e, patches: e.patches.slice(0, -1) }))} />
          <Button label={n === 1 ? 'Quitar todo' : `Quitar los ${n}`} kind="secondary" style={styles.half} onPress={() => set((e) => ({ ...e, patches: [] }))} />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  pick: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  small: { height: 38, paddingHorizontal: 14 },
  pair: { flexDirection: 'row', gap: space.s },
  half: { flex: 1, paddingHorizontal: space.s },
});
