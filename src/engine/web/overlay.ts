import type { Scene } from '@/core/scene';
import type { CaptionLine } from '@/core/captions';
import type { CaptionSettings, OverlayItem, ShapeId, TextAnim } from '@/core/types';
import { CAPTION, FACES, SPOKEN, LAYER_SCALE, type Face } from '@/ui/faces';
import { font, titleFont } from '@/ui/theme';
import { loadTitleFonts } from '@/ui/titleFonts';

import type { Montage } from '../types';
import { drawFrame, frameSafe, type Area } from './frames';
import { makeCanvas, photoBitmap } from './source';

/** Las letras tienen que estar cargadas antes de dibujar en un lienzo; si no, sale otra tipografía. */
export async function loadOverlayFonts(): Promise<void> {
  await loadTitleFonts();
  const families = [...Object.values(font), ...Object.values(titleFont)];
  await Promise.all(families.map((f) => document.fonts.load(`20px "${f}"`))).catch(() => {});
}

interface Block {
  text: string;
  face: Face;
  scale: number;
  color: string;
  /** Centro del texto, o un hueco de la imagen en el que colocarlo. */
  at: { x: number; y: number } | 'top' | 'center' | 'bottom';
  turn: number;
  alpha: number;
  anim: TextAnim;
  /** Avance de la entrada, de 0 a 1. */
  p: number;
}

const IN_SECONDS = 0.45;
const OUT_SECONDS = 0.25;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
/** Con menos pasos, una animación obligaría a redibujar en cada fotograma sin que se note la diferencia. */
const step = (n: number) => Math.round(n * 24) / 24;
const easeOut = (p: number) => 1 - (1 - p) ** 3;
/** Se pasa un poco del sitio y vuelve. */
const spring = (p: number) => 1 + 2.4 * (p - 1) ** 3 + 1.4 * (p - 1) ** 2;

function entrance(anim: TextAnim, age: number, text: string): number {
  return step(clamp(age / (anim === 'type' ? Math.min(1.4, Math.max(0.4, [...text].length * 0.05)) : IN_SECONDS)));
}

const isDark = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 < 110;
};

/** Títulos, textos, capas y marcos en un lienzo transparente que se coloca encima de la imagen. */
export class Overlay {
  private readonly surface;
  private readonly images = new Map<string, ImageBitmap>();
  private key = '';

  constructor(
    private readonly width: number,
    private readonly height: number,
  ) {
    this.surface = makeCanvas(width, height);
  }

  /** Carga las imágenes propias que se usan como capa. */
  async load(images: Montage['images']): Promise<void> {
    await Promise.all(
      Object.entries(images).map(async ([ref, uri]) => {
        if (!this.images.has(ref) && uri) this.images.set(ref, await photoBitmap(uri, Math.max(this.width, this.height)));
      }),
    );
    this.key = '';
  }

  /** Obliga a redibujar, por ejemplo cuando acaban de llegar las tipografías. */
  refresh(): void {
    this.key = '';
  }

  dispose(): void {
    this.images.forEach((image) => image.close());
    this.images.clear();
  }

  /** null si no hay nada que dibujar. `key` cambia solo cuando cambia el dibujo. */
  draw(scene: Scene, { title, overlays, effects, shots, beat, captions }: Montage, time: number): { key: string; image: HTMLCanvasElement } | null {
    const frame = effects.frame;
    const blocks: Block[] = [];
    if (title && scene.title) {
      const anim = title.anim ?? 'fade';
      const { age, left } = scene.title;
      const alpha = step(clamp(left / OUT_SECONDS));
      if (alpha > 0) blocks.push({ text: title.text, face: FACES[title.style], scale: 1, color: title.color ?? '#FFFFFF', at: title.place, turn: 0, alpha, anim, p: entrance(anim, age, title.text) });
    }
    const captionAlpha = step(scene.textAlpha);
    if (scene.text && captionAlpha > 0) {
      const at = title?.place === 'bottom' && blocks.length ? 'top' : 'bottom';
      blocks.push({ text: scene.text, face: CAPTION, scale: 1, color: '#FFFFFF', at, turn: 0, alpha: captionAlpha, anim: 'fade', p: 1 });
    }
    const items = scene.items.flatMap(({ index, age, left }) => {
      const item = overlays[index];
      const alpha = item && step(clamp(left / OUT_SECONDS)) * item.opacity;
      return alpha > 0 ? [{ item, alpha, p: entrance(item.anim, age, item.text) }] : [];
    });
    // De la entrada de cada palabra solo importan los primeros instantes.
    const spoken = scene.caption && captions ? { line: captions.lines[scene.caption.line], word: scene.caption.word, p: step(clamp(scene.caption.age / 0.16)), low: scene.text != null && !blocks.some((b) => b.at === 'top') } : null;
    if (!frame && !spoken && blocks.length === 0 && items.length === 0) return null;

    const shot = shots[scene.layer.index];
    // El visor cuenta los segundos; los demás marcos no cambian.
    const stamp = frame === 'viewfinder' ? Math.floor(time * 2) / 2 : frame === 'date' ? (shot.date ?? 0) : 0;
    const key = JSON.stringify([frame, stamp, blocks, items, beat == null, spoken && [spoken, captions!.style]]);
    if (key !== this.key) {
      const { ctx, canvas } = this.surface;
      ctx.clearRect(0, 0, this.width, this.height);
      if (frame) drawFrame(ctx, frame, this.width, this.height, { time: stamp, date: shot.date });
      const area = frameSafe(frame, this.width, this.height);
      blocks.forEach((b) => this.write(b, area));
      if (spoken) this.speak(spoken.line, spoken.word, spoken.p, captions!.style, area, spoken.low);
      items.forEach(({ item, alpha, p }) => this.place(item, alpha, p, area));
      this.key = key;
      return { key, image: canvas };
    }
    return { key, image: this.surface.canvas };
  }

  /** Una línea de subtítulos. Cada palabra se coloca por separado para poder resaltarla. */
  private speak(line: CaptionLine, active: number, p: number, style: CaptionSettings, area: Area, low: boolean): void {
    const { ctx } = this.surface;
    const { look, color, upper, place } = style;
    const face = look === 'word' ? SPOKEN.word : SPOKEN.line;
    const short = Math.min(this.width, this.height);
    let size = face.size * style.size * short;
    const limit = area.w * 0.88;
    const words = line.words.map((w) => (upper ? w.text.toLocaleUpperCase('es') : w.text));
    ctx.save();
    const setFont = () => (ctx.font = `${size}px "${face.family}"`);
    setFont();
    const widest = Math.max(...words.map((w) => ctx.measureText(w).width));
    if (widest > limit) {
      size *= limit / widest;
      setFont();
    }
    const space = ctx.measureText(' ').width * 1.05;
    const rows: { width: number; items: { text: string; x: number; width: number; index: number }[] }[] = [{ width: 0, items: [] }];
    words.forEach((text, index) => {
      const width = ctx.measureText(text).width;
      let row = rows[rows.length - 1];
      if (row.items.length && row.width + space + width > limit) rows.push((row = { width: 0, items: [] }));
      const x = row.items.length ? row.width + space : 0;
      row.items.push({ text, x, width, index });
      row.width = x + width;
    });
    const leading = size * face.leading;
    const tall = leading * rows.length;
    const tallFrame = this.height > this.width * 1.4;
    // En vertical, las redes tapan la parte de abajo con sus botones.
    const at = place === 'top' ? 0.14 : place === 'center' ? 0.5 : low ? 0.72 : tallFrame ? 0.79 : 0.88;
    const top = area.y + area.h * at - (place === 'top' ? 0 : place === 'center' ? tall / 2 : tall);
    const middle = area.x + area.w / 2;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    rows.forEach((row, r) => {
      const left = middle - row.width / 2;
      const y = top + leading * (r + 0.5);
      if (look === 'box') {
        ctx.fillStyle = 'rgba(0,0,0,0.72)';
        ctx.beginPath();
        ctx.roundRect(left - size * 0.45, y - leading / 2, row.width + size * 0.9, leading + 1, size * 0.3);
        ctx.fill();
      }
      for (const { text, x, width, index } of row.items) {
        const on = index === active;
        const marked = look === 'word' || (look === 'follow' && on);
        ctx.save();
        ctx.translate(left + x + width / 2, y);
        const grow = look === 'word' ? 0.72 + 0.28 * spring(p) : marked ? 1 + 0.06 * easeOut(p) : 1;
        ctx.scale(grow, grow);
        if (look !== 'box') {
          // El borde oscuro es lo que permite leer sobre una imagen clara.
          ctx.strokeStyle = 'rgba(0,0,0,0.62)';
          ctx.lineWidth = size * (look === 'plain' ? 0.1 : 0.17);
          ctx.shadowColor = 'rgba(0,0,0,0.4)';
          ctx.shadowBlur = size * 0.25;
          ctx.strokeText(text, -width / 2, 0);
          ctx.shadowBlur = 0;
        }
        ctx.fillStyle = marked || look === 'plain' || look === 'box' ? (look === 'follow' && !on ? '#FFFFFF' : color) : '#FFFFFF';
        ctx.fillText(text, -width / 2, 0);
        ctx.restore();
      }
    });
    ctx.restore();
  }

  private place(item: OverlayItem, alpha: number, p: number, area: Area): void {
    if (item.kind === 'text') {
      this.write({ text: item.text, face: FACES[item.style], scale: item.size * LAYER_SCALE, color: item.color, at: { x: item.x, y: item.y }, turn: item.turn, alpha, anim: item.anim, p }, area);
      return;
    }
    const { ctx } = this.surface;
    const short = Math.min(this.width, this.height);
    const typing = item.anim === 'type';
    ctx.save();
    ctx.translate(item.x * this.width, item.y * this.height + (item.anim === 'rise' ? (1 - easeOut(p)) * short * 0.08 : 0));
    ctx.rotate((item.turn * Math.PI) / 180);
    const grow = item.anim === 'pop' ? 0.5 + 0.5 * spring(p) : item.anim === 'spread' ? 1.35 - 0.35 * easeOut(p) : 1;
    ctx.scale(grow, grow);
    ctx.globalAlpha = alpha * (typing && item.kind === 'shape' ? 1 : easeOut(p));
    if (item.kind === 'image') {
      const image = item.ref && this.images.get(item.ref);
      if (image) {
        const k = (this.width * 0.4 * item.size) / Math.max(image.width, image.height);
        ctx.drawImage(image, (-image.width * k) / 2, (-image.height * k) / 2, image.width * k, image.height * k);
      }
    } else if (item.kind === 'emoji') {
      ctx.font = `${short * 0.2 * item.size}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      ctx.fillText(item.text, 0, short * 0.012 * item.size);
    } else {
      this.shape(item.text as ShapeId, short * 0.17 * item.size, item.color, typing ? p : 1);
    }
    ctx.restore();
  }

  /** Trazos a mano. `drawn` es la parte dibujada, para que puedan trazarse a la vista. */
  private shape(id: ShapeId, r: number, color: string, drawn: number): void {
    const { ctx } = this.surface;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = r * 0.13;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = r * 0.12;
    const lines: [number, number][][] = [];
    const curve = (n: number, f: (p: number) => [number, number]) => lines.push(Array.from({ length: n + 1 }, (_, i) => f(i / n)));
    switch (id) {
      case 'arrow':
        curve(30, (p) => [-r + 1.85 * r * p, 0.5 * r - Math.sin(p * 2.5) * 0.85 * r]);
        lines.push([[0.36 * r, -0.42 * r], [0.88 * r, -0.02 * r], [0.95 * r, -0.66 * r]]);
        break;
      case 'circle':
        curve(60, (p) => {
          const a = -2.2 + p * 7.1;
          return [Math.cos(a) * r * (1.12 + 0.07 * p), Math.sin(a) * r * (0.8 + 0.09 * p)];
        });
        break;
      case 'underline':
        curve(30, (p) => [-1.35 * r + 2.7 * r * p, Math.sin(p * 3.4) * -0.13 * r]);
        curve(24, (p) => [1.1 * r - 1.7 * r * p, 0.32 * r - Math.sin(p * 3) * 0.08 * r]);
        break;
      case 'burst':
        for (let k = 0; k < 7; k++) {
          const a = Math.PI + (k / 6) * Math.PI;
          const far = k % 2 ? 0.8 : 1.05;
          lines.push([[Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5 + r * 0.4], [Math.cos(a) * r * far, Math.sin(a) * r * far + r * 0.4]]);
        }
        break;
      case 'heart':
        curve(60, (p) => {
          const a = p * 2 * Math.PI;
          return [(16 * Math.sin(a) ** 3 * r) / 17, (-(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * r) / 17];
        });
        break;
      case 'star':
        lines.push(Array.from({ length: 11 }, (_, i) => [Math.sin((i * Math.PI) / 5) * r * (i % 2 ? 0.44 : 1), -Math.cos((i * Math.PI) / 5) * r * (i % 2 ? 0.44 : 1)]));
        break;
    }
    const solid = (id === 'heart' || id === 'star') && drawn >= 1;
    lines.forEach((line, i) => {
      const part = clamp(drawn * lines.length - i);
      if (part <= 0) return;
      const shown = line.slice(0, Math.max(2, Math.ceil(line.length * part)));
      ctx.beginPath();
      shown.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (solid) ctx.fill();
      ctx.stroke();
    });
  }

  private write(block: Block, area: Area): void {
    const { ctx } = this.surface;
    const { face, anim, color } = block;
    const free = typeof block.at === 'object';
    const text = face.upper ? block.text.toLocaleUpperCase('es') : block.text;
    let size = face.size * block.scale * Math.min(this.width, this.height);
    const spread = anim === 'spread' ? (1 - easeOut(block.p)) * 0.4 : 0;
    const limit = area.w * (free ? 0.94 : 0.88);
    const track = () => face.tracking * size;
    const measure = (s: string) => ctx.measureText(s).width + track() * Math.max(0, [...s].length - 1);
    const setFont = () => (ctx.font = `${size}px "${face.family}"`);
    ctx.save();
    setFont();
    // Una palabra más ancha que la imagen se encoge en vez de partirse.
    const longest = Math.max(1, ...text.split(/\s+/).map(measure));
    if (longest > limit) {
      size *= limit / longest;
      setFont();
    }
    const lines: string[] = [];
    for (const paragraph of text.split('\n')) {
      let line = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if (line && measure(next) > limit) {
          lines.push(line);
          line = word;
        } else {
          line = next;
        }
      }
      if (line) lines.push(line);
    }
    const leading = size * face.leading;
    const tall = leading * lines.length;
    const center =
      typeof block.at === 'object'
        ? { x: block.at.x * this.width, y: block.at.y * this.height }
        : {
            x: area.x + area.w / 2,
            y: block.at === 'top' ? area.y + area.h * 0.12 + tall / 2 : block.at === 'center' ? area.y + area.h / 2 : area.y + area.h * 0.87 - tall / 2,
          };
    ctx.translate(center.x, center.y + (anim === 'rise' ? (1 - easeOut(block.p)) * size * 0.7 : 0));
    ctx.rotate((block.turn * Math.PI) / 180);
    if (anim === 'pop') {
      const k = 0.55 + 0.45 * spring(block.p);
      ctx.scale(k, k);
    }
    ctx.globalAlpha = block.alpha * (anim === 'type' ? 1 : easeOut(block.p));
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    const boxed = face.paint === 'box';
    if (boxed) {
      ctx.fillStyle = color;
      lines.forEach((line, i) => {
        const w = measure(line) + size * 0.7;
        ctx.beginPath();
        ctx.roundRect(-w / 2, -tall / 2 + leading * i, w, leading + 1, size * 0.16);
        ctx.fill();
      });
      ctx.fillStyle = isDark(color) ? '#FFFFFF' : '#0B0B0C';
    } else {
      ctx.fillStyle = color;
      ctx.strokeStyle = color;
      ctx.lineWidth = size * 0.028;
      // Sobre letra oscura, un halo claro; sobre letra clara, una sombra.
      ctx.shadowColor = isDark(color) ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = size * 0.35;
    }
    const total = [...text].length;
    let shown = anim === 'type' ? Math.round(block.p * total) : total;
    lines.forEach((line, i) => {
      const y = -tall / 2 + leading * (i + 0.5);
      const letters = [...line];
      let x = -(measure(line) + spread * size * (letters.length - 1)) / 2;
      // Letra a letra: Safari no admite todavía el espaciado de letras en un lienzo.
      for (const letter of letters) {
        if (shown-- <= 0) return;
        if (face.paint === 'outline') {
          ctx.strokeText(letter, x, y);
        } else if (face.paint === 'neon') {
          ctx.shadowColor = color === '#FFFFFF' ? '#FF4FA3' : color;
          for (const blur of [0.6, 0.25]) {
            ctx.shadowBlur = size * blur;
            ctx.fillText(letter, x, y);
          }
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#FFFFFF';
          ctx.globalAlpha *= 0.75;
          ctx.fillText(letter, x, y);
          ctx.globalAlpha /= 0.75;
          ctx.fillStyle = color;
        } else {
          ctx.fillText(letter, x, y);
        }
        x += ctx.measureText(letter).width + track() + spread * size;
      }
      shown--;
    });
    ctx.restore();
  }
}

