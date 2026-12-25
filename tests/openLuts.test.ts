import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeLog, encodeLog, logName, logRef, logStage, logTable, openRef } from '../src/core/log';
import { isOpenLut, OPEN_LUT_ORDER, OPEN_LUTS, openCredit, unpackOpenLuts } from '../src/core/openLuts';

const pack = unpackOpenLuts(new Uint8Array(readFileSync(new URL('../public/log-luts.bin', import.meta.url))));
/** Color de un gris de la escena, a tantos pasos del gris medio. */
const gray = (id: (typeof OPEN_LUT_ORDER)[number], ev: number) => {
  const { size, data } = pack[id];
  const at = encodeLog(0.18 * 2 ** ev) * (size - 1);
  const low = Math.min(size - 2, Math.floor(at));
  const node = (n: number, c: number) => data[(n * size * size + n * size + n) * 4 + c];
  return [0, 1, 2].map((c) => node(low, c) + (node(low + 1, c) - node(low, c)) * (at - low));
};

describe('LUT de la comunidad', () => {
  it('son doce, con nombres distintos y su autor', () => {
    expect(OPEN_LUT_ORDER).toHaveLength(12);
    expect([...OPEN_LUT_ORDER].sort()).toEqual(Object.keys(OPEN_LUTS).sort());
    expect(new Set(OPEN_LUT_ORDER.map((id) => OPEN_LUTS[id].name)).size).toBe(12);
    expect(openCredit('portra')).toMatch(/Andrea Volpato.*gwongsam.*CC BY-SA 4\.0/);
  });

  it.each(OPEN_LUT_ORDER)('%s recibe Apple Log y lo deja listo para la pantalla', (id) => {
    const [r, g, b] = gray(id, 0);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(6);
    expect(g).toBeGreaterThan(85);
    expect(g).toBeLessThan(135);
    expect(gray(id, -8)[1]).toBeLessThan(25);
    expect(gray(id, 5.9)[1]).toBeGreaterThan(238);
    for (let ev = -6; ev < 5.5; ev += 0.5) expect(gray(id, ev + 0.5)[1]).toBeGreaterThanOrEqual(gray(id, ev)[1]);
  });

  it.each(OPEN_LUT_ORDER)('%s conserva cada color en su sitio', (id) => {
    const { size, data } = pack[id];
    const at = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => Math.round(encodeLog(v) * (size - 1)));
      return [...data.subarray((b * size * size + g * size + r) * 4, (b * size * size + g * size + r) * 4 + 3)];
    };
    const [red, green, blue] = [at([0.3, 0.06, 0.04]), at([0.06, 0.25, 0.05]), at([0.04, 0.07, 0.35])];
    expect(red[0]).toBe(Math.max(...red));
    expect(green[1]).toBe(Math.max(...green));
    expect(blue[2]).toBe(Math.max(...blue));
  });

  it('ACES da el gris medio que publica la Academia: 10 de 100 nits', () => {
    const screen = gray('aces', 0)[1] / 255;
    expect(((screen + 0.055) / 1.055) ** 2.4).toBeCloseTo(0.1, 2);
    expect(decodeLog(1)).toBeGreaterThan(11);
  });

  it('avisa si el archivo llega cortado', () => {
    expect(() => unpackOpenLuts(new Uint8Array(1000))).toThrow(/completo/);
  });

  it('se busca por su nombre, como las importadas', () => {
    expect(logRef({ id: 'velvia', amount: 1 })).toBe('open:velvia');
    expect(openRef('open:velvia')).toBe('velvia');
    expect(openRef('open:toString')).toBeNull();
    expect(openRef('blob:lut_1')).toBeNull();
    expect(logRef({ id: 'own', amount: 1, own: { ref: 'lut_1', name: 'Mía' } })).toBe('lut_1');
    expect(logRef({ id: 'teal', amount: 1 })).toBeNull();
    expect(logRef(null)).toBeNull();
    expect(logName({ id: 'velvia', amount: 1 })).toBe('Velvia 100');
    expect(isOpenLut('constructor')).toBe(false);
  });

  it('se aplica sobre el Log, y sin su archivo no deja la imagen gris', () => {
    const color = { log: { id: 'gold' as const, amount: 1 }, exposure: 0, warmth: 0 };
    expect(logStage(color, [1], pack.gold)!.tables[1].data).toEqual(pack.gold.data);
    expect(logStage(color, [1])!.tables[1].data).toEqual(logTable('natural').data);
  });
});
