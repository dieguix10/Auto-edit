import type { Curve, HueId, LocalTone, Mask, MaskKind, PhotoEdit, PhotoLook, Tone, WheelId } from './types';

export const NO_TONE: Tone = { exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0, temp: 0, tint: 0, vibrance: 0, saturation: 0, clarity: 0, texture: 0, dehaze: 0 };
export const NO_LOCAL: LocalTone = { exposure: 0, contrast: 0, highlights: 0, shadows: 0, temp: 0, tint: 0, saturation: 0, clarity: 0, dehaze: 0, sharpen: 0, denoise: 0, blur: 0 };

/** Color de cada familia: el ángulo es su sitio en Oklab, donde los tonos están repartidos como los ve el ojo. */
export const HUES: { id: HueId; name: string; angle: number; color: string }[] = [
  { id: 'red', name: 'Rojos', angle: 25, color: '#E5484D' },
  { id: 'orange', name: 'Naranjas', angle: 58, color: '#F2913D' },
  { id: 'yellow', name: 'Amarillos', angle: 102, color: '#EBCB3B' },
  { id: 'green', name: 'Verdes', angle: 142, color: '#4FB866' },
  { id: 'aqua', name: 'Turquesas', angle: 195, color: '#35B8BF' },
  { id: 'blue', name: 'Azules', angle: 255, color: '#4B8CF0' },
  { id: 'purple', name: 'Morados', angle: 302, color: '#9466E8' },
  { id: 'magenta', name: 'Magentas', angle: 345, color: '#E062AE' },
];

export const WHEELS: { id: WheelId; name: string }[] = [
  { id: 'shadows', name: 'Sombras' },
  { id: 'mids', name: 'Medios' },
  { id: 'highlights', name: 'Luces' },
];

const LINE: Curve = [
  [0, 0],
  [1, 1],
];
const STILL = { hue: 0, amount: 0, light: 0 };

export const NO_CROP: PhotoEdit['crop'] = { x: 0, y: 0, w: 1, h: 1, turns: 0, angle: 0, flip: false, vertical: 0, horizontal: 0, aspect: null };
export const NO_PHOTO_EFFECTS: PhotoEdit['effects'] = { vignette: 0, vignetteSize: 0.5, grain: 0, grainSize: 0.4, glow: 0, fade: 0 };

export const NO_EDIT: PhotoEdit = {
  tone: NO_TONE,
  mixer: Object.fromEntries(HUES.map((h) => [h.id, [0, 0, 0]])) as unknown as PhotoEdit['mixer'],
  curves: { rgb: LINE, r: LINE, g: LINE, b: LINE },
  wheels: { shadows: STILL, mids: STILL, highlights: STILL },
  balance: 0,
  sharpen: 0,
  denoise: 0,
  look: { kind: 'look', id: 'natural' },
  lookAmount: 1,
  effects: NO_PHOTO_EFFECTS,
  crop: NO_CROP,
  masks: [],
  patches: [],
};

/** Una edición guardada por una versión anterior puede no traer lo que se añadió después. */
export function upgradeEdit(saved: Partial<PhotoEdit> | null | undefined): PhotoEdit {
  const e = saved ?? {};
  return {
    ...NO_EDIT,
    ...e,
    tone: { ...NO_TONE, ...e.tone },
    mixer: { ...NO_EDIT.mixer, ...e.mixer },
    curves: { ...NO_EDIT.curves, ...e.curves },
    wheels: { ...NO_EDIT.wheels, ...e.wheels },
    effects: { ...NO_PHOTO_EFFECTS, ...e.effects },
    crop: { ...NO_CROP, ...e.crop },
    masks: (e.masks ?? []).map((m) => ({ ...m, tone: { ...NO_LOCAL, ...m.tone } })),
  };
}

export const sameLook = (a: PhotoLook, b: PhotoLook): boolean => a.kind === b.kind && (a.kind === 'own' ? a.ref === (b as typeof a).ref : a.id === (b as typeof a).id);

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Partes de la edición, para saber qué se ha tocado y ponerlo a cero por separado. */
export type Part = 'light' | 'color' | 'curves' | 'mixer' | 'wheels' | 'detail' | 'look' | 'effects' | 'crop' | 'masks' | 'patches';

const LIGHT: (keyof Tone)[] = ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'];
const COLOR: (keyof Tone)[] = ['temp', 'tint', 'vibrance', 'saturation'];
const DETAIL: (keyof Tone)[] = ['clarity', 'texture', 'dehaze'];
const zero = (tone: Tone, keys: (keyof Tone)[]): Tone => ({ ...tone, ...Object.fromEntries(keys.map((k) => [k, 0])) });

export function resetPart(edit: PhotoEdit, part: Part): PhotoEdit {
  switch (part) {
    case 'light':
      return { ...edit, tone: zero(edit.tone, LIGHT) };
    case 'color':
      return { ...edit, tone: zero(edit.tone, COLOR) };
    case 'detail':
      return { ...edit, tone: zero(edit.tone, DETAIL), sharpen: 0, denoise: 0 };
    case 'wheels':
      return { ...edit, wheels: NO_EDIT.wheels, balance: 0 };
    case 'look':
      return { ...edit, look: NO_EDIT.look, lookAmount: 1 };
    default:
      return { ...edit, [part]: NO_EDIT[part] };
  }
}

export const isTouched = (edit: PhotoEdit, part: Part): boolean => !same(resetPart(edit, part), edit);

export const isEdited = (edit: PhotoEdit): boolean => !same(edit, NO_EDIT);

/** Lo que tiene sentido llevar a otra foto: el color y la luz, no lo que depende de lo que hay en cada una. */
export function portable(edit: PhotoEdit): PhotoEdit {
  return { ...edit, crop: NO_CROP, masks: edit.masks.filter((m) => m.kind === 'light' || m.kind === 'color'), patches: [] };
}

/** Aplica los ajustes de otra foto y conserva el encuadre, las selecciones y los retoques propios. */
export function pasteEdit(onto: PhotoEdit, from: PhotoEdit): PhotoEdit {
  const own = onto.masks.filter((m) => m.kind !== 'light' && m.kind !== 'color');
  return { ...portable(from), crop: onto.crop, patches: onto.patches, masks: [...portable(from).masks, ...own].slice(0, MAX_MASKS) };
}

/** Las que caben en el sombreador. */
export const MAX_MASKS = 8;

export const MASK_NAMES: Record<MaskKind, string> = { area: 'Selección', brush: 'Pincel', linear: 'Degradado', radial: 'Radial', light: 'Por luz', color: 'Por color' };

export const isLocalNeutral = (tone: LocalTone) => Object.values(tone).every((v) => v === 0);

/** Archivos propios de una edición, para no borrarlos mientras se usen. */
export const editRefs = (edit: PhotoEdit): string[] => [...edit.masks.flatMap((m) => (m.kind === 'area' ? [m.ref] : [])), ...(edit.look.kind === 'own' ? [edit.look.ref] : [])];

export const patchMask = (edit: PhotoEdit, id: string, change: (m: Mask) => Mask): PhotoEdit => ({ ...edit, masks: edit.masks.map((m) => (m.id === id ? change(m) : m)) });
