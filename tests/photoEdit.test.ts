import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { autoTone, COOL, levelAngle, measure, neutralise, TINT, WARM } from '@/core/photo/auto';
import { addPoint, curveAt, curveTable, isLine, movePoint, removePoint } from '@/core/photo/curve';
import { editRefs, isEdited, isTouched, NO_CROP, NO_EDIT, NO_LOCAL, pasteEdit, portable, resetPart, upgradeEdit } from '@/core/photo/edit';
import { filmForPhotos } from '@/core/photo/film';
import { hueColor, hueOf, oklab, type Triple } from '@/core/photo/oklab';
import { paintStroke } from '@/core/photo/strokes';
import { exifWithDate, readExif } from '@/core/photo';
import { cropMatrix, croppedSize, dragCrop, fitCrop, fits, invert, mirror, project, rotateQuarter, withAspect } from '@/core/photo/geometry';
import { boxMean, makeGuides, refineMask } from '@/core/photo/guides';
import { findSource, healPatch, type Pixels } from '@/core/photo/heal';
import type { Mask, PhotoEdit } from '@/core/photo/types';
import { look } from '@/core/log';
import { unpackOpenLuts } from '@/core/openLuts';

const SIZE = { width: 4000, height: 3000 };
const near = (a: number[], b: number[], digits = 5) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], digits));

describe('recorte', () => {
  it('sin tocar no cambia nada', () => {
    const m = cropMatrix(SIZE, NO_CROP);
    near(project(m, [0.2, 0.7]), [0.2, 0.7]);
    expect(croppedSize(SIZE, NO_CROP)).toEqual(SIZE);
  });

  it('gira a la derecha: arriba a la izquierda sale de abajo a la izquierda', () => {
    const crop = rotateQuarter(SIZE, NO_CROP);
    near(project(cropMatrix(SIZE, crop), [0, 0]), [0, 1]);
    near(project(cropMatrix(SIZE, crop), [1, 0]), [0, 0]);
    expect(croppedSize(SIZE, crop)).toEqual({ width: 3000, height: 4000 });
  });

  it('cuatro giros, o dos espejos, vuelven al principio', () => {
    const start = { ...NO_CROP, x: 0.1, y: 0.2, w: 0.5, h: 0.4, angle: 6, vertical: 0.2, horizontal: -0.1 };
    const fitted = fitCrop(SIZE, start);
    let c = fitted;
    for (let i = 0; i < 4; i++) c = rotateQuarter(SIZE, c);
    near([c.x, c.y, c.w, c.h, c.angle, c.vertical, c.horizontal], [fitted.x, fitted.y, fitted.w, fitted.h, 6, 0.2, -0.1], 4);
    expect(c.turns).toBe(0);
    const twice = mirror(mirror(fitted));
    near([twice.x, twice.y, twice.angle], [fitted.x, fitted.y, 6]);
  });

  it('girar con el espejo puesto enseña lo mismo, girado', () => {
    const flipped = mirror({ ...NO_CROP, x: 0.1, y: 0.05, w: 0.6, h: 0.5, angle: 4, horizontal: 0.15 });
    const before = cropMatrix(SIZE, flipped);
    const after = cropMatrix(SIZE, rotateQuarter(SIZE, flipped));
    // Lo que estaba en (x, y) pasa a (1 − y, x).
    for (const [x, y] of [[0.2, 0.3], [0.9, 0.1], [0.5, 0.8]] as const) near(project(after, [1 - y, x]), project(before, [x, y]), 4);
  });

  it('un ángulo positivo gira la imagen a la derecha', () => {
    // Lo que en la foto está a la derecha del centro baja en pantalla.
    const m = invert(cropMatrix(SIZE, { ...NO_CROP, angle: 10 }));
    expect(project(m, [0.8, 0.5])[1]).toBeGreaterThan(0.5);
  });

  it('al inclinar, encoge hasta que no asoman esquinas vacías', () => {
    const tilted = { ...NO_CROP, angle: 12, vertical: 0.5 };
    expect(fits(SIZE, tilted)).toBe(false);
    const crop = fitCrop(SIZE, tilted);
    expect(fits(SIZE, crop)).toBe(true);
    expect(crop.w).toBeGreaterThan(0.4);
    // Y aprovecha: un poco más grande ya no cabría.
    expect(fits(SIZE, { ...crop, x: crop.x - 0.01, y: crop.y - 0.01, w: crop.w + 0.02, h: crop.h + 0.02 })).toBe(false);
  });

  it('respeta la proporción al elegirla y al arrastrar una esquina', () => {
    const square = withAspect(SIZE, NO_CROP, 1);
    let out = croppedSize(SIZE, square);
    expect(out.width).toBe(out.height);
    out = croppedSize(SIZE, dragCrop(SIZE, square, { x: 1, y: 1 }, -0.2, -0.05));
    expect(Math.abs(out.width - out.height)).toBeLessThanOrEqual(1);
    const story = croppedSize(SIZE, withAspect(SIZE, NO_CROP, 9 / 16));
    expect(story.width / story.height).toBeCloseTo(9 / 16, 2);
  });

  it('el recuadro no se sale: se para en el borde o resbala por él', () => {
    const crop = { ...NO_CROP, x: 0.1, y: 0.1, w: 0.5, h: 0.5 };
    const moved = dragCrop(SIZE, crop, { x: 0, y: 0 }, -0.5, 0.2);
    expect(moved.x).toBeCloseTo(0, 2);
    expect(moved.y).toBeCloseTo(0.3, 2);
    const wide = dragCrop(SIZE, crop, { x: 1, y: 0 }, 2, 0);
    expect(wide.x + wide.w).toBeCloseTo(1, 2);
    expect(dragCrop(SIZE, crop, { x: 1, y: 1 }, -3, -3).w).toBeGreaterThan(0.05);
  });
});

describe('curvas', () => {
  it('una recta no cambia nada y una S no hace ondas', () => {
    const line = curveAt(NO_EDIT.curves.rgb);
    for (const x of [0, 0.13, 0.5, 1]) expect(line(x)).toBeCloseTo(x, 6);
    const s = curveAt([[0, 0], [0.25, 0.12], [0.75, 0.9], [1, 1]]);
    let last = -1;
    for (let i = 0; i <= 200; i++) {
      expect(s(i / 200)).toBeGreaterThanOrEqual(last);
      last = s(i / 200);
    }
    expect(s(0.25)).toBeCloseTo(0.12, 6);
  });

  it('se añaden, se mueven sin adelantarse y se quitan, menos los extremos', () => {
    const { curve, index } = addPoint(NO_EDIT.curves.rgb, [0.4, 0.6]);
    expect([curve.length, index]).toEqual([3, 1]);
    expect(movePoint(curve, 1, [2, 0.5])[1][0]).toBeCloseTo(0.97);
    expect(addPoint(curve, [0.41, 0.2]).index).toBe(1);
    expect(isLine(removePoint(curve, 1))).toBe(true);
    expect(removePoint(curve, 0)).toBe(curve);
    expect(curveTable({ ...NO_EDIT.curves, r: curve })[102 * 4]).toBeCloseTo(0.6, 2);
  });
});

/** Imagen de prueba a partir de una función de color. */
function paint(width: number, height: number, at: (x: number, y: number) => number[]): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...at(x, y), 255], (y * width + x) * 4);
  return { data, width, height };
}

const reader = (p: Pixels) => (x: number, y: number, width: number, height: number): Pixels =>
  paint(width, height, (i, j) => Array.from(p.data.slice(((y + j) * p.width + x + i) * 4, ((y + j) * p.width + x + i) * 4 + 3)));

describe('tono local', () => {
  it('la media por cuadros coincide con hacerla a mano, también en los bordes', () => {
    const src = Float32Array.from({ length: 35 }, (_, i) => (i * 7) % 11);
    const out = boxMean(src, 7, 5, 1);
    const by = (x: number, y: number) => {
      let [sum, n] = [0, 0];
      for (let j = Math.max(0, y - 1); j <= Math.min(4, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(6, x + 1); i++) [sum, n] = [sum + src[j * 7 + i], n + 1];
      return sum / n;
    };
    for (const [x, y] of [[0, 0], [3, 2], [6, 4], [6, 0]]) expect(out[y * 7 + x]).toBeCloseTo(by(x, y), 5);
  });

  it('separa el entorno sin mezclar los dos lados de un borde', () => {
    const p = paint(120, 80, (x) => (x < 60 ? [40, 40, 40] : [215, 215, 215]));
    const g = makeGuides(p.data, 120, 80);
    const base = (x: number) => {
      const i = (40 * 120 + x) * 4;
      return g.tone[i] * (p.data[i] / 255) + g.tone[i + 1];
    };
    expect(base(56)).toBeLessThan(0.24);
    expect(base(63)).toBeGreaterThan(0.76);
  });

  it('encuentra bruma en una imagen lavada y no en una limpia', () => {
    const veil = (p: Pixels) => {
      const g = makeGuides(p.data, p.width, p.height);
      let sum = 0;
      for (let i = 0; i < p.width * p.height; i++) sum += g.haze[i * 4] * ((p.data[i * 4] * 0.2126 + p.data[i * 4 + 1] * 0.7152 + p.data[i * 4 + 2] * 0.0722) / 255) + g.haze[i * 4 + 1];
      return sum / (p.width * p.height);
    };
    const clean = paint(90, 60, (x, y) => ((x >> 2) + (y >> 2)) % 2 ? [20, 60, 30] : [180, 120, 5]);
    const foggy = paint(90, 60, (x, y) => (((x >> 2) + (y >> 2)) % 2 ? [150, 160, 155] : [205, 190, 160]));
    expect(veil(clean)).toBeLessThan(0.1);
    expect(veil(foggy)).toBeGreaterThan(0.5);
  });

  it('pega el borde de una selección tosca al de la foto', () => {
    const light = Float32Array.from({ length: 100 * 60 }, (_, i) => (i % 100 < 50 ? 0.2 : 0.8));
    // La selección se queda dos puntos corta y con el borde borroso.
    const rough = Float32Array.from({ length: 100 * 60 }, (_, i) => Math.max(0, Math.min(1, ((i % 100) - 49) / 6)));
    const fine = refineMask(rough, light, 100, 60);
    expect(fine[30 * 100 + 47]).toBeLessThan(0.12);
    expect(fine[30 * 100 + 60]).toBeGreaterThan(0.95);
    expect(fine[30 * 100 + 51]).toBeGreaterThan(rough[30 * 100 + 51]);
  });
});

describe('retoque', () => {
  const wall = (x: number, y: number) => [120 + x * 0.3 + ((x * 7 + y * 13) % 5), 110 + y * 0.2, 90];
  const spot = (x: number, y: number) => (Math.hypot(x - 100, y - 70) < 7 ? [30, 20, 20] : wall(x, y));

  it('tapa una mancha y continúa la luz de alrededor', () => {
    const photo = paint(200, 140, spot);
    const path: [number, number][] = [[0.5, 0.5]];
    const r = 10 / 200;
    const from = findSource(photo, path, r);
    const out = healPatch({ id: 'a', path, r, ...from }, photo, reader(photo));
    let worst = 0;
    for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) worst = Math.max(worst, Math.abs(out.data[(y * out.width + x) * 4] - wall(out.x + x, out.y + y)[0]));
    expect(worst).toBeLessThan(9);
  });

  it('no copia de encima de otra mancha', () => {
    const photo = paint(200, 140, (x, y) => (Math.hypot(x - 100, y - 70) < 7 || Math.abs(x - 126) < 9 ? [30, 20, 20] : wall(x, y)));
    const { dx, dy } = findSource(photo, [[0.5, 0.5]], 10 / 200);
    expect(Math.abs(100 + dx * 200 - 126)).toBeGreaterThan(15);
    expect(Math.hypot(dx * 200, dy * 140)).toBeGreaterThan(20);
  });

  it('en una esquina de la foto no falla', () => {
    const photo = paint(60, 40, wall);
    const path: [number, number][] = [[0.01, 0.01], [0.1, 0.02]];
    const out = healPatch({ id: 'a', path, r: 0.12, ...findSource(photo, path, 0.12) }, photo, reader(photo));
    expect(out.data.length).toBe(out.width * out.height * 4);
    expect(out.x).toBe(0);
  });
});

describe('automático', () => {
  it('aclara una foto oscura, oscurece una clara y apenas toca una buena', () => {
    const dark = autoTone(measure(paint(64, 64, (x, y) => Array(3).fill(10 + ((x + y) % 60))).data));
    const pale = autoTone(measure(paint(64, 64, (x, y) => Array(3).fill(190 + ((x + y) % 60))).data));
    const good = autoTone(measure(paint(64, 64, (x) => Array(3).fill(x * 4)).data));
    expect(dark.exposure).toBeGreaterThan(0.2);
    expect(dark.shadows).toBeGreaterThan(0.2);
    expect(pale.exposure).toBeLessThan(-0.1);
    expect(pale.highlights).toBeLessThan(-0.2);
    expect(Math.abs(good.exposure)).toBeLessThan(0.1);
  });

  it('el cuentagotas deja gris el color que se le da', () => {
    const picked: [number, number, number] = [0.62, 0.55, 0.47];
    const { temp, tint } = neutralise(picked);
    const light = picked.map((v) => v ** 2.2);
    const out = [light[0] * 2 ** (WARM * temp), light[1] * 2 ** (-TINT * tint), light[2] * 2 ** (-COOL * temp)];
    expect(out[0] / out[1]).toBeCloseTo(1, 1);
    expect(out[2] / out[1]).toBeCloseTo(1, 1);
    expect(temp).toBeLessThan(0);
  });

  it('endereza un horizonte torcido y no inventa uno', () => {
    const slope = Math.tan((3 * Math.PI) / 180);
    const sea = paint(240, 160, (x, y) => (y > 80 + (x - 120) * slope ? [30, 60, 90] : [200, 210, 230]));
    expect(levelAngle(sea.data, 240, 160)).toBeCloseTo(-3, 0);
    const straight = paint(240, 160, (_, y) => (y > 80 ? [30, 60, 90] : [200, 210, 230]));
    expect(levelAngle(straight.data, 240, 160)).toBe(0);
    expect(levelAngle(paint(240, 160, () => [90, 90, 90]).data, 240, 160)).toBeNull();
  });
});

describe('películas para fotos', () => {
  const films = unpackOpenLuts(new Uint8Array(readFileSync('public/log-luts.bin')));
  it('conservan los grises en orden, con el medio cerca de donde estaba', () => {
    for (const id of ['portra', 'velvia', 'cine500'] as const) {
      const table = filmForPhotos(films[id]);
      const greys = [0, 0.25, 0.5, 0.75, 1].map((v) => look(table, [v, v, v])[1]);
      for (let i = 1; i < greys.length; i++) expect(greys[i]).toBeGreaterThan(greys[i - 1]);
      expect(Math.abs(greys[2] - 128)).toBeLessThan(45);
      expect(greys[4]).toBeGreaterThan(200);
    }
  });
});

describe('edición', () => {
  const area: Mask = { id: 'm', name: 'Sujeto', kind: 'area', ref: 'file', strokes: [], invert: false, amount: 1, tone: NO_LOCAL };
  const light: Mask = { id: 'l', name: 'Luces', kind: 'light', low: 0.7, high: 1, feather: 0.2, invert: false, amount: 1, tone: { ...NO_LOCAL, exposure: -0.2 } };
  const edit: PhotoEdit = { ...NO_EDIT, tone: { ...NO_EDIT.tone, exposure: 0.4, clarity: 0.2 }, masks: [area, light], crop: { ...NO_CROP, angle: 3 } };

  it('sabe qué se ha tocado y lo pone a cero por partes', () => {
    expect(isEdited(NO_EDIT)).toBe(false);
    expect(isEdited(upgradeEdit(JSON.parse(JSON.stringify(NO_EDIT))))).toBe(false);
    expect([isTouched(edit, 'light'), isTouched(edit, 'detail'), isTouched(edit, 'color'), isTouched(edit, 'crop')]).toEqual([true, true, false, true]);
    expect(isTouched(resetPart(edit, 'light'), 'detail')).toBe(true);
  });

  it('a otra foto viaja el color, no el encuadre ni las selecciones', () => {
    expect(portable(edit).masks.map((m) => m.id)).toEqual(['l']);
    const onto = { ...NO_EDIT, masks: [{ ...area, id: 'otra' }], crop: { ...NO_CROP, turns: 1 } };
    const pasted = pasteEdit(onto, edit);
    expect(pasted.tone.exposure).toBe(0.4);
    expect(pasted.crop.turns).toBe(1);
    expect(pasted.masks.map((m) => m.id)).toEqual(['l', 'otra']);
    expect(editRefs(edit)).toEqual(['file']);
  });

  it('completa una edición guardada por una versión anterior', () => {
    const old = upgradeEdit({ tone: { exposure: 0.2 } } as never);
    expect(old.tone.clarity).toBe(0);
    expect(old.crop.w).toBe(1);
  });
});

describe('pincel', () => {
  const at = (mask: Uint8Array, x: number, y: number) => mask[y * 100 + x];

  it('pinta un trazo continuo aunque el dedo vaya deprisa', () => {
    const mask = new Uint8Array(100 * 60);
    paintStroke(mask, 100, 60, { path: [[0.1, 0.5], [0.9, 0.5]], r: 0.05, soft: 0, erase: false });
    expect([at(mask, 12, 30), at(mask, 50, 30), at(mask, 88, 30)]).toEqual([255, 255, 255]);
    expect(at(mask, 50, 45)).toBe(0);
  });

  it('un borde suave baja poco a poco, y pasar dos veces no lo endurece', () => {
    const mask = new Uint8Array(100 * 60);
    const stroke = { path: [[0.5, 0.5]] as [number, number][], r: 0.2, soft: 1, erase: false };
    paintStroke(mask, 100, 60, stroke);
    const once = at(mask, 60, 30);
    expect(once).toBeGreaterThan(40);
    expect(once).toBeLessThan(215);
    paintStroke(mask, 100, 60, stroke);
    expect(at(mask, 60, 30)).toBe(once);
  });

  it('quitar deshace lo pintado y no se sale de la foto', () => {
    const mask = new Uint8Array(100 * 60).fill(255);
    paintStroke(mask, 100, 60, { path: [[0, 0], [-0.2, 0.1]], r: 0.1, soft: 0.2, erase: true });
    expect(at(mask, 1, 1)).toBe(0);
    expect(at(mask, 50, 30)).toBe(255);
  });
});

describe('color y fecha', () => {
  it('un tono dibujado se lee con el mismo ángulo', () => {
    for (const angle of [30, 100, 200, 300]) {
      const rgb = hueColor(angle, 0.08).match(/\d+/g)!.map((v) => Number(v) / 255) as Triple;
      expect(Math.abs(hueOf(oklab(rgb)) - angle)).toBeLessThan(2);
    }
    expect(Math.hypot(...oklab([0.5, 0.5, 0.5]).slice(1))).toBeLessThan(0.001);
  });

  it('la foto guardada lleva su fecha y nada más', () => {
    const when = new Date(2026, 6, 4, 18, 5, 9).getTime();
    const block = exifWithDate(when);
    expect(readExif(block)).toEqual({ orientation: 1, takenAt: when });
    expect(block.length).toBeLessThan(140);
  });
});
