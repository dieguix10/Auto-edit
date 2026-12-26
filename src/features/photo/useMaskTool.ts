import { useRef, useState } from 'react';

import { createId } from '@/core/id';
import { MASK_NAMES, MAX_MASKS, NO_LOCAL, patchMask } from '@/core/photo/edit';
import { cropMatrix, project } from '@/core/photo/geometry';
import type { LocalTone, Mask, Point, Stroke } from '@/core/photo/types';
import { importFile } from '@/data/mediaStore';
import type { PhotoLab } from '@/engine/photoTypes';
import { errorMessage } from '@/engine/types';

import type { EditActions } from './usePhotoEdit';

export type NewMask = 'subject' | 'background' | 'object' | 'brush' | 'linear' | 'radial' | 'light' | 'color';
/** Selecciones que ya vienen con su ajuste puesto. */
export type Quick = 'blur' | 'mono' | 'lift';

const QUICK: Record<Quick, { invert: boolean; name: string; tone: Partial<LocalTone> }> = {
  blur: { invert: true, name: 'Fondo', tone: { blur: 0.5 } },
  mono: { invert: true, name: 'Fondo', tone: { saturation: -1 } },
  lift: { invert: false, name: 'Sujeto', tone: { exposure: 0.16, shadows: 0.22, clarity: 0.12 } },
};
const NOTHING = 'No he sabido encontrar un protagonista en esta foto. Usa «Tocar» y señálalo tú.';

type Shape<M = Mask> = M extends Mask ? Omit<M, 'id' | 'name' | 'invert' | 'amount' | 'tone'> : never;

/** Crear, elegir y retocar las selecciones de una foto. */
export function useMaskTool(lab: PhotoLab | null, { edit, begin, drag, set }: EditActions) {
  const [id, setId] = useState<string | null>(null);
  const [mode, setMode] = useState<'tune' | 'add' | 'remove'>('tune');
  const [size, setSize] = useState(0.04);
  const [soft, setSoft] = useState(0.5);
  /** Verla en rojo aunque ya tenga ajustes. */
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const mask = edit.masks.find((m) => m.id === id) ?? null;
  const full = edit.masks.length >= MAX_MASKS;
  const painting = useRef(false);

  const open = (next: Mask | null) => {
    setId(next?.id ?? null);
    setMode(next?.kind === 'brush' && next.strokes.length === 0 ? 'add' : 'tune');
    setVisible(false);
    setNote(null);
  };
  const add = (shape: Shape, name: string, over: { invert?: boolean; tone?: Partial<LocalTone> } = {}) => {
    const n = edit.masks.filter((m) => m.name.replace(/ \d+$/, '') === name).length;
    const next = { ...shape, id: createId('k'), name: n > 0 ? `${name} ${n + 1}` : name, invert: over.invert ?? false, amount: 1, tone: { ...NO_LOCAL, ...over.tone } } as Mask;
    set((e) => ({ ...e, masks: [...e.masks, next].slice(0, MAX_MASKS) }));
    open(next);
  };

  /** Ejecuta el modelo sin dejar que se pise con otra petición. */
  const think = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      await work();
    } catch (e) {
      setNote(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const keep = async (blob: Blob) => (await importFile({ uri: '', name: 'seleccion.png', file: blob })).ref;

  /** La selección del protagonista ya hecha sirve también para el fondo: es la misma, al revés. */
  const subject = async (): Promise<string | null> => {
    const known = edit.masks.find((m) => m.kind === 'area' && m.strokes.length === 0 && /^(Sujeto|Fondo)/.test(m.name));
    if (known?.kind === 'area') return known.ref;
    const found = await lab!.select(null);
    return found && keep(found);
  };
  const fromSubject = (name: string, over: { invert?: boolean; tone?: Partial<LocalTone> }) =>
    think(async () => {
      const ref = await subject();
      if (ref) add({ kind: 'area', ref, strokes: [] }, name, over);
      else setNote(NOTHING);
    });

  const create = (kind: NewMask) => {
    if (!lab || full) return;
    const at = (x: number, y: number) => project(cropMatrix(lab, edit.crop), [x, y]);
    switch (kind) {
      case 'subject':
        return void fromSubject('Sujeto', {});
      case 'background':
        return void fromSubject('Fondo', { invert: true });
      case 'brush':
        return add({ kind, strokes: [] }, MASK_NAMES.brush);
      case 'linear':
        return add({ kind, from: at(0.5, 0.12), to: at(0.5, 0.55) }, MASK_NAMES.linear);
      case 'radial':
        return add({ kind, center: at(0.5, 0.5), rx: 0.22 * Math.min(1, edit.crop.w * 1.2), ry: 0.22 * Math.min(1, edit.crop.w * 1.2), turn: 0, feather: 0.6 }, MASK_NAMES.radial);
      case 'light':
        return add({ kind, low: 0.6, high: 1, feather: 0.15 }, MASK_NAMES.light);
    }
  };
  const quick = (what: Quick) => {
    if (lab && !full) void fromSubject(QUICK[what].name, QUICK[what]);
  };
  const pickObject = (point: Point) =>
    think(async () => {
      const found = await lab!.select([point]);
      if (found) add({ kind: 'area', ref: await keep(found), strokes: [] }, 'Objeto');
      else setNote('Ahí no he encontrado nada que seleccionar. Prueba a tocar más al centro.');
    });
  const pickColor = (point: Point) => add({ kind: 'color', lab: lab!.labAt(point), range: 0.1 }, MASK_NAMES.color);

  /** Dedo sobre la foto con una selección abierta: pinta, o si solo toca, suma o quita el objeto entero. */
  const onPaint = (path: Point[], phase: 'start' | 'move' | 'end' | 'cancel', r: number) => {
    if (!mask || (mask.kind !== 'area' && mask.kind !== 'brush')) return;
    // En una selección invertida, añadir a lo que se ve es quitar de lo que se guarda.
    const erase = (mode === 'remove') !== mask.invert;
    if (mask.kind === 'area' && path.length === 1 && !painting.current) {
      if (phase === 'end') {
        void think(async () => {
          const found = await lab!.select([path[0]], { mask, remove: erase });
          if (!found) return setNote('Ahí no he encontrado nada. Pinta con el dedo por encima.');
          const ref = await keep(found);
          set((e) => patchMask(e, mask.id, (m) => (m.kind === 'area' ? { ...m, ref, strokes: [] } : m)));
        });
      }
      return;
    }
    const strokes = (change: (list: Stroke[]) => Stroke[]) => drag((e) => patchMask(e, mask.id, (m) => (m.kind === 'area' || m.kind === 'brush' ? { ...m, strokes: change(m.strokes) } : m)));
    if (phase === 'start') {
      begin();
      painting.current = true;
      strokes((list) => [...list, { path, r, soft, erase }]);
    } else if (!painting.current) return;
    else if (phase === 'move') strokes((list) => [...list.slice(0, -1), { path, r, soft, erase }]);
    else {
      painting.current = false;
      if (phase === 'cancel') strokes((list) => list.slice(0, -1));
    }
  };

  return { mask, open, mode, setMode, size, setSize, soft, setSoft, visible, setVisible, busy, note, full, create, quick, pickObject, pickColor, onPaint };
}

export type MaskTool = ReturnType<typeof useMaskTool>;
