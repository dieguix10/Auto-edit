import type { Grade } from '@/core/color';
import type { Rect } from '@/core/framing';

import type { Montage } from '../types';
import { makeCanvas } from './source';

export interface Picture {
  /** Cambia cuando cambia la imagen, aunque se reutilice el mismo lienzo. */
  key: string;
  image: CanvasImageSource & TexImageSource;
  width: number;
  height: number;
}

export interface Frame {
  main: Picture | null;
  rect: Rect;
  under: { picture: Picture; rect: Rect; mix: number } | null;
  black: number;
  white: number;
  overlay: { key: string; image: HTMLCanvasElement } | null;
  /** Semilla del grano. */
  time: number;
}

export interface Painter {
  readonly canvas: HTMLCanvasElement;
  readonly hasColor: boolean;
  readonly lost: boolean;
  setLook(grade: Grade, lut: Montage['lut']): void;
  draw(frame: Frame): void;
  dispose(): void;
}

const VERTEX = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 uv;
out vec4 color;
uniform sampler2D uMain, uUnder, uText;
uniform sampler3D uLut;
uniform vec4 uRect, uUnderRect;
uniform vec2 uSize;
uniform float uMix, uBlack, uWhite, uHasText, uLutSize, uLutAmount, uTime;
uniform float uExposure, uContrast, uSaturation, uWarmth, uFade, uVignette, uGrain;
uniform vec3 uShadows, uHighlights;

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

vec3 grade(vec3 c) {
  c = pow(pow(max(c, 0.0), vec3(2.2)) * exp2(uExposure * 1.6), vec3(1.0 / 2.2));
  c *= vec3(1.0 + 0.16 * uWarmth, 1.0 + 0.02 * uWarmth, 1.0 - 0.18 * uWarmth);
  c = clamp(c, 0.0, 1.0);
  // Curva en S al subir el contraste: no quema los blancos ni ciega los negros.
  c = uContrast >= 0.0 ? mix(c, c * c * (3.0 - 2.0 * c), min(uContrast, 1.0) * 1.2) : mix(c, vec3(0.45), -uContrast * 0.6);
  float l = luma(c);
  c += uShadows * (1.0 - l) * (1.0 - l) + uHighlights * l;
  c = mix(vec3(luma(c)), c, 1.0 + uSaturation);
  return c * (1.0 - uFade) + uFade * vec3(0.62, 0.6, 0.6);
}

float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime) * 43758.5453); }

void main() {
  vec3 c = texture(uMain, uRect.xy + uv * uRect.zw).rgb;
  if (uMix > 0.0) c = mix(c, texture(uUnder, uUnderRect.xy + uv * uUnderRect.zw).rgb, uMix);
  c = clamp(grade(c), 0.0, 1.0);
  if (uLutAmount > 0.0) c = mix(c, texture(uLut, (c * (uLutSize - 1.0) + 0.5) / uLutSize).rgb, uLutAmount);
  vec2 q = (uv - 0.5) * vec2(uSize.x / uSize.y, 1.0) / max(1.0, uSize.x / uSize.y) * 1.25;
  c *= 1.0 - uVignette * 0.85 * smoothstep(0.25, 0.95, length(q) * 1.15);
  float g = noise(floor(uv * uSize / max(1.0, min(uSize.x, uSize.y) / 720.0))) - 0.5;
  c += g * uGrain * 0.16 * (1.0 - 0.6 * luma(c));
  c = mix(c, vec3(1.0), uWhite) * (1.0 - uBlack);
  if (uHasText > 0.0) {
    vec4 t = texture(uText, uv);
    c = c * (1.0 - t.a) + t.rgb;
  }
  color = vec4(c, 1.0);
}`;

const TEXTURES = ['uMain', 'uUnder', 'uText', 'uLut'] as const;

/** Compone cada fotograma en la tarjeta gráfica: encuadre, transiciones, color y texto en una pasada. */
class GlPainter implements Painter {
  readonly hasColor = true;
  private readonly uniforms = new Map<string, WebGLUniformLocation | null>();
  private readonly keys = ['', '', ''];
  private readonly program: WebGLProgram;
  private lut: Montage['lut'] = null;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly gl: WebGL2RenderingContext,
  ) {
    this.program = this.link();
    gl.useProgram(this.program);
    gl.bindVertexArray(gl.createVertexArray());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    TEXTURES.forEach((name, unit) => {
      const target = name === 'uLut' ? gl.TEXTURE_3D : gl.TEXTURE_2D;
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
      if (name === 'uLut') {
        gl.texParameteri(target, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
        gl.texImage3D(target, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, black);
      } else {
        gl.texImage2D(target, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, black);
      }
      gl.uniform1i(this.at(name), unit);
    });
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(this.at('uSize'), canvas.width, canvas.height);
  }

  get lost(): boolean {
    return this.gl.isContextLost();
  }

  private link(): WebGLProgram {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type) as WebGLShader;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Sombreador');
    return program;
  }

  private at(name: string): WebGLUniformLocation | null {
    if (!this.uniforms.has(name)) this.uniforms.set(name, this.gl.getUniformLocation(this.program, name));
    return this.uniforms.get(name) ?? null;
  }

  setLook(grade: Grade, lut: Montage['lut']): void {
    const { gl } = this;
    const one = (name: string, v: number) => gl.uniform1f(this.at(name), v);
    one('uExposure', grade.exposure);
    one('uContrast', grade.contrast);
    one('uSaturation', grade.saturation);
    one('uWarmth', grade.warmth);
    one('uFade', grade.fade);
    one('uVignette', grade.vignette);
    one('uGrain', grade.grain);
    gl.uniform3fv(this.at('uShadows'), grade.shadows);
    gl.uniform3fv(this.at('uHighlights'), grade.highlights);
    one('uLutAmount', lut?.amount ?? 0);
    if (lut && lut.table !== this.lut?.table) {
      const { size, data } = lut.table;
      gl.activeTexture(gl.TEXTURE3);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, size, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      one('uLutSize', size);
    }
    this.lut = lut;
  }

  private upload(unit: number, key: string, image: TexImageSource): void {
    if (this.keys[unit] === key) return;
    const { gl } = this;
    this.keys[unit] = key;
    gl.activeTexture(gl.TEXTURE0 + unit);
    // El texto llega con la transparencia ya multiplicada; las fotos y los vídeos son opacos.
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, unit === 2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  }

  draw({ main, rect, under, black, white, overlay, time }: Frame): void {
    const { gl } = this;
    if (main) this.upload(0, main.key, main.image);
    if (under) this.upload(1, under.picture.key, under.picture.image);
    if (overlay) this.upload(2, overlay.key, overlay.image);
    gl.uniform4f(this.at('uRect'), rect.x, rect.y, rect.w, rect.h);
    if (under) gl.uniform4f(this.at('uUnderRect'), under.rect.x, under.rect.y, under.rect.w, under.rect.h);
    gl.uniform1f(this.at('uMix'), under?.mix ?? 0);
    gl.uniform1f(this.at('uBlack'), main ? black : 1);
    gl.uniform1f(this.at('uWhite'), white);
    gl.uniform1f(this.at('uHasText'), overlay ? 1 : 0);
    gl.uniform1f(this.at('uTime'), (time * 7.13) % 61);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** Sin tarjeta gráfica disponible: todo menos el color. */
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

  draw({ main, rect, under, black, white, overlay }: Frame): void {
    const { ctx, canvas } = this;
    const { width, height } = canvas;
    const paint = (p: Picture, r: Rect, alpha: number) => {
      ctx.globalAlpha = alpha;
      ctx.drawImage(p.image, r.x * p.width, r.y * p.height, r.w * p.width, r.h * p.height, 0, 0, width, height);
    };
    const wash = (fill: string, alpha: number) => {
      if (alpha <= 0) return;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, width, height);
    };
    if (main) paint(main, rect, 1);
    else wash('#000', 1);
    if (under) paint(under.picture, under.rect, under.mix);
    wash('#fff', white);
    wash('#000', black);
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
