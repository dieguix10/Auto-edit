import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'web' }, useWindowDimensions: () => ({ width: 0, height: 0 }) }));

const { columnsIn, isWide } = await import('@/ui/wide');

describe('ventana de ordenador', () => {
  it('no se confunde con un móvil, ni siquiera tumbado', () => {
    expect(isWide(393, 852)).toBe(false);
    expect(isWide(956, 440)).toBe(false);
    expect(isWide(1440, 900, false)).toBe(false);
  });
  it('incluye un portátil pequeño con el navegador abierto', () => {
    expect(isWide(1280, 585)).toBe(true);
    expect(isWide(960, 1040)).toBe(true);
  });
  it('reparte las columnas sin pasarse del ancho', () => {
    for (const room of [300, 620, 948, 1160, 1217]) {
      const { count, cell } = columnsIn(room, 170, 16);
      expect(count * cell + (count - 1) * 16).toBeLessThanOrEqual(room);
      expect(cell).toBeGreaterThanOrEqual(Math.min(170, room));
    }
  });
  it('siempre deja al menos una', () => {
    expect(columnsIn(90, 170, 16)).toEqual({ count: 1, cell: 90 });
  });
});
