/**
 * El iPhone hace las fotos en Display P3, con rojos y verdes que no caben en el color normal de la web. Los
 * navegadores recientes lo admiten, pero no todos en todos los pasos: antes de fiarse se hace el viaje completo
 * con un color de prueba (lienzo, tarjeta gráfica, archivo) y, si no vuelve igual, se trabaja en sRGB.
 */
export type Space = 'srgb' | 'display-p3';

let known: Promise<Space> | null = null;
export const colorSpace = (): Promise<Space> => (known ??= wideWorks().then((ok) => (ok ? 'display-p3' : 'srgb'), () => 'srgb'));

export function context(canvas: HTMLCanvasElement, space: Space, readBack = false): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { colorSpace: space, willReadFrequently: readBack });
  if (!ctx) throw new Error('no queda memoria para abrir la foto');
  return ctx;
}

export const pixels = (data: Uint8ClampedArray<ArrayBuffer>, width: number, height: number, space: Space) => new ImageData(data, width, height, { colorSpace: space });

const TEST = [230, 30, 40];
const SIDE = 16;

async function wideWorks(): Promise<boolean> {
  if (!window.matchMedia('(color-gamut: p3)').matches) return false;
  const make = () => Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE });
  const near = (data: ArrayLike<number>) => TEST.every((v, i) => Math.abs(data[SIDE * 8 * 4 + 32 + i] - v) <= 4);
  const first = make();
  const ctx = context(first, 'display-p3', true);
  if (ctx.getContextAttributes?.().colorSpace !== 'display-p3') return false;
  const flat = new Uint8ClampedArray(SIDE * SIDE * 4);
  for (let i = 0; i < flat.length; i += 4) flat.set([...TEST, 255], i);
  ctx.putImageData(pixels(flat, SIDE, SIDE, 'display-p3'), 0, 0);

  const gl = make().getContext('webgl2');
  if (!gl || !('unpackColorSpace' in gl) || !('drawingBufferColorSpace' in gl)) return false;
  gl.unpackColorSpace = 'display-p3';
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, first);
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture, 0);
  const back = new Uint8Array(SIDE * SIDE * 4);
  gl.readPixels(0, 0, SIDE, SIDE, gl.RGBA, gl.UNSIGNED_BYTE, back);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  if (!near(back)) return false;

  const file = await new Promise<Blob | null>((resolve) => first.toBlob(resolve, 'image/jpeg', 1));
  if (!file) return false;
  const image = new Image();
  image.src = URL.createObjectURL(file);
  await image.decode();
  URL.revokeObjectURL(image.src);
  const second = context(make(), 'display-p3', true);
  second.drawImage(image, 0, 0);
  return near(second.getImageData(0, 0, SIDE, SIDE).data);
}
