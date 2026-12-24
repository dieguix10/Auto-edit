import { describe, expect, it } from 'vitest';
import { readExif, sniff } from '../src/core/photo';
import { validateCandidate } from '../src/core/validation';

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const ftyp = (...brands: string[]) => new Uint8Array([0, 0, 0, 8 + 4 + brands.length * 4, ...ascii('ftyp'), ...ascii(brands[0]), 0, 0, 0, 0, ...brands.slice(1).flatMap(ascii)]);

/** Cabecera mínima con giro y fecha de captura, en el orden de bytes pedido. */
function exif(little: boolean, orientation: number, date: string, before: number[] = []): Uint8Array {
  const tiff = new DataView(new ArrayBuffer(100));
  const u16 = (o: number, v: number) => tiff.setUint16(o, v, little);
  const u32 = (o: number, v: number) => tiff.setUint32(o, v, little);
  tiff.setUint16(0, little ? 0x4949 : 0x4d4d);
  u16(2, 42);
  u32(4, 8);
  u16(8, 2);
  u16(10, 0x0112);
  u16(12, 3);
  u32(14, 1);
  u16(18, orientation);
  u16(22, 0x8769);
  u16(24, 4);
  u32(26, 1);
  u32(30, 40);
  u16(40, 1);
  u16(42, 0x9003);
  u16(44, 2);
  u32(46, 20);
  u32(50, 60);
  ascii(date).forEach((c, i) => tiff.setUint8(60 + i, c));
  return new Uint8Array([...before, ...ascii('Exif'), 0, 0, ...new Uint8Array(tiff.buffer)]);
}

describe('fotos', () => {
  it('reconoce el formato por el contenido', () => {
    expect(sniff(new Uint8Array([0xff, 0xd8, 0xff, 0xe1]))).toBe('jpeg');
    expect(sniff(new Uint8Array([0x89, ...ascii('PNG')]))).toBe('png');
    expect(sniff(new Uint8Array([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP')]))).toBe('webp');
    expect(sniff(ftyp('heic', 'mif1'))).toBe('heic');
    expect(sniff(ftyp('mif1', 'heic'))).toBe('heic');
    expect(sniff(ftyp('mif1', 'avif'))).toBe('avif');
    expect(sniff(ftyp('qt  '))).toBe('video');
    expect(sniff(new Uint8Array(ascii('hola')))).toBeNull();
    expect(sniff(new Uint8Array())).toBeNull();
  });
  it('lee el giro y la fecha en los dos órdenes de bytes', () => {
    const takenAt = new Date(2026, 11, 20, 10, 5, 0).getTime();
    for (const little of [true, false]) {
      expect(readExif(exif(little, 6, '2026:12:20 10:05:00'))).toEqual({ orientation: 6, takenAt });
      expect(readExif(exif(little, 1, '0000:00:00 00:00:00', [1, 2, 3]))).toEqual({ orientation: 1, takenAt: null });
    }
  });
  it('un bloque cortado o ausente no rompe nada', () => {
    const none = { orientation: 1, takenAt: null };
    expect(readExif(new Uint8Array(ascii('nada')))).toEqual(none);
    expect(readExif(exif(true, 6, '2026:12:20 10:05:00').slice(0, 30))).toEqual(none);
  });
  it('detecta repetidas aunque se hayan convertido', () => {
    const photo = { name: 'IMG_1.HEIC', kind: 'photo' as const, size: 500, duration: null };
    expect(validateCandidate(photo, [{ name: 'IMG_1.HEIC', size: 900, originalSize: 500 }])).toBe('duplicate');
    expect(validateCandidate(photo, [{ name: 'IMG_1.HEIC', size: 900 }])).toBeNull();
  });
});
