import type { Scene } from '@/core/scene';
import type { TitleSettings } from '@/core/types';
import { font } from '@/ui/theme';

import { makeCanvas } from './source';

interface Block {
  text: string;
  family: string;
  size: number;
  /** Separación entre letras, en proporción al tamaño. */
  tracking: number;
  leading: number;
  place: TitleSettings['place'];
  alpha: number;
}

const TITLES: Record<TitleSettings['style'], Omit<Block, 'text' | 'place' | 'alpha'> & { upper: boolean }> = {
  clean: { family: font.semibold, size: 0.088, tracking: -0.03, leading: 1.08, upper: false },
  cinema: { family: font.regular, size: 0.056, tracking: 0.3, leading: 1.6, upper: true },
  bold: { family: font.semibold, size: 0.15, tracking: -0.045, leading: 0.92, upper: true },
};

/** Las letras tienen que estar cargadas antes de dibujar en un lienzo; si no, sale otra tipografía. */
export async function loadOverlayFonts(): Promise<void> {
  await Promise.all([font.regular, font.medium, font.semibold].map((f) => document.fonts.load(`20px "${f}"`))).catch(() => {});
}

/** Título y textos en un lienzo transparente que se coloca encima de la imagen. */
export class Overlay {
  private readonly surface;
  private key = '';

  constructor(
    private readonly width: number,
    private readonly height: number,
  ) {
    this.surface = makeCanvas(width, height);
  }

  /** null si no hay nada que escribir. `key` cambia solo cuando cambia el dibujo. */
  draw(scene: Scene, title: TitleSettings | null): { key: string; image: HTMLCanvasElement } | null {
    const step = (a: number) => Math.round(a * 24) / 24;
    const titleAlpha = step(scene.title);
    const textAlpha = step(scene.textAlpha);
    const blocks: Block[] = [];
    if (title && titleAlpha > 0) {
      const { upper, ...look } = TITLES[title.style];
      blocks.push({ ...look, text: upper ? title.text.toLocaleUpperCase('es') : title.text, place: title.place, alpha: titleAlpha });
    }
    if (scene.text && textAlpha > 0) {
      const place = title?.place === 'bottom' && titleAlpha > 0 ? 'top' : 'bottom';
      blocks.push({ text: scene.text, family: font.medium, size: 0.054, tracking: -0.01, leading: 1.25, place, alpha: textAlpha });
    }
    if (blocks.length === 0) return null;
    const key = JSON.stringify(blocks);
    if (key !== this.key) {
      this.surface.ctx.clearRect(0, 0, this.width, this.height);
      blocks.forEach((b) => this.write(b));
      this.key = key;
    }
    return { key, image: this.surface.canvas };
  }

  private write(block: Block): void {
    const { ctx } = this.surface;
    const { width, height } = this;
    let size = block.size * Math.min(width, height);
    const limit = width * 0.86;
    const measure = (s: string) => ctx.measureText(s).width + block.tracking * size * Math.max(0, [...s].length - 1);
    const setFont = () => (ctx.font = `${size}px "${block.family}"`);
    setFont();
    // Una palabra más ancha que la imagen se encoge en vez de partirse.
    const longest = Math.max(...block.text.split(/\s+/).map(measure));
    if (longest > limit) {
      size *= limit / longest;
      setFont();
    }
    const lines: string[] = [];
    for (const paragraph of block.text.split('\n')) {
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
    const leading = size * block.leading;
    const tall = leading * lines.length;
    const top = block.place === 'top' ? height * 0.12 : block.place === 'center' ? (height - tall) / 2 : height * 0.86 - tall;
    ctx.save();
    ctx.globalAlpha = block.alpha;
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = size * 0.35;
    lines.forEach((line, i) => {
      const y = top + leading * (i + 0.5);
      let x = (width - measure(line)) / 2;
      // Letra a letra: Safari no admite todavía el espaciado de letras en un lienzo.
      for (const letter of line) {
        ctx.fillText(letter, x, y);
        x += ctx.measureText(letter).width + block.tracking * size;
      }
    });
    ctx.restore();
  }
}
