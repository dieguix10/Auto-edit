import { assetUrl } from '@/engine/web/assets';

/** Las pistas incluidas son archivos estáticos de la propia web. */
export function trackUri(id: string): string | null {
  return assetUrl(`music-${id}.mp3`);
}
