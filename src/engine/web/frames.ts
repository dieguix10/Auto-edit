import type { FrameId } from '@/core/types';
import { titleFont } from '@/ui/theme';

export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Altura de cada barra. En horizontal deja el formato de sala, 2,39:1; en los demás, una proporción que no se come la imagen. */
function barHeight(w: number, h: number): number {
  return w / h > 1.5 ? Math.max(0, (h - w / 2.39) / 2) : h * 0.085;
}

function instantArea(w: number, h: number): Area {
  const edge = Math.min(w, h) * 0.055;
  return { x: edge, y: edge, w: w - edge * 2, h: h - edge * 2 - Math.max(w, h) * 0.085 };
}

const filmEdge = (w: number, h: number) => Math.min(w, h) * 0.1;

/** Parte de la imagen que el marco deja libre, para no escribir encima de él. */
export function frameSafe(id: FrameId | null, w: number, h: number): Area {
  if (id === 'instant') return instantArea(w, h);
  if (id === 'bars') return { x: 0, y: barHeight(w, h), w, h: h - barHeight(w, h) * 2 };
  if (id === 'film') {
    const e = filmEdge(w, h);
    return w > h ? { x: 0, y: e, w, h: h - e * 2 } : { x: e, y: 0, w: w - e * 2, h };
  }
  return { x: 0, y: 0, w, h };
}

const two = (n: number) => String(Math.floor(n)).padStart(2, '0');

/** Dibuja un marco. Todo son trazos: no hay imágenes que descargar. */
export function drawFrame(ctx: CanvasRenderingContext2D, id: FrameId, w: number, h: number, info: { time: number; date: number | null }): void {
  const short = Math.min(w, h);
  ctx.save();
  switch (id) {
    case 'bars': {
      const bar = Math.round(barHeight(w, h));
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, bar);
      ctx.fillRect(0, h - bar, w, bar);
      break;
    }
    case 'instant': {
      const a = instantArea(w, h);
      ctx.fillStyle = '#F1EDE4';
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.roundRect(a.x, a.y, a.w, a.h, short * 0.006);
      ctx.fill('evenodd');
      ctx.strokeStyle = 'rgba(0,0,0,0.18)';
      ctx.lineWidth = Math.max(1, short * 0.002);
      ctx.strokeRect(a.x, a.y, a.w, a.h);
      break;
    }
    case 'line':
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = Math.max(1, short * 0.004);
      ctx.strokeRect(short * 0.05, short * 0.05, w - short * 0.1, h - short * 0.1);
      break;
    case 'round':
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.roundRect(short * 0.035, short * 0.035, w - short * 0.07, h - short * 0.07, short * 0.075);
      ctx.fill('evenodd');
      break;
    case 'film': {
      const edge = filmEdge(w, h);
      const wide = w > h;
      const long = wide ? w : h;
      const hole = edge * 0.44;
      const gap = long / Math.round(long / (hole * 2.1));
      ctx.fillStyle = '#0A0908';
      ctx.beginPath();
      if (wide) {
        ctx.rect(0, 0, w, edge);
        ctx.rect(0, h - edge, w, edge);
      } else {
        ctx.rect(0, 0, edge, h);
        ctx.rect(w - edge, 0, edge, h);
      }
      ctx.fill();
      ctx.fillStyle = 'rgba(255,248,236,0.88)';
      for (let at = gap / 2; at < long; at += gap) {
        for (const side of [edge / 2, (wide ? h : w) - edge / 2]) {
          ctx.beginPath();
          if (wide) ctx.roundRect(at - hole * 0.4, side - hole / 2, hole * 0.8, hole, hole * 0.16);
          else ctx.roundRect(side - hole / 2, at - hole * 0.4, hole, hole * 0.8, hole * 0.16);
          ctx.fill();
        }
      }
      break;
    }
    case 'viewfinder': {
      const m = short * 0.07;
      const arm = short * 0.1;
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = Math.max(1.5, short * 0.005);
      for (const [x, y, dx, dy] of [
        [m, m, 1, 1],
        [w - m, m, -1, 1],
        [m, h - m, 1, -1],
        [w - m, h - m, -1, -1],
      ]) {
        ctx.beginPath();
        ctx.moveTo(x + dx * arm, y);
        ctx.lineTo(x, y);
        ctx.lineTo(x, y + dy * arm);
        ctx.stroke();
      }
      const size = short * 0.044;
      ctx.font = `${size}px "${titleFont.mono}"`;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FF3B30';
      if (info.time % 1 < 0.5) {
        ctx.beginPath();
        ctx.arc(m * 1.75, m * 1.8, size * 0.34, 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = '#fff';
      ctx.fillText('REC', m * 1.75 + size * 0.75, m * 1.85);
      ctx.textAlign = 'right';
      ctx.fillText(`${two(info.time / 3600)}:${two((info.time / 60) % 60)}:${two(info.time % 60)}`, w - m * 1.45, m * 1.85);
      break;
    }
    case 'date': {
      const d = new Date(info.date ?? Date.now());
      const size = short * 0.052;
      ctx.font = `${size}px "${titleFont.mono}"`;
      ctx.textAlign = 'right';
      ctx.fillStyle = '#FFB03A';
      ctx.shadowColor = 'rgba(255,90,0,0.75)';
      ctx.shadowBlur = size * 0.35;
      ctx.fillText(`${two(d.getDate())} ${two(d.getMonth() + 1)} '${String(d.getFullYear()).slice(2)}`, w - short * 0.07, h - short * 0.09);
      break;
    }
  }
  ctx.restore();
}

