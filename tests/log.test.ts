import { describe, expect, it } from 'vitest';
import { isColorChanged, DEFAULT_COLOR } from '../src/core/color';
import { decodeLog, developer, encodeLog, isAppleLog, LOG_LUT_ORDER, LOG_LUTS, logGain, logMedia, logStage, logTable, LOG_CASTS, ownTable, setLogMedia, uncast, type Rgb } from '../src/core/log';
import { matchGains } from '../src/core/match';
import { changeStyle, makeSettings, STYLES, upgradeSettings } from '../src/core/styles';
import type { Clip, FrameSample, MediaItem } from '../src/core/types';

const video = (id: string, over: Partial<MediaItem> = {}): MediaItem => ({
  id, kind: 'video', ref: id, name: id, width: 1920, height: 1080, duration: 10, size: 1, hasAudio: false, capturedAt: null, samples: null, ...over,
});

describe('curva de Apple Log', () => {
  it('da los valores publicados', () => {
    // Referencia: colour-science, log_encoding_AppleLogProfile(0.18).
    expect(encodeLog(0.18)).toBeCloseTo(0.48827245852686763, 12);
    expect(encodeLog(0)).toBeCloseTo(0.150476, 5);
    expect(decodeLog(1)).toBeCloseTo(12, 1);
  });
  it('va y vuelve sin saltos', () => {
    for (let r = -0.05; r < 12; r += 0.0137) expect(decodeLog(encodeLog(r))).toBeCloseTo(r, 6);
    for (let p = 0; p < 1; p += 0.001) expect(decodeLog(p + 0.001)).toBeGreaterThan(decodeLog(p));
  });
});

describe('las nueve LUT', () => {
  it('son nueve, con nombres distintos', () => {
    expect(LOG_LUT_ORDER).toHaveLength(9);
    expect(new Set(LOG_LUT_ORDER.map((id) => LOG_LUTS[id].name)).size).toBe(9);
    expect([...LOG_LUT_ORDER].sort()).toEqual(Object.keys(LOG_LUTS).sort());
  });
  it.each(LOG_LUT_ORDER)('%s: más luz en la escena nunca es menos luz en pantalla', (id) => {
    const develop = developer(LOG_LUTS[id].recipe);
    let before = -1;
    for (let p = encodeLog(0); p <= 1; p += 0.002) {
      const c = develop([p, p, p]);
      const light = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
      expect(light).toBeGreaterThanOrEqual(before - 1e-6);
      before = light;
    }
    // Negro casi negro, blanco casi blanco y el gris medio en su sitio.
    const at = (r: number) => Math.max(...develop([encodeLog(r), encodeLog(r), encodeLog(r)]));
    expect(at(0)).toBeLessThan(0.06);
    expect(at(12)).toBeGreaterThan(0.95);
    expect(at(0.18)).toBeGreaterThan(0.36);
    expect(at(0.18)).toBeLessThan(0.55);
  });
  it.each(['natural', 'soft', 'punch', 'mono'] as const)('%s no tiñe los grises', (id) => {
    for (const r of [0.01, 0.05, 0.18, 0.5, 1, 4]) {
      const c = developer(LOG_LUTS[id].recipe)([encodeLog(r), encodeLog(r), encodeLog(r)]);
      expect(Math.max(...c) - Math.min(...c)).toBeLessThan(0.004);
    }
  });
  it.each(LOG_LUT_ORDER)('%s: la tabla se parece a la fórmula entre sus puntos', (id) => {
    const { size, data } = logTable(id);
    const develop = developer(LOG_LUTS[id].recipe);
    let total = 0;
    let count = 0;
    for (let k = 0; k < 400; k++) {
      // Colores corrientes: alrededor de un gris, en cualquier exposición.
      const gray = 0.2 + 0.65 * ((k * 0.618) % 1);
      const at = [0, 1, 2].map((c) => (gray + 0.06 * Math.sin(k * (1.3 + c)) ) * (size - 1));
      const want = develop(at.map((v) => v / (size - 1)) as [number, number, number]);
      for (let c = 0; c < 3; c++) {
        let got = 0;
        for (let corner = 0; corner < 8; corner++) {
          const p = at.map((v, i) => Math.floor(v) + ((corner >> i) & 1));
          const w = at.reduce((acc, v, i) => acc * ((corner >> i) & 1 ? v % 1 : 1 - (v % 1)), 1);
          got += (w * data[(p[0] + p[1] * size + p[2] * size * size) * 4 + c]) / 255;
        }
        total += Math.abs(got - want[c]);
        count++;
      }
    }
    expect(total / count).toBeLessThan(0.004);
  });
  it('con menos fuerza se acerca a Natural, no al gris', () => {
    const middle = (16 + 16 * 33 + 16 * 33 * 33) * 4;
    const [zero, half, full, natural] = [logTable('golden', 0), logTable('golden', 0.5), logTable('golden'), logTable('natural')].map((t) => t.data[middle + 2]);
    expect(zero).toBe(natural);
    expect(Math.abs(half - (natural + full) / 2)).toBeLessThanOrEqual(1);
  });
});

describe('colores que el navegador ya ha tocado', () => {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const screen = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  const oetf = (v: number) => (v < 0.081 ? v / 4.5 : ((v + 0.099) / 1.099) ** (1 / 0.45));
  const to709 = ([r, g, b]: Rgb): Rgb => [1.660491 * r - 0.587641 * g - 0.07285 * b, -0.12455 * r + 1.1329 * g - 0.008349 * b, -0.018151 * r - 0.100579 * g + 1.11873 * b];
  const curves = [lin, oetf, (v: number) => v ** 1.96, (v: number) => v ** 2.4];
  it.each(LOG_CASTS.map((name, cast) => [name, cast] as const))('deshace: %s', (_, cast) => {
    for (const rgb of [[0.3, 0.3, 0.3], [0.62, 0.46, 0.42], [0.42, 0.45, 0.62], [0.2, 0.24, 0.19]] as Rgb[]) {
      const light = rgb.map(curves[cast === 0 ? 0 : cast <= 4 ? cast - 1 : cast - 4]) as Rgb;
      const given = cast === 0 ? rgb : ((cast <= 4 ? to709(light) : light).map(screen) as Rgb);
      uncast(given, cast).forEach((v, c) => expect(v).toBeCloseTo(rgb[c], 3));
    }
  });
});

describe('tablas del compositor', () => {
  it('una por cada forma de entregar los colores, y ninguna si no hay Log', () => {
    const color = { log: { id: 'warm', amount: 1 } as const, exposure: 0, warmth: 0 };
    expect(Object.keys(logStage(color, [1, 0, 2, 1])!.tables)).toEqual(['1', '2']);
    expect(logStage(color, [0, 0])).toBeNull();
    expect(logStage({ ...color, log: null }, [1])).toBeNull();
  });
  it('un paso más de exposición equivale a abrir un paso la cámara', () => {
    const plain = logTable('natural').data;
    const brighter = logTable('natural', 1, { gain: [2, 2, 2] }).data;
    const gray = (data: ArrayLike<number>, p: number) => {
      const at = p * 32;
      const i = Math.floor(at);
      const pick = (k: number) => data[(k + k * 33 + k * 33 * 33) * 4];
      return pick(i) + (pick(Math.min(32, i + 1)) - pick(i)) * (at - i);
    };
    for (const r of [0.05, 0.18, 0.5, 1]) expect(Math.abs(gray(brighter, encodeLog(r)) - gray(plain, encodeLog(r * 2)))).toBeLessThan(3);
  });
});

describe('a qué vídeos se aplica', () => {
  it('reconoce el Log y no lo confunde con el HDR ni con un vídeo normal', () => {
    expect(isAppleLog({ primaries: 'bt2020', transfer: undefined })).toBe(true);
    expect(isAppleLog({ primaries: 'bt2020', transfer: 'hlg' })).toBe(false);
    expect(isAppleLog({ primaries: 'bt709', transfer: 'bt709' })).toBe(false);
    expect(isAppleLog({})).toBe(false);
    expect(isAppleLog(null)).toBe(false);
  });
  it('sin marcas, a todos los vídeos; con alguna, solo a esos; a las fotos nunca', () => {
    const photo = video('f', { kind: 'photo' });
    expect([...logMedia([video('a'), video('b'), photo])]).toEqual(['a', 'b']);
    expect([...logMedia([video('a', { log: true }), video('b'), photo])]).toEqual(['a']);
  });
  it('quitar el único marcado no enciende los demás', () => {
    const media = setLogMedia([video('a', { log: true }), video('b')], 'a', false);
    expect(logMedia(media).size).toBe(0);
    expect([...logMedia(setLogMedia(media, 'b', true))]).toEqual(['b']);
  });
});

describe('el resto de la app con Log', () => {
  const log = { id: 'teal', amount: 1 } as const;
  it('cambiar de estilo cambia el aspecto y conserva la LUT', () => {
    const base = makeSettings({ style: 'cinematic' });
    const next = changeStyle({ ...base, color: { ...base.color, log } }, 'travel');
    expect(next.color.look).toBe(STYLES.travel.look);
    expect(next.color.log).toEqual(log);
    expect('log' in changeStyle(base, 'travel').color).toBe(false);
  });
  it('un color elegido a mano no cambia con el estilo', () => {
    const base = makeSettings({ style: 'cinematic' });
    expect(changeStyle({ ...base, color: { ...base.color, look: 'noir', log } }, 'travel').color).toEqual({ ...base.color, look: 'noir', log });
  });
  it('los proyectos anteriores siguen sin LUT de Log', () => {
    const { color: { log: none, ...color }, ...rest } = makeSettings({ style: 'travel' });
    expect(none).toBeUndefined();
    expect(upgradeSettings({ ...rest, color }).color.log).toBeUndefined();
    expect(isColorChanged({ ...DEFAULT_COLOR, log })).toBe(true);
  });
  it('la exposición actúa en pasos de luz', () => {
    const { gain } = logGain({ exposure: 0.4, warmth: 0 });
    expect(gain).toEqual([2, 2, 2]);
    expect(logGain({ exposure: 0, warmth: 0 }).gain).toEqual([1, 1, 1]);
    const warm = logGain({ exposure: 0, warmth: 1 }).gain;
    expect(warm[0]).toBeGreaterThan(1);
    expect(warm[2]).toBeLessThan(1);
  });
  it('al igualar tomas compara el Log ya convertido', () => {
    const shade = (v: number): FrameSample[] => [{ t: 1, luma: v, motion: 0, sharpness: 0.5, rgb: [v, v, v] }];
    const gray = encodeLog(0.18);
    const shown = developer(LOG_LUTS.natural.recipe)([gray, gray, gray])[0];
    const media = [video('a', { samples: shade(gray) }), video('b', { samples: shade(shown) })];
    const clips = media.map((m): Clip => ({ id: `c${m.id}`, mediaId: m.id, start: 0, duration: 2 }));
    for (const gain of matchGains(clips, media, 1, new Set(['a']))) for (const v of gain!) expect(v).toBeCloseTo(1, 1);
  });
});

describe('LUT propia para Log', () => {
  // Una LUT cualquiera, del mismo tamaño y de otro, hecha para recibir la imagen Log.
  const make = (size: number) => {
    const develop = developer(LOG_LUTS.teal.recipe);
    const data = new Uint8Array(size ** 3 * 4);
    let at = 0;
    for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
      for (const v of develop([r / (size - 1), g / (size - 1), b / (size - 1)])) data[at++] = Math.round(v * 255);
      data[at++] = 255;
    }
    return { size, data };
  };

  it('se consulta con la imagen Log, tal como es', () => {
    const own = make(33);
    expect(ownTable(own).data).toEqual(own.data);
    const bigger = ownTable(make(65)).data;
    const worst = bigger.reduce((most, v, i) => Math.max(most, Math.abs(v - own.data[i])), 0);
    expect(worst).toBeLessThanOrEqual(1);
  });

  it('respeta la exposición y lo que haya tocado el navegador', () => {
    const own = make(65);
    for (const options of [{ gain: [2, 2, 2] as Rgb }, { cast: 5 }]) {
      const [mine, reference] = [ownTable(own, 1, options).data, logTable('teal', 1, options).data];
      let sum = 0;
      for (let i = 0; i < mine.length; i++) sum += Math.abs(mine[i] - reference[i]);
      expect(sum / mine.length).toBeLessThan(6);
    }
  });

  it('sin el archivo se queda en Natural, y con menos fuerza se acerca a ella', () => {
    const log = { id: 'own' as const, amount: 1, own: { ref: 'x', name: 'Mía' } };
    expect(logStage({ log, exposure: 0, warmth: 0 }, [1])!.tables[1].data).toEqual(logTable('natural').data);
    expect(ownTable(make(33), 0).data).toEqual(logTable('natural').data);
  });
});
