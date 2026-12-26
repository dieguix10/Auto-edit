import { resolveGrade, DEFAULT_COLOR, type Grade, type Lut } from '@/core/color';
import { autoTone, levelAngle, measure } from '@/core/photo/auto';
import { curveTable, CURVE_SIZE, isLine } from '@/core/photo/curve';
import { HUES, MAX_MASKS, NO_EDIT, WHEELS } from '@/core/photo/edit';
import { filmForPhotos } from '@/core/photo/film';
import { cropMatrix, croppedSize, type Matrix } from '@/core/photo/geometry';
import { GUIDE_SIZE, makeGuides, refineMask, type Guides } from '@/core/photo/guides';
import { findSource, healPatch, type Pixels } from '@/core/photo/heal';
import { fromLms, oklab, P3_TO_SRGB, SAME, SRGB_TO_P3, toLms } from '@/core/photo/oklab';
import { MASK_SIZE, paintStroke } from '@/core/photo/strokes';
import type { Crop, Mask, Patch, PhotoEdit, PhotoLook, Point, Stroke } from '@/core/photo/types';
import { withDate } from './date';
import { resolveUri } from '@/data/mediaStore';
import { loadOpenLut } from '@/data/openLuts';
import { loadLut } from '@/data/lut';

import type { DrawOptions, Histogram, PhotoLab, PhotoView, SaveOptions } from '../../photoTypes';
import { blobOf, fitSize } from '../source';
import { findSubject, selectAt } from './select';
import { FRAGMENT, MASK_INDEX, VERTEX } from './shader';
import { colorSpace, context, pixels, type Space } from './wide';

/** Lado mayor con el que se trabaja en pantalla. La foto entera solo hace falta al acercarse y al guardar. */
const PREVIEW = 2048;
/** Trozos en los que se revela al guardar: así no hace falta un lienzo gráfico del tamaño de la foto. */
const TILE = 1536;
const SAMPLE = { width: 132, height: 168 };
const UNITS = { uPhoto: 0, uSoft: 1, uGuide: 2, uHaze: 3, uCurve: 4, uLut: 5, uMasks: 6 } as const;
/** Unidad libre para crear y retocar texturas sin tocar las que se están usando. */
const SPARE = 7;

interface Texture {
  texture: WebGLTexture;
  width: number;
  height: number;
}

const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function decode(uri: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = URL.createObjectURL(blobOf(uri));
  try {
    await image.decode();
  } catch {
    throw new Error('No se ha podido abrir la foto.');
  }
  return image;
}

/** Una foto abierta: su lienzo, sus texturas y todo lo que se ha medido de ella. */
export class Lab implements PhotoLab {
  private onReady: (() => void) | null = null;
  private readonly program: WebGLProgram;
  private readonly at = new Map<string, WebGLUniformLocation | null>();
  private readonly frame: WebGLFramebuffer;
  private target: Texture | null = null;
  /** La foto en pequeño, sin tocar y con los retoques puestos. */
  private readonly healed: CanvasRenderingContext2D;
  private healedWith: Patch[] = [];
  private soft: Texture;
  private full: (Texture & { patches: Patch[]; reduced: boolean }) | null = null;
  private loadingFull: Promise<void> | null = null;
  private guides!: Guides;
  private readonly fixed: { guide: WebGLTexture; haze: WebGLTexture; curve: WebGLTexture; lut: WebGLTexture; masks: WebGLTexture };
  private curves: PhotoEdit['curves'] | null = null;
  private lut: Lut | null = null;
  private readonly luts = new Map<string, Lut | 'loading' | 'missing'>();
  private readonly maskSize: { width: number; height: number };
  private readonly layers: (string | null)[] = Array.from({ length: MAX_MASKS }, () => null);
  private readonly areas = new Map<string, Uint8Array | 'loading'>();
  /** Todo menos el último trazo de cada máscara. */
  private readonly rasters = new Map<string, { ground: Uint8Array | null; kept: Stroke[]; image: Uint8Array }>();
  private gone = false;

  static async open(uri: string, canvas: HTMLCanvasElement): Promise<Lab> {
    const [image, space] = await Promise.all([decode(uri), colorSpace()]);
    return new Lab(uri, canvas, image, space);
  }

  private constructor(
    private readonly uri: string,
    private readonly canvas: HTMLCanvasElement,
    image: HTMLImageElement,
    private readonly space: Space,
  ) {
    this.width = image.naturalWidth;
    this.height = image.naturalHeight;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('Este navegador no da acceso a la tarjeta gráfica.');
    this.gl = gl;
    if (space === 'display-p3') {
      gl.unpackColorSpace = 'display-p3';
      gl.drawingBufferColorSpace = 'display-p3';
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    this.program = this.link();
    gl.useProgram(this.program);
    gl.bindVertexArray(gl.createVertexArray());
    this.frame = gl.createFramebuffer();
    for (const [name, unit] of Object.entries(UNITS)) gl.uniform1i(this.place(name), unit);
    gl.uniformMatrix3fv(this.place('uToLms'), true, toLms(space === 'display-p3'));
    gl.uniformMatrix3fv(this.place('uFromLms'), true, fromLms(space === 'display-p3'));
    gl.uniformMatrix3fv(this.place('uToSrgb'), true, space === 'display-p3' ? P3_TO_SRGB : SAME);
    gl.uniformMatrix3fv(this.place('uFromSrgb'), true, space === 'display-p3' ? SRGB_TO_P3 : SAME);
    this.one('uLutWide', space === 'display-p3' ? 1 : 0);

    const small = fitSize(this.width, this.height, PREVIEW);
    this.healed = context(Object.assign(document.createElement('canvas'), small), space, true);
    this.resetSmall(image);
    // La original descomprimida ocupa mucho: no se guarda. Si hace falta entera, se vuelve a abrir.
    URL.revokeObjectURL(image.src);
    this.soft = { texture: this.texture(gl.TEXTURE_2D, UNITS.uSoft, true), ...small };
    this.fixed = {
      guide: this.texture(gl.TEXTURE_2D, UNITS.uGuide),
      haze: this.texture(gl.TEXTURE_2D, UNITS.uHaze),
      curve: this.texture(gl.TEXTURE_2D, UNITS.uCurve),
      lut: this.texture(gl.TEXTURE_3D, UNITS.uLut),
      masks: this.texture(gl.TEXTURE_2D_ARRAY, UNITS.uMasks),
    };
    this.maskSize = fitSize(this.width, this.height, MASK_SIZE);
    gl.activeTexture(gl.TEXTURE0 + UNITS.uMasks);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.R8, this.maskSize.width, this.maskSize.height, MAX_MASKS, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    gl.activeTexture(gl.TEXTURE0 + UNITS.uLut);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.refreshSmall();
  }

  readonly width: number;
  readonly height: number;
  private readonly gl: WebGL2RenderingContext;

  // --- tarjeta gráfica ---

  private link(): WebGLProgram {
    const { gl } = this;
    const program = gl.createProgram();
    const shaders = ([[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const).map(([type, source]) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      return shader;
    });
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error([gl.getProgramInfoLog(program), ...shaders.map((s) => gl.getShaderInfoLog(s))].filter(Boolean).join('\n') || 'Sombreador');
    }
    return program;
  }

  private place(name: string): WebGLUniformLocation | null {
    if (!this.at.has(name)) this.at.set(name, this.gl.getUniformLocation(this.program, name));
    return this.at.get(name) ?? null;
  }

  private one(name: string, v: number): void {
    this.gl.uniform1f(this.place(name), v);
  }

  private texture(kind: number, unit: number, mips = false): WebGLTexture {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(kind, texture);
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(kind, side, gl.CLAMP_TO_EDGE);
    return texture;
  }

  private floats(texture: WebGLTexture, unit: number, width: number, height: number, data: Float32Array): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.FLOAT, data);
  }

  // --- la foto ---

  /** Vuelve a la foto en pequeño sin retoques. */
  private resetSmall(image?: HTMLImageElement): void {
    const { canvas } = this.healed;
    this.healed.imageSmoothingQuality = 'high';
    this.healed.drawImage(this.base ?? image!, 0, 0, canvas.width, canvas.height);
    if (!this.base) {
      this.base = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height });
      context(this.base, this.space).drawImage(canvas, 0, 0);
    }
    this.healedWith = [];
  }
  private base: HTMLCanvasElement | null = null;

  /** Sube la foto pequeña y vuelve a medir su entorno. */
  private refreshSmall(): void {
    const { gl } = this;
    const { canvas } = this.healed;
    gl.activeTexture(gl.TEXTURE0 + UNITS.uSoft);
    gl.bindTexture(gl.TEXTURE_2D, this.soft.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    const { data, width, height } = this.shrink(GUIDE_SIZE);
    this.guides = makeGuides(data, width, height);
    this.floats(this.fixed.guide, UNITS.uGuide, width, height, this.guides.tone);
    this.floats(this.fixed.haze, UNITS.uHaze, width, height, this.guides.haze);
    gl.uniform3fv(this.place('uAir'), this.guides.air);
  }

  private shrink(longest: number, crop?: Crop): Pixels {
    const from = this.healed.canvas;
    const size = fitSize(from.width, from.height, longest);
    const turned = crop && crop.turns % 2 ? { width: size.height, height: size.width } : size;
    const ctx = context(Object.assign(document.createElement('canvas'), turned), this.space, true);
    ctx.imageSmoothingQuality = 'high';
    if (crop) {
      ctx.translate(turned.width / 2, turned.height / 2);
      if (crop.flip) ctx.scale(-1, 1);
      ctx.rotate((crop.turns * Math.PI) / 2);
      ctx.translate(-size.width / 2, -size.height / 2);
    }
    ctx.drawImage(from, 0, 0, size.width, size.height);
    return ctx.getImageData(0, 0, turned.width, turned.height);
  }

  private heal(patches: Patch[]): void {
    if (patches === this.healedWith) return;
    const same = this.healedWith.every((p, i) => p === patches[i]);
    if (same && patches.length === this.healedWith.length) return;
    if (!same) this.resetSmall();
    const { width, height } = this.healed.canvas;
    for (const patch of patches.slice(this.healedWith.length)) {
      const out = healPatch(patch, { width, height }, (x, y, w, h) => this.healed.getImageData(x, y, w, h));
      this.healed.putImageData(pixels(out.data as Uint8ClampedArray<ArrayBuffer>, out.width, out.height, this.space), out.x, out.y);
    }
    this.healedWith = patches;
    this.refreshSmall();
  }

  /** La foto a tamaño completo, con los retoques puestos. */
  private async loadFull(patches: Patch[], reduced: boolean): Promise<void> {
    const { gl } = this;
    const limit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 8192);
    if (!this.full || !this.full.patches.every((p, i) => p === patches[i])) {
      const image = await decode(this.uri);
      if (this.gone) return;
      const size = fitSize(this.width, this.height, limit);
      const ctx = context(Object.assign(document.createElement('canvas'), size), this.space);
      ctx.drawImage(image, 0, 0, size.width, size.height);
      this.dropFull();
      const texture = this.texture(gl.TEXTURE_2D, SPARE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, ctx.canvas);
      URL.revokeObjectURL(image.src);
      // Safari no devuelve la memoria de un lienzo hasta que se vacía.
      ctx.canvas.width = ctx.canvas.height = 0;
      this.full = { texture, ...size, patches: [], reduced: false };
    }
    const { full } = this;
    const fresh = patches.slice(full.patches.length);
    for (const patch of fresh) {
      const out = healPatch(patch, full, (x, y, w, h) => this.read(full, x, y, w, h));
      gl.activeTexture(gl.TEXTURE0 + SPARE);
      gl.bindTexture(gl.TEXTURE_2D, full.texture);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, out.x, out.y, out.width, out.height, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(out.data));
      await breathe();
      if (this.gone) return;
    }
    full.patches = patches;
    if ((reduced && !full.reduced) || (full.reduced && fresh.length > 0)) {
      gl.activeTexture(gl.TEXTURE0 + SPARE);
      gl.bindTexture(gl.TEXTURE_2D, full.texture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      full.reduced = true;
    }
  }

  private dropFull(): void {
    if (this.full) this.gl.deleteTexture(this.full.texture);
    this.full = null;
  }

  private read({ texture }: Texture, x: number, y: number, width: number, height: number): Pixels {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const data = new Uint8Array(width * height * 4);
    gl.readPixels(x, y, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { data, width, height };
  }

  // --- ajustes ---

  private lutFor(look: PhotoLook): Lut | null {
    if (look.kind === 'look') return null;
    const key = look.kind === 'film' ? look.id : look.ref;
    const found = this.luts.get(key);
    if (found) return typeof found === 'string' ? null : found;
    this.luts.set(key, 'loading');
    const loading = look.kind === 'film' ? loadOpenLut(look.id).then(filmForPhotos) : loadLut(look.ref);
    loading.then(
      (lut) => this.luts.set(key, lut ?? 'missing'),
      () => this.luts.delete(key),
    ).finally(() => this.onReady?.());
    return null;
  }

  private setLook(look: PhotoLook, amount: number): Grade {
    const { gl } = this;
    const grade = resolveGrade({ ...DEFAULT_COLOR, look: look.kind === 'look' ? look.id : 'natural', amount });
    const lut = this.lutFor(look);
    if (lut && lut !== this.lut) {
      gl.activeTexture(gl.TEXTURE0 + UNITS.uLut);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, lut.size, lut.size, lut.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, lut.data);
      this.one('uLutSize', lut.size);
      this.lut = lut;
    }
    this.one('uHasGrade', lut || (look.kind === 'look' && look.id !== 'natural' && amount > 0) ? 1 : 0);
    const numbers: [string, number][] = [
      ['uExposure', grade.exposure],
      ['uContrast', grade.contrast],
      ['uSaturation', grade.saturation],
      ['uWarmth', grade.warmth],
      ['uFade', grade.fade],
      ['uLift', grade.lift],
      ['uShine', grade.shine],
      ['uKeep', -1],
      ['uMono', 0],
      ['uLutAmount', lut ? amount : 0],
    ];
    for (const [name, v] of numbers) this.one(name, v);
    gl.uniform3fv(this.place('uShadows'), grade.shadows);
    gl.uniform3fv(this.place('uHighlights'), grade.highlights);
    return grade;
  }

  private setMasks(masks: Mask[]): void {
    const { gl } = this;
    const long = Math.max(this.width, this.height);
    const inLong = ([x, y]: Point): Point => [(x * this.width) / long, (y * this.height) / long];
    const used = masks.slice(0, MAX_MASKS);
    gl.uniform1i(this.place('uCount'), used.length);
    used.forEach((mask, i) => {
      let a = [0, 0, 0, 0];
      let b = [0, 0];
      if (mask.kind === 'linear') a = [...inLong(mask.from), ...inLong(mask.to)];
      else if (mask.kind === 'radial') [a, b] = [[...inLong(mask.center), Math.max(0.005, mask.rx), Math.max(0.005, mask.ry)], [(mask.turn * Math.PI) / 180, mask.feather]];
      else if (mask.kind === 'light') a = [mask.low, mask.high, Math.max(0.005, mask.feather), 0];
      else if (mask.kind === 'color') [a, b] = [[...mask.lab, 0], [Math.max(0.01, mask.range), 0]];
      else this.setLayer(i, mask);
      gl.uniform1i(this.place(`uKind[${i}]`), MASK_INDEX[mask.kind]);
      gl.uniform4fv(this.place(`uShapeA[${i}]`), a);
      gl.uniform4f(this.place(`uShapeB[${i}]`), b[0], b[1], mask.invert ? 1 : 0, mask.amount);
      const t = mask.tone;
      gl.uniform4f(this.place(`uLocal[${i * 3}]`), t.exposure, t.contrast, t.highlights, t.shadows);
      gl.uniform4f(this.place(`uLocal[${i * 3 + 1}]`), t.temp, t.tint, t.saturation, t.clarity);
      gl.uniform4f(this.place(`uLocal[${i * 3 + 2}]`), t.dehaze, t.sharpen, t.denoise, t.blur);
    });
  }

  /** Imagen de una máscara pintada o seleccionada. Mientras se arrastra el pincel solo cambia el último trazo. */
  private raster(mask: Mask & { kind: 'area' | 'brush' }): Uint8Array {
    const { width, height } = this.maskSize;
    const area = mask.kind === 'area' ? this.areas.get(mask.ref) : null;
    const ground = area instanceof Uint8Array ? area : null;
    const kept = mask.strokes.slice(0, -1);
    let done = this.rasters.get(mask.id);
    if (!done || done.ground !== ground || done.kept.length !== kept.length || !kept.every((s, i) => s === done!.kept[i])) {
      const image = ground ? ground.slice() : new Uint8Array(width * height);
      for (const stroke of kept) paintStroke(image, width, height, stroke);
      done = { ground, kept, image };
      this.rasters.set(mask.id, done);
    }
    const out = done.image.slice();
    const top = mask.strokes.at(-1);
    if (top) paintStroke(out, width, height, top);
    return out;
  }

  private setLayer(i: number, mask: Mask & { kind: 'area' | 'brush' }): void {
    const ready = mask.kind === 'brush' || this.areas.get(mask.ref) instanceof Uint8Array;
    if (mask.kind === 'area' && !this.areas.has(mask.ref)) this.loadArea(mask.ref);
    const key = this.keyOf(mask, ready);
    if (this.layers[i] === key) return;
    this.layers[i] = key;
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + UNITS.uMasks);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, this.maskSize.width, this.maskSize.height, 1, gl.RED, gl.UNSIGNED_BYTE, this.raster(mask));
  }

  private readonly strokeIds = new WeakMap<Stroke, number>();
  private strokes = 0;
  private keyOf(mask: Mask & { kind: 'area' | 'brush' }, ready: boolean): string {
    const ids = mask.strokes.map((s) => {
      if (!this.strokeIds.has(s)) this.strokeIds.set(s, ++this.strokes);
      return this.strokeIds.get(s);
    });
    return `${mask.kind === 'area' ? mask.ref : ''}:${ready}:${ids.join()}`;
  }

  private loadArea(ref: string): void {
    this.areas.set(ref, 'loading');
    void (async () => {
      const uri = await resolveUri(ref);
      const { width, height } = this.maskSize;
      const out = new Uint8Array(width * height);
      if (uri) {
        const image = await decode(uri);
        const ctx = context(Object.assign(document.createElement('canvas'), { width, height }), 'srgb', true);
        ctx.drawImage(image, 0, 0, width, height);
        const { data } = ctx.getImageData(0, 0, width, height);
        for (let i = 0; i < out.length; i++) out[i] = data[i * 4];
        URL.revokeObjectURL(image.src);
      }
      this.areas.set(ref, out);
      this.onReady?.();
    })().catch(() => this.areas.set(ref, new Uint8Array(this.maskSize.width * this.maskSize.height)));
  }

  private setEdit(edit: PhotoEdit, { plain, free, show, clip }: DrawOptions): void {
    const { gl } = this;
    const { tone, effects } = edit;
    this.heal(edit.patches);
    const grade = this.setLook(edit.look, edit.lookAmount);
    this.setMasks(edit.masks);
    if (edit.curves !== this.curves) {
      this.curves = edit.curves;
      this.floats(this.fixed.curve, UNITS.uCurve, CURVE_SIZE, 1, curveTable(edit.curves));
      this.one('uHasCurve', Object.values(edit.curves).every(isLine) ? 0 : 1);
    }
    gl.uniform4f(this.place('uLight'), tone.exposure, tone.contrast, tone.highlights, tone.shadows);
    gl.uniform4f(this.place('uColor'), tone.temp, tone.tint, tone.saturation, tone.vibrance);
    gl.uniform4f(this.place('uDetail4'), tone.clarity, tone.texture, tone.dehaze, Math.min(1, edit.sharpen + grade.detail));
    gl.uniform3f(this.place('uEnds'), edit.denoise, tone.whites, tone.blacks);
    HUES.forEach(({ id }, i) => gl.uniform3fv(this.place(`uMix[${i}]`), edit.mixer[id]));
    WHEELS.forEach(({ id }, i) => {
      const { hue, amount, light } = edit.wheels[id];
      const angle = (hue * Math.PI) / 180;
      gl.uniform4f(this.place(`uWheel[${i}]`), Math.cos(angle) * amount, Math.sin(angle) * amount, light, 0);
    });
    this.one('uBalance', edit.balance);
    const turned = HUES.some(({ id }) => edit.mixer[id].some((v) => v !== 0)) || WHEELS.some(({ id }) => edit.wheels[id].amount !== 0 || edit.wheels[id].light !== 0);
    this.one('uHasLab', turned || tone.vibrance !== 0 ? 1 : 0);
    gl.uniform4f(this.place('uFinish'), Math.min(1, effects.vignette + grade.vignette), effects.vignetteSize, Math.min(1, effects.grain + grade.grain * 0.7), effects.grainSize);
    gl.uniform2f(this.place('uGlowFade'), effects.glow, effects.fade);
    const long = Math.max(this.width, this.height);
    gl.uniform2f(this.place('uLong'), this.width / long, this.height / long);
    const size = croppedSize(this, edit.crop);
    const side = Math.max(size.width, size.height);
    gl.uniform2f(this.place('uFrame'), size.width / side, size.height / side);
    gl.uniformMatrix3fv(this.place('uMap'), true, cropMatrix(this, edit.crop) as Matrix);
    this.one('uPlain', plain ? 1 : 0);
    this.one('uFree', free ? 1 : 0);
    this.one('uClip', clip ? 1 : 0);
    gl.uniform1i(this.place('uShow'), show ? edit.masks.findIndex((m) => m.id === show) : -1);
  }

  private paint(view: PhotoView, source: Texture, width: number, height: number, up: boolean): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + UNITS.uPhoto);
    gl.bindTexture(gl.TEXTURE_2D, source.texture);
    gl.uniform4f(this.place('uView'), view.x, view.y, view.w, view.h);
    this.one('uUp', up ? 1 : 0);
    gl.viewport(0, 0, width, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Revela un trozo en memoria y lo devuelve con la primera fila arriba. */
  private develop(view: PhotoView, source: Texture, width: number, height: number): Uint8ClampedArray<ArrayBuffer> {
    const { gl } = this;
    if (!this.target || this.target.width < width || this.target.height < height) {
      if (this.target) gl.deleteTexture(this.target.texture);
      const size = { width: Math.max(width, this.target?.width ?? 0), height: Math.max(height, this.target?.height ?? 0) };
      const texture = this.texture(gl.TEXTURE_2D, SPARE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size.width, size.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.target = { texture, ...size };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.target.texture, 0);
    this.paint(view, source, width, height, false);
    const data = new Uint8ClampedArray(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(data.buffer));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return data;
  }

  // --- lo que usa la pantalla ---

  watch(onReady: (() => void) | null): void {
    this.onReady = onReady;
  }

  resize(width: number, height: number): void {
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
  }

  draw(edit: PhotoEdit, view: PhotoView, options: DrawOptions = {}): void {
    if (this.gone || this.gl.isContextLost()) return;
    this.setEdit(edit, options);
    // Al acercarse más allá de lo que da la foto pequeña, se pide la grande y se enseña en cuanto llega.
    const shown = croppedSize(this, edit.crop).width * view.w;
    const close = this.canvas.width / shown > (this.soft.width / this.width) * 1.25 && this.soft.width < this.width;
    const same = this.full && this.full.patches.length === edit.patches.length && this.full.patches.every((p, i) => p === edit.patches[i]);
    if (close && !same && !this.loadingFull) {
      this.loadingFull = this.loadFull(edit.patches, false)
        .catch(() => {})
        .finally(() => {
          this.loadingFull = null;
          this.onReady?.();
        });
    }
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
    this.paint(view, close && same ? this.full! : this.soft, this.canvas.width, this.canvas.height, true);
  }

  histogram(edit: PhotoEdit): Histogram {
    this.setEdit(edit, {});
    const size = fitSize(croppedSize(this, edit.crop).width, croppedSize(this, edit.crop).height, 160);
    const data = this.develop({ x: 0, y: 0, w: 1, h: 1 }, this.soft, size.width, size.height);
    const out: Histogram = { r: new Array<number>(64).fill(0), g: new Array<number>(64).fill(0), b: new Array<number>(64).fill(0) };
    for (let i = 0; i < data.length; i += 4) {
      out.r[data[i] >> 2]++;
      out.g[data[i + 1] >> 2]++;
      out.b[data[i + 2] >> 2]++;
    }
    return out;
  }

  samples(edits: [string, PhotoEdit][]): Record<string, string> {
    const { width, height } = SAMPLE;
    const canvas = Object.assign(document.createElement('canvas'), SAMPLE);
    const ctx = context(canvas, this.space);
    const out: Record<string, string> = {};
    for (const [key, edit] of edits) {
      if (edit.look.kind !== 'look' && !this.lutFor(edit.look)) continue;
      this.setEdit(edit, {});
      ctx.putImageData(pixels(this.develop(this.centre(edit.crop, width / height), this.soft, width, height), width, height, this.space), 0, 0);
      out[key] = canvas.toDataURL('image/jpeg', 0.85);
    }
    return out;
  }

  /** El trozo centrado más grande del recorte con esa proporción. */
  private centre(crop: Crop, ratio: number): PhotoView {
    const size = croppedSize(this, crop);
    const inUnits = (ratio * size.height) / size.width;
    const [w, h] = inUnits > 1 ? [1, 1 / inUnits] : [inUnits, 1];
    return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
  }

  auto(edit: PhotoEdit): PhotoEdit['tone'] {
    this.setEdit({ ...NO_EDIT, crop: edit.crop, patches: edit.patches }, {});
    const size = fitSize(croppedSize(this, edit.crop).width, croppedSize(this, edit.crop).height, 220);
    return autoTone(measure(this.develop({ x: 0, y: 0, w: 1, h: 1 }, this.soft, size.width, size.height)));
  }

  level(crop: Crop): number | null {
    const { data, width, height } = this.shrink(420, crop);
    return levelAngle(data, width, height);
  }

  colorAt([x, y]: Point): [number, number, number] {
    const { width, height } = this.healed.canvas;
    const at = (v: number, size: number) => Math.max(0, Math.min(size - 7, Math.round(v * size) - 3));
    const { data } = this.healed.getImageData(at(x, width), at(y, height), 7, 7);
    return [0, 1, 2].map((c) => {
      let sum = 0;
      for (let i = c; i < data.length; i += 4) sum += data[i];
      return sum / (data.length / 4) / 255;
    }) as [number, number, number];
  }

  labAt(point: Point): [number, number, number] {
    return oklab(this.colorAt(point), this.space === 'display-p3');
  }

  patch(edit: PhotoEdit, path: Point[], r: number): { dx: number; dy: number } {
    this.heal(edit.patches);
    const { width, height } = this.healed.canvas;
    return findSource(this.healed.getImageData(0, 0, width, height), path, r);
  }

  async select(points: Point[] | null, onto: Parameters<PhotoLab['select']>[1] = null): Promise<Blob | null> {
    const { width, height } = this.maskSize;
    const view = Object.assign(document.createElement('canvas'), { width, height });
    context(view, 'srgb').drawImage(this.healed.canvas, 0, 0, width, height);
    const touched = points ?? (await findSubject(view));
    if (touched.length === 0) return null;
    const found = new Float32Array(width * height);
    for (const [i, point] of touched.entries()) {
      // Si un toque anterior ya incluye este punto, no hace falta repetir.
      if (i > 0 && found[Math.floor(point[1] * height) * width + Math.floor(point[0] * width)] > 0.6) continue;
      const part = await selectAt(view, point);
      if (!part) continue;
      const [sx, sy] = [part.width / width, part.height / height];
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const v = part.data[Math.min(part.height - 1, Math.floor((y + 0.5) * sy)) * part.width + Math.min(part.width - 1, Math.floor((x + 0.5) * sx))];
          const j = y * width + x;
          if (v > found[j]) found[j] = v;
        }
      }
      await breathe();
    }
    const share = found.reduce((sum, v) => sum + (v > 0.5 ? 1 : 0), 0) / found.length;
    if (share < 0.0004) return null;
    const { data } = context(view, 'srgb').getImageData(0, 0, width, height);
    const light = Float32Array.from(found, (_, i) => (data[i * 4] * 0.2126 + data[i * 4 + 1] * 0.7152 + data[i * 4 + 2] * 0.0722) / 255);
    const fine = refineMask(found, light, width, height);
    const before = onto ? this.raster(onto.mask) : null;
    const out = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < fine.length; i++) {
      const v = fine[i] * 255;
      const w = before && onto ? (onto.remove ? Math.min(before[i], 255 - v) : Math.max(before[i], v)) : v;
      out.set([w, w, w, 255], i * 4);
    }
    const ctx = context(view, 'srgb');
    ctx.putImageData(pixels(out, width, height, 'srgb'), 0, 0);
    return new Promise((resolve) => view.toBlob(resolve, 'image/png'));
  }

  async save(edit: PhotoEdit, { longest, type, quality, takenAt, onProgress }: SaveOptions): Promise<Blob> {
    await this.settle(edit);
    const natural = croppedSize(this, edit.crop);
    const size = longest ? fitSize(natural.width, natural.height, longest) : natural;
    while (this.loadingFull) await this.loadingFull;
    await this.loadFull(edit.patches, size.width < natural.width * 0.8);
    if (!this.full) throw new Error('No queda memoria para guardar la foto a este tamaño.');
    const canvas = Object.assign(document.createElement('canvas'), size);
    const ctx = context(canvas, this.space);
    const [across, down] = [Math.ceil(size.width / TILE), Math.ceil(size.height / TILE)];
    for (let n = 0; n < across * down; n++) {
      const [x, y] = [(n % across) * TILE, Math.floor(n / across) * TILE];
      const [w, h] = [Math.min(TILE, size.width - x), Math.min(TILE, size.height - y)];
      this.setEdit(edit, {});
      const data = this.develop({ x: x / size.width, y: y / size.height, w: w / size.width, h: h / size.height }, this.full, w, h);
      ctx.putImageData(pixels(data, w, h, this.space), x, y);
      onProgress?.((n + 1) / (across * down + 1));
      await breathe();
      if (this.gone) throw new Error('Se ha cerrado la foto.');
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error('No queda memoria para guardar la foto a este tamaño.');
    return type === 'image/jpeg' && takenAt ? withDate(blob, takenAt) : blob;
  }

  async cover(edit: PhotoEdit): Promise<Blob | null> {
    if (this.gone || this.gl.isContextLost()) return null;
    const natural = croppedSize(this, edit.crop);
    const size = fitSize(natural.width, natural.height, 640);
    this.setEdit(edit, {});
    const canvas = Object.assign(document.createElement('canvas'), size);
    context(canvas, this.space).putImageData(pixels(this.develop({ x: 0, y: 0, w: 1, h: 1 }, this.soft, size.width, size.height), size.width, size.height, this.space), 0, 0);
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
  }

  /** Espera a las LUT y a las selecciones que pide una edición: al guardar no puede faltar nada. */
  private async settle(edit: PhotoEdit): Promise<void> {
    const pending = () => {
      const key = edit.look.kind === 'film' ? edit.look.id : edit.look.kind === 'own' ? edit.look.ref : null;
      if (key) this.lutFor(edit.look);
      for (const m of edit.masks) if (m.kind === 'area' && !this.areas.has(m.ref)) this.loadArea(m.ref);
      return (key && !(this.luts.get(key) instanceof Object) && this.luts.get(key) !== 'missing') || edit.masks.some((m) => m.kind === 'area' && this.areas.get(m.ref) === 'loading');
    };
    const limit = Date.now() + 20_000;
    while (pending()) {
      if (Date.now() > limit) throw new Error('No se ha podido descargar el filtro. Comprueba la conexión.');
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
  }

  dispose(): void {
    if (this.gone) return;
    this.gone = true;
    this.onReady = null;
    this.healed.canvas.width = this.healed.canvas.height = 0;
    if (this.base) this.base.width = this.base.height = 0;
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
