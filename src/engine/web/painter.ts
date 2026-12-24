import type { Lut } from '@/core/color';
import type { Layer, Scene } from '@/core/scene';

import type { Montage } from '../types';
import { ATMOSPHERE_INDEX, FRAGMENT, VERTEX } from './shader';
import { makeCanvas } from './source';

export interface Picture {
  /** Cambia cuando cambia la imagen, aunque se reutilice el mismo lienzo. */
  key: string;
  image: CanvasImageSource & TexImageSource;
  width: number;
  height: number;
}

export interface Frame {
  scene: Omit<Scene, 'text' | 'textAlpha' | 'title' | 'items'>;
  main: Picture | null;
  under: Picture | null;
  overlay: { key: string; image: HTMLCanvasElement } | null;
  /** Segundo del montaje: mueve el grano, las partículas y las luces. */
  time: number;
}

/** Lo que no cambia de un fotograma a otro. */
export type Look = Pick<Montage, 'grade' | 'lut' | 'log' | 'effects' | 'fit'>;

export interface Painter {
  readonly canvas: HTMLCanvasElement;
  readonly hasColor: boolean;
  readonly lost: boolean;
  setLook(look: Look): void;
  draw(frame: Frame): void;
  dispose(): void;
}

const TEXTURES = ['uMain', 'uUnder', 'uText', 'uLut', 'uLogLut', 'uUnderLogLut', 'uHalo'] as const;

/** El halo del brillo es todo desenfoque: a la sexta parte de tamaño se ve igual y cuesta 36 veces menos. */
const HALO_SCALE = 6;

/** Compone cada fotograma en la tarjeta gráfica. */
class GlPainter implements Painter {
  readonly hasColor = true;
  private readonly uniforms = new Map<string, WebGLUniformLocation | null>();
  private readonly keys = ['', '', ''];
  /** Si la textura tiene ya sus versiones reducidas, que hacen falta para desenfocar. */
  private readonly reduced = [false, false, false];
  private readonly program: WebGLProgram;
  private table: NonNullable<Montage['lut']>['table'] | null = null;
  private log: Montage['log'] = null;
  private readonly logTables: Record<'' | 'Under', Lut | null> = { '': null, Under: null };
  /** Exposición y temperatura: en lo grabado en Log, la parte del usuario ya se aplicó antes. */
  private light = { exposure: 0, warmth: 0, logExposure: 0, logWarmth: 0 };
  private softens = false;
  private readonly halo: { texture: WebGLTexture | null; buffer: WebGLFramebuffer; width: number; height: number };

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly gl: WebGL2RenderingContext,
  ) {
    this.program = this.link();
    gl.useProgram(this.program);
    gl.bindVertexArray(gl.createVertexArray());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    TEXTURES.forEach((name, unit) => {
      const solid = name.endsWith('Lut');
      const target = solid ? gl.TEXTURE_3D : gl.TEXTURE_2D;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(target, gl.createTexture());
      for (const [p, v] of [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      ]) {
        gl.texParameteri(target, p, v);
      }
      const black = new Uint8Array([0, 0, 0, 255]);
      if (solid) {
        gl.texParameteri(target, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
        gl.texImage3D(target, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, black);
      } else {
        gl.texImage2D(target, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, black);
      }
      gl.uniform1i(this.at(name), unit);
    });
    // La última textura activa es la del halo.
    const width = Math.max(1, Math.round(canvas.width / HALO_SCALE));
    const height = Math.max(1, Math.round(canvas.height / HALO_SCALE));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const texture = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
    this.halo = { texture, buffer: gl.createFramebuffer(), width, height };
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.halo.buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(this.at('uSize'), canvas.width, canvas.height);
  }

  get lost(): boolean {
    return this.gl.isContextLost();
  }

  private link(): WebGLProgram {
    const { gl } = this;
    const program = gl.createProgram();
    const shaders = (
      [
        [gl.VERTEX_SHADER, VERTEX],
        [gl.FRAGMENT_SHADER, FRAGMENT],
      ] as const
    ).map(([type, source]) => {
      const shader = gl.createShader(type) as WebGLShader;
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

  private at(name: string): WebGLUniformLocation | null {
    if (!this.uniforms.has(name)) this.uniforms.set(name, this.gl.getUniformLocation(this.program, name));
    return this.uniforms.get(name) ?? null;
  }

  private one(name: string, v: number): void {
    this.gl.uniform1f(this.at(name), v);
  }

  setLook({ grade, lut, log, effects, fit }: Look): void {
    const { gl } = this;
    const numbers: [string, number][] = [
      ['uContrast', grade.contrast],
      ['uSaturation', grade.saturation],
      ['uFade', grade.fade],
      ['uLift', grade.lift],
      ['uShine', grade.shine],
      ['uDetail', grade.detail],
      ['uKeep', grade.keep ?? -1],
      ['uVignette', grade.vignette],
      ['uGrain', grade.grain],
      ['uLeak', effects.leak],
      ['uFilm', effects.film],
      ['uVhs', effects.vhs],
      ['uPrism', effects.prism],
      ['uAtmosAmount', effects.atmosphereAmount],
      ['uBackBlur', fit === 'blur' ? 1 : 0],
      ['uLutAmount', lut?.amount ?? 0],
    ];
    for (const [name, v] of numbers) this.one(name, v);
    gl.uniform1i(this.at('uAtmos'), effects.atmosphere ? ATMOSPHERE_INDEX[effects.atmosphere] : 0);
    gl.uniform3fv(this.at('uShadows'), grade.shadows);
    gl.uniform3fv(this.at('uHighlights'), grade.highlights);
    if (lut && lut.table !== this.table) {
      this.uploadTable(gl.TEXTURE3, lut.table);
      this.one('uLutSize', lut.table.size);
      this.table = lut.table;
    }
    this.log = log;
    this.light = { exposure: grade.exposure, warmth: grade.warmth, logExposure: log?.exposure ?? 0, logWarmth: log?.warmth ?? 0 };
    this.softens = fit === 'blur';
  }

  private uploadTable(unit: number, table: Lut): void {
    const { gl } = this;
    gl.activeTexture(unit);
    // Con esta opción, que usa el texto, Safari rechaza las tablas y la imagen queda en negro. Chrome no avisa.
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, table.size, table.size, table.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, table.data);
  }

  private upload(unit: number, key: string, image: TexImageSource, reduce: boolean): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    if (this.keys[unit] !== key) {
      this.keys[unit] = key;
      this.reduced[unit] = false;
      // El texto llega con la transparencia ya multiplicada; las fotos y los vídeos son opacos.
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, unit === 2);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    if (reduce && !this.reduced[unit]) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      this.reduced[unit] = true;
    }
  }

  private place(prefix: '' | 'Under', { rect, inset, gain, log }: Layer): void {
    const { gl } = this;
    const back = inset?.back ?? rect;
    gl.uniform4f(this.at(prefix ? 'uUnderRect' : 'uRect'), rect.x, rect.y, rect.w, rect.h);
    gl.uniform4f(this.at(prefix ? 'uUnderBack' : 'uBack'), back.x, back.y, back.w, back.h);
    gl.uniform2f(this.at(prefix ? 'uUnderInset' : 'uInset'), inset?.w ?? 1, inset?.h ?? 1);
    gl.uniform3fv(this.at(prefix ? 'uUnderGain' : 'uGain'), gain ?? [1, 1, 1]);
    const table = (log && this.log?.tables[log]) || null;
    if (table && table !== this.logTables[prefix]) {
      this.uploadTable(prefix ? gl.TEXTURE5 : gl.TEXTURE4, table);
      this.logTables[prefix] = table;
    }
    this.one(prefix ? 'uUnderLog' : 'uLog', table ? 1 : 0);
  }

  draw({ scene, main, under, overlay, time }: Frame): void {
    const { gl } = this;
    const { warp } = scene;
    const reduce = warp.defocus > 0 || warp.glow > 0 || warp.smearX > 0 || warp.smearY > 0 || (this.softens && scene.layer.inset != null);
    if (main) this.upload(0, main.key, main.image, reduce);
    const both = scene.under && under;
    if (both) this.upload(1, under.key, under.image, reduce || (this.softens && scene.under?.inset != null));
    if (overlay) this.upload(2, overlay.key, overlay.image, false);
    this.place('', scene.layer);
    if (scene.under) this.place('Under', scene.under);
    gl.uniform2f(this.at('uShift'), warp.x, warp.y);
    gl.uniform2f(this.at('uSmear'), warp.smearX, warp.smearY);
    // Giro y zoom alrededor del centro, sin deformar aunque el cuadro no sea cuadrado.
    const aspect = this.canvas.width / this.canvas.height;
    const cos = Math.cos(warp.turn) / warp.zoom;
    const sin = Math.sin(warp.turn) / warp.zoom;
    gl.uniform4f(this.at('uBend'), cos, -sin * aspect, sin / aspect, cos);
    // En un cambio de plano entre Log y normal, la corrección pasa de uno a otro con la transición.
    const other = both && scene.under ? (scene.slide ?? scene.under.mix) : 0;
    const inLog = (scene.layer.log ? 1 - other : 0) + (scene.under?.log ? other : 0);
    const { light } = this;
    const numbers: [string, number][] = [
      ['uExposure', light.exposure - light.logExposure * inLog],
      ['uWarmth', light.warmth - light.logWarmth * inLog],
      ['uMix', both && scene.under ? scene.under.mix : 0],
      ['uSlide', both && scene.slide != null ? scene.slide : -1],
      ['uDefocus', warp.defocus],
      ['uGlitch', warp.glitch],
      ['uLeakCut', warp.leak],
      ['uGlow', warp.glow],
      ['uMono', warp.mono],
      ['uMirror', warp.mirror ? 1 : 0],
      ['uBlack', main ? scene.black : 1],
      ['uWhite', scene.white],
      ['uHasText', overlay ? 1 : 0],
      ['uTime', (time * 7.13) % 61],
      ['uSeconds', time],
    ];
    for (const [name, v] of numbers) this.one(name, v);
    if (warp.glow > 0) this.drawHalo();
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private drawHalo(): void {
    const { gl, halo, canvas } = this;
    // Mientras se escribe en ella no puede estar también conectada para leer.
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, halo.buffer);
    gl.viewport(0, 0, halo.width, halo.height);
    this.one('uHaloPass', 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.one('uHaloPass', 0);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, halo.texture);
  }

  dispose(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** Sin tarjeta gráfica disponible: encuadre, encadenados y textos. Ni color ni efectos. */
class FlatPainter implements Painter {
  readonly hasColor = false;
  readonly lost = false;
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  constructor(width: number, height: number) {
    const { canvas, ctx } = makeCanvas(width, height);
    this.canvas = canvas;
    this.ctx = ctx;
  }

  setLook(): void {}

  draw({ scene, main, under, overlay }: Frame): void {
    const { ctx, canvas } = this;
    const { width, height } = canvas;
    const paint = (p: Picture, { rect: r, inset }: Layer, alpha: number, x = 0) => {
      const w = width * (inset?.w ?? 1);
      const h = height * (inset?.h ?? 1);
      ctx.globalAlpha = alpha;
      ctx.drawImage(p.image, r.x * p.width, r.y * p.height, r.w * p.width, r.h * p.height, x * width + (width - w) / 2, (height - h) / 2, w, h);
    };
    const wash = (fill: string, alpha: number) => {
      if (alpha <= 0) return;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, width, height);
    };
    wash('#000', 1);
    const slide = under && scene.slide != null ? scene.slide : null;
    if (main) paint(main, scene.layer, 1, slide == null ? 0 : 1 - slide);
    if (under && scene.under) paint(under, scene.under, scene.under.mix, slide == null ? 0 : -slide);
    wash('#fff', scene.white);
    wash('#000', scene.black);
    ctx.globalAlpha = 1;
    if (overlay) ctx.drawImage(overlay.image, 0, 0);
  }

  dispose(): void {}
}

export function createPainter(width: number, height: number): Painter {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  // Conservar el dibujo permite capturarlo para codificarlo sin depender de cuándo se pinta la pantalla.
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true });
  if (gl) {
    try {
      return new GlPainter(canvas, gl);
    } catch (error) {
      console.warn('Sin color', error);
    }
  }
  return new FlatPainter(width, height);
}

let color: boolean | null = null;
export function canColor(): boolean {
  if (color == null) {
    const painter = createPainter(2, 2);
    color = painter.hasColor;
    painter.dispose();
  }
  return color;
}

