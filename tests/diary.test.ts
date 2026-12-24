import { describe, expect, it } from 'vitest';
import { note, noteError, readDiary } from '../src/core/diary';

describe('diario técnico', () => {
  it('guarda los fallos con su motivo y recorta los larguísimos', () => {
    noteError('Abrir', new TypeError('formato raro'));
    noteError('Abrir', 'x'.repeat(900));
    const lines = readDiary().split('\n');
    expect(lines[0]).toMatch(/^\d+\.\ds Abrir: TypeError: formato raro$/);
    expect(lines[1].length).toBeLessThan(320);
  });
  it('conserva solo lo último', () => {
    for (let i = 0; i < 100; i++) note(`paso ${i}`);
    const lines = readDiary().split('\n');
    expect(lines).toHaveLength(40);
    expect(lines.at(-1)).toContain('paso 99');
  });
});
